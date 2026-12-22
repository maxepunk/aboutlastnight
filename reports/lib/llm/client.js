/**
 * LLM Client - Raw Claude Agent SDK wrapper
 *
 * Clean SDK interface without tracing (tracing applied in index.js).
 * Single Responsibility: SDK communication only.
 *
 * Key features:
 * - Direct SDK calls with async iterator pattern
 * - Native structured output via JSON schemas
 * - AbortController timeout support
 * - Progress streaming via onProgress callback
 * - Subagent support for parallel execution
 *
 * @module llm/client
 */

const crypto = require('crypto');
const { query } = require('@anthropic-ai/claude-agent-sdk');
const { extractStructuredOutput, StructuredOutputExtractionError } = require('./structured-output-extractor');
const { SdkRefusalError, createRefusalTracker, isRefusalError } = require('./refusal');
const { servedModelsOf } = require('./sdk-fields');
const { SdkModelSubstitutionError, substituteModelsOf } = require('./model-substitution');

// Increase max listeners to support 8 concurrent SDK calls
// Each SDK call adds exit listeners for subprocess cleanup
process.setMaxListeners(20);

/**
 * Idle (stall) window in milliseconds — the maximum time we tolerate with NO
 * streamed activity from the SDK before aborting. This is NOT a total-duration
 * cap: a healthy long call (Opus thinking for 20 min while emitting deltas) never
 * trips it because the timer is re-armed on every streamed message (see resetIdle
 * below). Only genuine silence — a hung subprocess, a stuck upstream — fires it.
 *
 * Generous by design; tune only DOWN, only from data. duration_api_ms on every
 * llm_complete event is the data source.
 *
 * Kept named MODEL_TIMEOUTS and exported for backward compatibility (getModelTimeout,
 * llm/index.js re-export), but the semantics are now idle-between-events.
 */
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const MODEL_TIMEOUTS = {
  fable: IDLE_TIMEOUT_MS,
  opus: IDLE_TIMEOUT_MS,
  sonnet: IDLE_TIMEOUT_MS,
  haiku: IDLE_TIMEOUT_MS
};

/**
 * Per-call RUNAWAY backstop (USD), passed to the SDK as maxBudgetUsd. We run on a
 * Claude subscription (rate-limited, NOT metered per-token), so this dollar figure
 * is NOT a cost target — the SDK derives it from token usage × list pricing, so it
 * functions as a token-VOLUME circuit breaker. Set deliberately HIGH so it never
 * fires on legitimate work (even a big Opus arc-analysis with extended thinking) —
 * it only aborts a pathological runaway (stuck retry loop / infinite tool loop)
 * before it burns the rate-limit quota unattended. Lower these only if you switch
 * to metered API billing and want a real cost ceiling.
 *
 * NOTE: this is a PER-CALL ceiling, not aggregate. LangGraph's node retryPolicy
 * (Task P3.1) re-runs a failed node up to `maxAttempts` times, each a FRESH SDK call
 * with its own budget — so N retries can cost up to N× this ceiling. The TRC-2
 * de-layering (one retry layer, ≤3 attempts) keeps that bound predictable.
 *
 * Fable's figure is twice Opus's because its list price is: the same token volume.
 */
const MODEL_BUDGETS = {
  fable: 200.0,
  opus: 100.0,
  sonnet: 50.0,
  haiku: 10.0
};

/**
 * The model ids each alias may run on, the pinned one first. Explicit ids, because the Agent
 * SDK's own aliases follow its release, not ours. Opus and Sonnet moved to 5.6 on 2026-12-22
 * (the director's call); the id after the pinned one is the model before it, still served,
 * which the director's switch puts back.
 */
const MODEL_CHOICES = Object.freeze({
  fable: Object.freeze(['claude-fable-5-2']),
  opus: Object.freeze(['claude-opus-5-6', 'claude-opus-5-5']),
  sonnet: Object.freeze(['claude-sonnet-5-6', 'claude-sonnet-5-5']),
  haiku: Object.freeze(['claude-haiku-5-5'])
});

/** The director's switches in reports/.env: the variable that names another id for an alias. */
const MODEL_SWITCHES = Object.freeze({ opus: 'OPUS_MODEL', sonnet: 'SONNET_MODEL' });

/**
 * The model id each alias resolves to. Unset or empty is the pinned id; a switch may name any
 * id in its alias's MODEL_CHOICES; anything else throws, so a mistyped switch stops the server
 * at startup and never runs a session on a model nobody chose. A switch is the director's, read
 * once when this module loads, never a fallback: no call is served by a model it did not ask for.
 *
 * @param {Object} [env=process.env]
 * @returns {{fable: string, opus: string, sonnet: string, haiku: string}}
 */
function resolveModelIds(env = process.env) {
  const ids = {};
  for (const [alias, choices] of Object.entries(MODEL_CHOICES)) {
    const variable = MODEL_SWITCHES[alias];
    const raw = variable ? env[variable] : undefined;
    const asked = raw === undefined || raw === null ? '' : String(raw).trim();
    if (asked && !choices.includes(asked)) {
      throw new Error(`Invalid ${variable} "${raw}": use ${choices.join(' or ')}, or leave it out for ${choices[0]}.`);
    }
    ids[alias] = asked || choices[0];
  }
  return ids;
}

const MODEL_IDS = resolveModelIds();

/**
 * The stop reason of a schema call whose output never matched its schema (Opus 5.6 and Sonnet
 * 5.6; the API answers 200 with it). The output is not used. Sending the call again can succeed,
 * so lib/llm/retry.js reads it as transient.
 */
const SCHEMA_STOP = 'schema_enforcement_failed';
/** Every schema-stop message starts with this, so a node that re-wraps the error keeps a name retry.js can read. */
const SCHEMA_STOP_MARKER = 'SDK schema stop';

/**
 * Per-model effort defaults, sent explicitly on every call, so a call never runs on a
 * default the SDK, the CLI or the API chooses. A call site passes its own `effort`
 * where its job calls for another level, with the reason beside it.
 *
 * Per Anthropic's effort docs (https://platform.claude.com/docs/en/build-with-claude/effort):
 *   - Fable 5.2 (since 2026-12-15, the weave writer and its rework): 'high', the API's default
 *     and the docs' starting point, where most of its gain already is; they keep 'xhigh' for
 *     work where a gain was measured. Opus's 'xhigh' does not carry over.
 *   - Opus 5.6 (since 2026-12-22): 'xhigh' kept from the Opus 5.5 and 4.8 runs, so the move
 *     changes the model alone. Opus 5.6 defaults to 'medium' when no effort is sent, and a level
 *     is not the same amount of thinking as on Opus 5.5: each call's duration in the call log is
 *     the read. Its levels are decided in roadmap phase 16, not here.
 *   - Sonnet 5.6 (since 2026-12-22): 'high' kept from Sonnet 5.5, for the same reason. Its
 *     own default and the docs' starting point is 'medium'; its calls are short parses where a
 *     wrong read costs more than the thinking.
 *   - Sonnet 5.5 (2026-10-11 to 2026-12-22): 'high', the API's default and the docs' starting point
 *     for work that is not agentic. Its levels are recalibrated from Sonnet 5's, so Sonnet 5's
 *     'xhigh' does not carry over; the docs keep 'xhigh' for work where an eval shows a gain.
 *   - Haiku 5.5 (since 2026-10-11): 'medium', the API's default and the docs' starting point.
 *     Haiku 5.5 is the first Haiku with effort; Haiku 4.5 took none (the CLI gave it a
 *     thinking budget).
 */
const EFFORT_LEVELS = {
  fable: 'high',
  opus: 'xhigh',
  sonnet: 'high',
  haiku: 'medium'
};

/** The models whose context window is 1M without the beta, so their calls send none. */
const NATIVE_1M_MODELS = new Set(['fable', 'haiku']);

// ─────────────────────────────────────────────────────────────────────────────
// SDK schema sanitizer (anthropics/claude-agent-sdk-typescript#277)
//
// The JSON-Schema keyword `format` silently disables the SDK's constrained-decoding
// (structured_output) channel. With the channel off the model hand-writes strict JSON
// and drifts from the schema -> ajv rejects -> StructuredOutputExtractionError. `format`
// is the SOLE confirmed trigger; oneOf / minLength / maxLength / minItems /
// additionalProperties are PROVEN SAFE and KEPT for their validation value. Strip ONLY
// `format`, recursively.
//
// The sanitized clone is the SINGLE schema handed to BOTH the SDK outputFormat AND the
// post-hoc extractor (see the outputFormat assembly), so the channel constraint and
// validation can never disagree.
//
// Memoized per original object so the extractor's object-identity validator cache
// (structured-output-extractor.js) compiles each schema exactly once. A naive clone-per-
// call carrying the same `$id` ('content-bundle') would make the extractor's module-level
// ajv throw "schema with key or id 'content-bundle' already exists" on the 2nd schema-
// bearing call in a process (generation->revision). Belt-and-suspenders: also drop
// `$id`/`$schema` — lossless because NO schema in lib/schemas uses `$ref`.
//
// NOTE: inline-literal callers (a fresh object each call) miss the memo and get a fresh
// clone+compile per call — no worse than today (raw literal was also compiled per call)
// and collision-free (no $id).
const _sanitizedSchemaCache = new WeakMap();

function sanitizeSchemaForSdk(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  const cached = _sanitizedSchemaCache.get(schema);
  if (cached) return cached;

  const sanitized = JSON.parse(JSON.stringify(schema)); // deep clone — never mutate caller's constant
  delete sanitized.$id;
  delete sanitized.$schema;
  (function stripFormat(node) {
    if (Array.isArray(node)) { for (const item of node) stripFormat(item); return; }
    if (node && typeof node === 'object') {
      if (typeof node.format === 'string') delete node.format; // the ONLY keyword we remove (string value = the keyword form; an object-valued `format` is a data property)
      for (const key of Object.keys(node)) stripFormat(node[key]);
    }
  })(sanitized);

  _sanitizedSchemaCache.set(schema, sanitized);
  return sanitized;
}

/**
 * The diagnostics envelope read off an SDK result message. Built BEFORE extraction so a
 * failure carries the same envelope as a success: an extraction throw would otherwise
 * bury the most useful signals (stop_reason, usage, terminal_reason) exactly when they
 * are needed. One builder for every llm_complete / llm_error that has a result.
 *
 * @param {Object} msg - SDK result message
 * @returns {Object}
 */
function resultDiagnostics(msg) {
  return {
    stopReason: msg.stop_reason ?? null,
    durationApiMs: msg.duration_api_ms ?? null,
    numTurns: msg.num_turns ?? null,
    usage: msg.usage ?? null,
    apiErrorStatus: msg.api_error_status ?? null,
    terminalReason: msg.terminal_reason ?? null,
    structuredOutputPresent: msg.structured_output !== undefined && msg.structured_output !== null,
    resultTextLength: typeof msg.result === 'string' ? msg.result.length : 0,
    servedModels: servedModelsOf(msg.modelUsage)
  };
}

/**
 * The Agent SDK options for one call: the model, the isolation, the tools, thinking, effort and
 * the schema. The one place they are built, so sdkQueryImpl and scripts/check-sdk-startup.js
 * (which starts the CLI on them and sends nothing) hand the SDK the same options.
 *
 * @param {Object} call - sdkQueryImpl's options that shape the request
 * @param {AbortController} abortController
 * @returns {{options: Object, sdkSchema: Object|null, resolvedModel: string}}
 */
function buildSdkOptions({
  model = 'sonnet', systemPrompt, allowedTools = [], tools, agents, cwd, effort, maxBudgetUsd,
  jsonSchema, disableTools = false, loadProjectSettings = false
}, abortController) {
  const resolvedModel = MODEL_IDS[model] || model;

  const options = {
    model: resolvedModel,
    systemPrompt,
    allowedTools,
    permissionMode: 'bypassPermissions',
    allowDangerouslySkipPermissions: true,  // Required pair for bypassPermissions (SDK 0.3.282 sdk.d.ts: "requires allowDangerouslySkipPermissions")
    abortController,
    // Stream token-level deltas so the operator sees thinking/writing live and the
    // idle timer is fed by real activity (SDK 0.3.282: SDKPartialAssistantMessage).
    includePartialMessages: true
  };

  // Per-call cost ceiling. Explicit param wins; else the per-model default.
  options.maxBudgetUsd = maxBudgetUsd ?? MODEL_BUDGETS[model] ?? MODEL_BUDGETS.sonnet;

  // Control 2: scope filesystem-loaded skills/settings per call.
  //
  // SDK default (settingSources omitted) loads user + project + local. A probe of
  // a real article-generation call found user-level autoload alone contributes
  // ~86K tokens of context our SDK calls don't use (superpowers meta-skill, user
  // MEMORY.md, MCP server instructions, two CLAUDE.md files). Trimming to project
  // scope is pure context hygiene — removes irrelevant priming without losing
  // anything the pipeline actually depends on.
  //
  // H22: project scope is not free either — reports/CLAUDE.md (~9.4K tokens),
  // .claude/settings.json enabledPlugins (superpowers' "invoke a skill before ANY
  // response" among them), skill frontmatter and nine agent descriptions: ~15.5K
  // tokens per call, ~75K per session. NOTHING in the pipeline reads any of it
  // (ThemeLoader loads its prompt files with fs), so the default is now OFF and a
  // call that genuinely wants the project skill has to ask for it.
  //
  // Mapping:
  //   loadProjectSettings: false (default) → settingSources: []          (no filesystem context)
  //   loadProjectSettings: true            → settingSources: ['project'] (project skill + project CLAUDE.md only)
  //
  // Note on channel skip: this does NOT prevent the structured-output channel skip
  // we see on generateContentBundle. That's caused by a known SDK bug (#277) in
  // constrained decoding for complex schemas — see docs/architecture/sdk.md, "SDK #277 channel skip".
  if (loadProjectSettings === false) {
    options.settingSources = [];
  } else {
    options.settingSources = ['project'];
  }

  // Control 3: MCP isolation. settingSources: [] scopes filesystem SETTINGS only;
  // the SDK still loads every MCP server from the user's ~/.claude.json (the
  // claude.ai connectors: Gmail, Google Drive, Calendar, Notion, Claude Docs). A
  // live probe on 2026-09-19 showed a `tools: []` call under bypassPermissions
  // reporting 103 mcp__ tools at init. `mcpServers: {}` + `strictMcpConfig: true`
  // (the CLI's --strict-mcp-config: use ONLY this MCP config) leaves exactly the
  // declared tool set — the same probe then reported 1 tool (Read), no servers.
  options.mcpServers = {};
  options.strictMcpConfig = true;

  // Control 3b: auto-memory isolation. settingSources: [] does not stop the Claude
  // Code subprocess loading the operator's auto-memory directory
  // (~/.claude/projects/<cwd>/memory/): a probe with these exact options reported
  // memory_paths.auto and the model listed every memory file — editorial notes about
  // ALN reports included — as visible context (2026-09-19). autoMemoryEnabled is a
  // settings.json key, unread here, so the switch is the CLI's env var.
  //
  // Control 3c: no refusal fallback. The bundled CLI retries a declined turn on another
  // model through built-in routes keyed on the requested model, whether or not
  // `fallbackModel` is set: for claude-opus-5-5 (read in CLI 2.1.282), `bio` and `frontier_llm` go to
  // claude-opus-5 and `cyber` to claude-opus-4-8. Ruling (integrator, 2026-09-25): a
  // declined request is never answered by another model, so the routes are off here, and
  // lib/llm/refusal.js treats a main-thread fallback that still happens as declined.
  //
  // Control 3d: no model fallback of any kind. Ruling (integrator, 2026-09-25): the
  // pipeline's calls are always served by their pinned model, never a substitute.
  // CLAUDE_CODE_NO_MODEL_FALLBACK is the CLI's "no-fallback guarantee" (2.1.282): it
  // turns the refusal fallback off as well (the lane's gate reads both switches), builds
  // the availability fallback chain as the primary model alone, blocks model
  // substitution, and makes a compaction that needs another model an error. An overload
  // then ends the call as an is_error result (`server_error`, "Repeated 529 Overloaded
  // errors"), which lib/llm/retry.js classifies as transient, so the node retry policy
  // retries it on the same model. The refusal switch stays: it names the intent.
  options.env = {
    ...process.env,
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK: '1',
    CLAUDE_CODE_NO_MODEL_FALLBACK: '1'
  };

  // The 1M context window beta, for Opus and Sonnet (NATIVE_1M_MODELS has the others).
  if (!NATIVE_1M_MODELS.has(model)) {
    options.betas = ['context-1m-2025-08-07'];
  }

  // Control 4: visible thinking. On Opus 4.8 / Opus 5.5 / Sonnet 5 the thinking display
  // defaults to "omitted", so thinking streams as EMPTY blocks and a long think at
  // effort xhigh is a silent stream. On 2026-09-19 the live Opus enrichment call
  // cycled "empty thinking delta → status: requesting" every ~340s for 20 minutes
  // (a ~5-min stream watchdog re-requesting), never completing, while each cycle
  // re-armed our idle timer. "summarized" streams readable thinking text as it
  // happens (1.3K chars in the first 20s on the same prompt), which keeps the
  // stream alive and gives the console's THINKING stage real content. Every pinned
  // model thinks adaptively with display "omitted" by default: Fable 5.2, Opus, Sonnet and,
  // since 2026-10-11, Haiku 5.5, where Haiku 4.5 returned summarized thinking (the Haiku
  // 5.5 migration guide). So every call asks for summarized thinking, and the streamed text
  // keeps the idle timer fed during a long think. Opus 5.6 and Sonnet 5.6 (2026-12-22) send
  // each summary only when its thinking ends; until then the API sends an empty thinking
  // delta about once a second, and the idle timer above is re-armed by any message, so a
  // long quiet think is not a stall. The console says so while it waits (llm-stream-logic.js).
  options.thinking = { type: 'adaptive', display: 'summarized' };

  // Pass effort explicitly so the SDK doesn't traverse the legacy
  // server-pushed taskIntensityOverride chain (which returned null
  // client_data for accounts using Opus 4.8's adaptive-thinking semantics),
  // and so Opus and Sonnet do not fall back to their own 'medium' default.
  const effectiveEffort = effort || EFFORT_LEVELS[model];
  if (effectiveEffort) {
    options.effort = effectiveEffort;
  }

  // Set working directory for file operations
  if (cwd) {
    options.cwd = cwd;
  } else {
    // Default to the reports directory (parent of lib/)
    options.cwd = require('path').resolve(__dirname, '../..');
  }

  // Add custom agent definitions for Task tool invocation
  if (agents && Object.keys(agents).length > 0) {
    options.agents = agents;
  }

  // H21: `tools` is the real gate in this SDK; `allowedTools` only auto-allows
  // permission prompts and is a no-op under bypassPermissions. With neither set,
  // the call runs with the full tool set, Bash/Write/Edit included.
  if (disableTools) {
    options.tools = [];            // pure structured output: no tools at all
  } else if (Array.isArray(tools)) {
    options.tools = tools;         // e.g. ['Read'] for an image-reading call
  }

  // Structured output: sanitizeSchemaForSdk strips `format` (#277 channel-skip trigger)
  // and is the SINGLE sanitized object reused for BOTH the SDK channel and the extractor.
  const sdkSchema = jsonSchema ? sanitizeSchemaForSdk(jsonSchema) : null;
  if (sdkSchema) {
    options.outputFormat = { type: 'json_schema', schema: sdkSchema };
  }

  return { options, sdkSchema, resolvedModel };
}

/**
 * SDK wrapper for LangGraph nodes with timeout and progress streaming
 *
 * @param {Object} options - Query options
 * @param {string} options.prompt - User prompt
 * @param {string} [options.systemPrompt] - System prompt
 * @param {string} [options.model='sonnet'] - Model: 'haiku', 'sonnet', 'opus', 'fable'
 * @param {Object} [options.jsonSchema] - JSON schema for structured output
 * @param {string[]} [options.allowedTools=[]] - Permission AUTO-ALLOW list, NOT a restriction.
 *   In this SDK it only pre-approves permission prompts (installed sdk.d.ts: "to restrict which
 *   tools are available, use the `tools` option"), and under permissionMode: 'bypassPermissions'
 *   it is a no-op. Use `tools` or `disableTools` to actually gate the tool set (H21).
 * @param {string[]} [options.tools] - RESTRICTS the available tool set to exactly these
 *   (e.g. ['Read'] for an image call). Omitted → the SDK's full set, including Bash/Write/Edit.
 * @param {boolean} [options.disableTools=false] - If true, tools: [] — no tools at all. Wins over `tools`.
 * @param {boolean} [options.loadProjectSettings=false] - Controls filesystem-settings scope:
 *   - false → settingSources: []           (no filesystem settings; pure SDK isolation) — DEFAULT
 *   - true  → settingSources: ['project']  (loads project .claude/skills/ and project CLAUDE.md)
 *   Nothing in the pipeline reads either (ThemeLoader loads its prompt files with fs), while
 *   project scope costs ~15.5K tokens per call: reports/CLAUDE.md, enabledPlugins, skill
 *   frontmatter and the agent descriptions (H22). We never load user/local sources either —
 *   those add ~86K tokens of MEMORY.md/MCP/meta-skill priming and correlate with channel-skip
 *   failures on large structured-output calls.
 * @param {Object} [options.agents] - Custom agent definitions for Task tool invocation
 * @param {string} [options.cwd] - Current working directory for file operations
 * @param {('low'|'medium'|'high'|'xhigh'|'max')} [options.effort] - Override the per-model effort default
 * @param {number} [options.timeoutMs] - Idle/stall window in ms — aborts only if NO streamed message arrives within this window (NOT a total-duration cap). Defaults to the per-model idle value (15 min).
 * @param {number} [options.maxBudgetUsd] - Per-call spend ceiling override (defaults to per-model MODEL_BUDGETS)
 * @param {Function} [options.onProgress] - Callback for intermediate messages: (msg) => void
 * @param {string} [options.label] - Label for progress logging
 * @returns {Promise<Object|string>} - Parsed result (object if schema, string otherwise)
 * @throws {Error} - If SDK returns error, timeout, or no result
 */
async function sdkQueryImpl({
  prompt,
  systemPrompt,
  model = 'sonnet',
  jsonSchema,
  allowedTools = [],
  tools,
  agents,
  cwd,
  effort,
  timeoutMs,
  maxBudgetUsd,
  onProgress,
  label,
  disableTools = false,
  loadProjectSettings = false
}) {
  const resolvedModel = MODEL_IDS[model] || model;
  const idleTimeoutMs = timeoutMs || MODEL_TIMEOUTS[model] || MODEL_TIMEOUTS.sonnet;
  const abortController = new AbortController();
  const startTime = Date.now();
  const progressLabel = label || prompt.slice(0, 25).replace(/\n/g, ' ');

  // Spec 2026-09-19 §3.1: one id per call on EVERY progress message, so the per-call
  // log can pair a start with its completion when eight concurrent calls share one
  // context string. `emit` is the only way this function talks to onProgress.
  const callId = crypto.randomUUID();
  const emit = (m) => { if (onProgress) onProgress({ callId, ...m }); };
  // Set by whichever site emits the call's terminal llm_error, so the catch below can
  // close every OTHER failure path without double-emitting for those two.
  let errorEmitted = false;

  // Idle (stall) timer: abort only after idleTimeoutMs of NO streamed activity.
  // resetIdle() is called once before the loop and again on EVERY message inside
  // it, so a healthy long-running call that keeps streaming never aborts — only a
  // genuinely silent/hung call does. Replaces the old total-duration cap.
  let lastActivityAt = Date.now();
  let idleAbortedAt = null;
  let timeoutId = null;
  const resetIdle = () => {
    lastActivityAt = Date.now();
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      idleAbortedAt = Date.now();
      abortController.abort();
    }, idleTimeoutMs);
  };
  resetIdle();

  const { options, sdkSchema } = buildSdkOptions(
    { model, systemPrompt, allowedTools, tools, agents, cwd, effort, maxBudgetUsd, jsonSchema, disableTools, loadProjectSettings },
    abortController
  );

  // Declared outside the try so the catch can name a failure that follows a refusal
  // signal. See lib/llm/refusal.js for every source the tracker reads.
  const refusals = createRefusalTracker({ model: resolvedModel });

  // A declined request, as a permanent, named error. `cause` is the failure the refusal
  // names (a schema mismatch, a stall, an iterator throw). `sdkSubtype: 'refusal'` keeps
  // the catch below from turning it into a timeout if the idle abort races it.
  const refusalError = (refusal, cause) => {
    const err = new SdkRefusalError(
      { ...refusal, model: resolvedModel, label: progressLabel },
      cause === undefined ? undefined : { cause }
    );
    console.error(`[${progressLabel}] ${err.message}`);
    return err;
  };
  const refusalFields = (err) => ({
    refusal: { category: err.refusalCategory, explanation: err.refusalExplanation },
    refusalFallback: refusals.fallback()
  });

  try {
    let messageCount = 0;
    let deltaCharCount = 0;   // running streamed-char total for the token-count cue
    let thinkingCharCount = 0;      // the part of deltaCharCount that was thinking text
    let thinkingTokenEstimate = 0;  // the CLI's running estimate of thinking tokens (system/thinking_tokens)
    // The console's token count: a liveness cue, not billing. Streamed characters over four,
    // as it always was, until the CLI sends its own estimate of the thinking. Then the thinking
    // counts once, by whichever is larger, its estimate or its streamed text: live on
    // 2026-12-22 the CLI sent the estimate for every model, beside the text where a model
    // streams it (Fable, Haiku) and alone where the text comes at the end (Opus 5.6, Sonnet
    // 5.6), and adding the two read Haiku's 317 output tokens as 452.
    const tokenCue = () => (thinkingTokenEstimate === 0
      ? Math.ceil(deltaCharCount / 4)
      : Math.max(thinkingTokenEstimate, Math.ceil(thinkingCharCount / 4)) + Math.ceil((deltaCharCount - thinkingCharCount) / 4));
    let ttftMs = null;        // time-to-first-token (first non-empty delta)
    let lastAssistantError = null;  // the latest assistant frame's error, e.g. 'authentication_failed' — names the reason on an is_error result
    const answerModels = [];        // every model named on the call's own assistant frames: the models that wrote the answer

    // A declined request inside the stream: one llm_error (with the result's envelope
    // when there is a result) plus the refusal, then the error to throw. When the refusal
    // names an extraction failure, the llm_error keeps that failure's schemaErrors, as the
    // plain extraction-failure llm_error does, so the call log still shows what the
    // output got wrong.
    const declinedError = (refusal, { resultMsg = null, cause } = {}) => {
      const err = refusalError(refusal, cause);
      if (onProgress) {
        errorEmitted = true;
        emit({
          type: 'llm_error',
          elapsed: (Date.now() - startTime) / 1000,
          error: err.message,
          errorName: err.name,
          schemaErrors: cause?.schemaErrors ?? null,
          jsonSchema,
          ...(resultMsg && resultDiagnostics(resultMsg)),
          ...refusalFields(err)
        });
      }
      return err;
    };

    // Emit llm_start event with FULL prompt (no truncation)
    if (onProgress) {
      emit({
        type: 'llm_start',
        model,
        label: progressLabel,
        prompt,
        systemPrompt,
        jsonSchema,
        elapsed: 0
      });
    }

    for await (const msg of query({ prompt, options })) {
      resetIdle();  // any message = activity → re-arm the stall timer
      messageCount++;
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      refusals.observe(msg);  // before the stream_event `continue` below: a refusal can arrive on a message_delta

      // The CLI retried a declined turn on another model (its notice, or a frame that
      // supersedes the refused ones). A declined request is never answered by another
      // model, so the call ends here, before any more of the fallback's output is read.
      const fellBack = refusals.declinedFallback();
      if (fellBack) {
        clearTimeout(timeoutId);
        throw declinedError(fellBack);
      }

      // Token-level partial streaming (includePartialMessages). Feed the idle timer
      // (resetIdle already ran above) and forward a coalesce-able llm_delta to the
      // progress channel. phase is derived from the raw stream event type.
      if (msg.type === 'stream_event' && onProgress) {
        const ev = msg.event || {};
        let phase = null;
        let deltaText = '';
        if (ev.type === 'message_start') {
          phase = 'preparing';
        } else if (ev.type === 'content_block_delta') {
          const d = ev.delta || {};
          if (d.type === 'thinking_delta') { phase = 'thinking'; deltaText = d.thinking || ''; }
          else if (d.type === 'text_delta') { phase = 'writing'; deltaText = d.text || ''; }
        }
        if (phase) {
          deltaCharCount += deltaText.length;
          if (phase === 'thinking') thinkingCharCount += deltaText.length;
          // TTFT = first non-empty delta of ANY kind (thinking counts) — the live feed should
          // register activity the moment the model starts producing, not only at first text.
          if (deltaText.length > 0 && ttftMs === null) {
            ttftMs = Date.now() - startTime;
          }
          emit({
            type: 'llm_delta',
            phase,
            deltaText,
            // Rough char/4 token estimate — a liveness cue, not billing. The server
            // coalescer (P5) is the throttle; we emit one event per stream_event.
            tokenCount: tokenCue(),
            ttftMs,
            elapsed: parseFloat(elapsed)
          });
        }
        continue;  // partials are not assistant/result messages; skip the rest of the loop body
      }

      // The CLI's estimate of thinking the API has not streamed as text (SDKThinkingTokensMessage:
      // a running total for the block, and its increment). Opus 5.6 and Sonnet 5.6 send their
      // summary only when the thinking ends, so for minutes this is the only sign of work. It
      // moves the console's token count and nothing else: forwarded as a system event it would
      // add a line to the event log about once a second.
      if (msg.type === 'system' && msg.subtype === 'thinking_tokens') {
        const step = Number(msg.estimated_tokens_delta);
        if (Number.isFinite(step) && step > 0) thinkingTokenEstimate += step;
        emit({
          type: 'llm_delta',
          phase: 'thinking',
          deltaText: '',
          tokenCount: tokenCue(),
          ttftMs,
          elapsed: parseFloat(elapsed)
        });
        continue;
      }

      // The latest assistant frame's error (e.g. 'authentication_failed'), so an is_error
      // result can name the real reason, not just an HTTP status. Set from EVERY assistant
      // frame, null when the frame has none: an earlier frame's `server_error` must not
      // name a later is_error result whose own frame carried no error (and so make it
      // transient in retry.js).
      if (msg.type === 'assistant') {
        lastAssistantError = !msg.error ? null
          : typeof msg.error === 'string' ? msg.error : (msg.error?.type || String(msg.error));
        // The model a frame names wrote that frame. The call's own frames carry no
        // parent_tool_use_id (a subagent's do). The substitution check reads these, not the
        // result's modelUsage, which also counts the CLI's own helper requests: on
        // 2026-09-26 a Sonnet session-report parse listed claude-haiku-4-5 beside
        // claude-sonnet-5 there, while every frame of the answer was Sonnet's.
        const frameModel = !msg.parent_tool_use_id && msg.message?.model;
        if (frameModel && !answerModels.includes(frameModel)) answerModels.push(frameModel);
      }

      // Log context window on session init (verify 1M beta is active)
      if (msg.type === 'system' && msg.subtype === 'init' && msg.model_usage) {
        const ctxWindow = Object.values(msg.model_usage)?.[0]?.contextWindow;
        if (ctxWindow) {
          console.log(`[${progressLabel}] Context window: ${(ctxWindow / 1000).toFixed(0)}K tokens (model: ${model})`);
        }
      }

      // Only a 'local' fallback gets here (a main-thread one threw above): a subagent or
      // side question was retried on another model and the main turn goes on. Pipeline
      // calls run neither, so say so; the call's llm_complete or llm_error carries it as
      // refusalFallback. It is not only recorded: if the fallback model shows in the
      // result's modelUsage, the served-model check at the result fails the call
      // (SdkModelSubstitutionError).
      if (msg.type === 'system' && msg.subtype === 'model_refusal_fallback') {
        console.warn(
          `[${progressLabel}] a subagent's declined turn (category: ${msg.api_refusal_category || 'none given'}) ` +
          `was retried on ${msg.fallback_model || 'a fallback model'} (scope: ${msg.scope}); the call's own turn is unaffected`
        );
      }

      // Stream progress for intermediate messages
      if (onProgress) {
        const messageContent = msg.message?.content;

        let contentPreview;
        let toolUseBlock;

        if (msg.type === 'assistant' && Array.isArray(messageContent)) {
          // Find text blocks for preview
          const textBlock = messageContent.find(b => b.type === 'text');
          if (textBlock?.text) {
            contentPreview = textBlock.text.slice(0, 150);
          }
          // Find tool_use blocks
          toolUseBlock = messageContent.find(b => b.type === 'tool_use');
        } else if (msg.type === 'user' && msg.tool_use_result) {
          // User messages with tool results
          if (typeof msg.tool_use_result === 'string') {
            contentPreview = msg.tool_use_result.slice(0, 100);
          } else {
            try {
              contentPreview = JSON.stringify(msg.tool_use_result).slice(0, 100);
            } catch {
              contentPreview = '[Unable to serialize tool result]';
            }
          }
        }

        emit({
          type: msg.type,
          subtype: msg.subtype,
          elapsed,
          messageCount,
          label: progressLabel,
          // Tool progress messages have tool_name directly
          ...(msg.type === 'tool_progress' && {
            toolName: msg.tool_name,
            elapsedSeconds: msg.elapsed_time_seconds
          }),
          // Tool use blocks from assistant messages
          ...(toolUseBlock && {
            toolName: toolUseBlock.name,
            toolInput: toolUseBlock.input
          }),
          ...(msg.type === 'error' && { error: msg.error }),
          // Surface assistant-message errors (max_output_tokens, rate_limit, etc.) so
          // the progress channel can distinguish them from the truncated text response.
          ...(msg.type === 'assistant' && msg.error && { assistantError: msg.error }),
          // A result can be subtype:'success' with is_error:true (terminal API failure,
          // e.g. expired OAuth → 401). Forward flag + status so the bridge renders ❌, not ✅.
          ...(msg.type === 'result' && msg.is_error && {
            resultIsError: true,
            ...(typeof msg.api_error_status === 'number' && { apiErrorStatus: msg.api_error_status })
          }),
          // Pass rate_limit_info (status, utilization, type) through so the formatter
          // can render meaningful diagnostics rather than the bare event name.
          ...(msg.type === 'rate_limit_event' && { rateLimitInfo: msg.rate_limit_info }),
          // api_retry carries the real story: which attempt, why (rate_limit/server_error/
          // overloaded...), the HTTP status, and the backoff. The bare 'api_retry' label
          // hides all of it. (SDKAPIRetryMessage: type:'system' subtype:'api_retry'.)
          ...(msg.subtype === 'api_retry' && {
            retry: {
              attempt: msg.attempt,
              maxRetries: msg.max_retries,
              delayMs: msg.retry_delay_ms,
              errorStatus: msg.error_status,
              reason: msg.error
            }
          }),
          // init confirms which model/betas/tools/permission actually engaged — invaluable
          // for "is the 1M-context beta really on?" debugging. (SDKSystemMessage subtype:'init'.)
          // memoryPaths: the CLI's auto-memory directories; any value means the operator's
          // memory loaded into the call (the 2026-09-19 leak showed `memory_paths.auto`).
          // Not in the 0.3.282 public types, so it is forwarded raw and absent is normal.
          // effort: the applied effort (0.3.234); the types document it for Remote Control
          // init frames only, so it may be absent on query() calls.
          // toolNames: the names behind toolCount (`tools: string[]`), so a leaked tool set
          // says which tools leaked, not only how many.
          ...(msg.subtype === 'init' && {
            init: {
              model: msg.model,
              betas: msg.betas,
              toolCount: Array.isArray(msg.tools) ? msg.tools.length : undefined,
              toolNames: Array.isArray(msg.tools) ? msg.tools.map(String) : undefined,
              permissionMode: msg.permissionMode,
              effort: msg.effort,
              memoryPaths: msg.memory_paths
            }
          }),
          // status enum: 'compacting' | 'requesting' | null. (SDKStatusMessage subtype:'status'.)
          ...(msg.subtype === 'status' && { sdkStatus: msg.status }),
          // Hook lifecycle: surface which hook + (for responses) success/error/cancelled
          // and exit code, so a FAILING hook stops looking like benign 'hook_response'.
          ...((msg.subtype === 'hook_started' || msg.subtype === 'hook_progress' || msg.subtype === 'hook_response') && {
            hook: { name: msg.hook_name, event: msg.hook_event, outcome: msg.outcome, exitCode: msg.exit_code }
          }),
          // mirror_error is a real error message (project mirror write failure); don't lose it.
          ...(msg.subtype === 'mirror_error' && { mirrorError: msg.error }),
          // Loop-side notifications carry user-facing text + priority.
          ...(msg.subtype === 'notification' && { notification: { text: msg.text, priority: msg.priority } }),
          ...(contentPreview && { contentPreview })
        });
      }

      // Handle error message type (non-fatal)
      if (msg.type === 'error') {
        const errorMsg = msg.error?.message || msg.error || 'unknown error';
        const errorType = msg.error?.type || 'unknown';
        console.error(`[${progressLabel}] SDK error (${errorType}): ${errorMsg}`);
      }

      // A declined request, whatever the result's subtype: the model's refusal is the
      // reason, not the schema mismatch, the is_error wrapper or the error subtype that
      // follows it. Permanent (retry.js); the message names the category.
      if (msg.type === 'result') {
        const declined = refusals.terminalRefusal(msg);
        if (declined) {
          clearTimeout(timeoutId);
          throw declinedError(declined, { resultMsg: msg });
        }
      }

      // A schema call that ended without output matching its schema (Opus 5.6 and Sonnet 5.6).
      // Whatever the result carries is not the answer, so nothing is extracted from it. Named
      // and transient: the same call sent again can succeed (retry.js isSchemaStop).
      // Only on a result that is otherwise a clean finish: a budget stop, the CLI's own retry
      // limit or an API failure that carries a stale stop reason keeps its own name and stays
      // permanent (the branches below).
      if (msg.type === 'result' && msg.subtype === 'success' && !msg.is_error && jsonSchema && msg.stop_reason === SCHEMA_STOP) {
        clearTimeout(timeoutId);
        const stopErr = new Error(
          `${SCHEMA_STOP_MARKER} (${SCHEMA_STOP}): ${resolvedModel} ended without output that matches the schema - ${progressLabel}; the output is not used, and the same call can succeed when sent again`
        );
        stopErr.sdkSubtype = SCHEMA_STOP;
        if (onProgress) {
          errorEmitted = true;
          emit({
            type: 'llm_error',
            elapsed: (Date.now() - startTime) / 1000,
            error: stopErr.message,
            errorName: stopErr.name,
            jsonSchema,
            ...resultDiagnostics(msg)
          });
        }
        throw stopErr;
      }

      // Handle successful result
      if (msg.type === 'result' && msg.subtype === 'success') {
        clearTimeout(timeoutId);

        const sdkDiagnostics = resultDiagnostics(msg);

        // A "success" result flagged is_error is a terminal API failure the CLI wrapped
        // after exhausting its internal api_retry attempts (live-verified 2026-07-22:
        // expired OAuth → assistant error 'authentication_failed', then subtype:'success'
        // + is_error:true + api_error_status:401 with the 401 text in msg.result). That
        // text is NOT model output: extracting it yields a misleading schema-mismatch
        // error, and a text-mode call would silently return the error string as content.
        // Throw the real failure, enriched so isTransientError classifies by status
        // (401/403 permanent → surface to operator; 429/5xx transient → node auto-retry).
        if (msg.is_error) {
          const status = typeof msg.api_error_status === 'number' ? msg.api_error_status : null;
          const reason = lastAssistantError || 'api_error_result';
          const preview = typeof msg.result === 'string' ? msg.result.slice(0, 300) : '';
          const authHint = (status === 401 || lastAssistantError === 'authentication_failed')
            ? ' — Claude Code credentials expired/invalid; re-authenticate with `claude /login`'
            : '';
          const resultErr = new Error(
            `SDK result error (${reason}${status !== null ? `, HTTP ${status}` : ''}) - ${progressLabel}: ${preview}${authHint}`
          );
          resultErr.sdkSubtype = reason;            // preserved through the abort-race catch (see below)
          if (status !== null) resultErr.apiErrorStatus = status;
          if (onProgress) {
            errorEmitted = true;
            emit({
              type: 'llm_error',
              elapsed: (Date.now() - startTime) / 1000,
              error: resultErr.message,
              errorName: resultErr.name,
              jsonSchema,
              ...sdkDiagnostics
            });
          }
          throw resultErr;
        }

        let finalResult;
        let outputChannel = null;
        let extractionError = null;
        if (jsonSchema) {
          // Control 1: SDK contract enforcement.
          // Per SDK bug #277, subtype='success' can arrive without structured_output.
          // The extractor falls back to parsing JSON from msg.result text and reports
          // which channel produced the value via the `channel` field.
          try {
            const extracted = extractStructuredOutput({
              structuredOutput: msg.structured_output,
              resultText: msg.result,
              schema: sdkSchema,
              label: progressLabel,
              model: resolvedModel
            });
            finalResult = extracted.value;
            outputChannel = extracted.channel;
          } catch (err) {
            extractionError = err;
          }
        } else {
          finalResult = msg.result;
        }

        // Every model that wrote part of the answer (the call's own assistant frames) and is
        // not the one the call resolved to under servedModelMatches. Any one of them fails
        // the call (lib/llm/model-substitution.js). The result's modelUsage (servedModels)
        // is recorded, not judged: it also lists the CLI's own helper requests. A call with
        // no frame naming a model has nothing to judge and is returned.
        const substitutes = substituteModelsOf(answerModels, resolvedModel);

        // A refusal signal earlier in the stream, then a clean finish on another stop
        // reason. If the schema then fails, the refusal is the better name for it, and the
        // schema failure rides along as its cause. If a substitute served any of it,
        // another model finished the declined request: a fallback the CLI never announced,
        // which the ruling forbids (a declined request is never answered by another model),
        // so it is declined too, naming that model. Otherwise the result is returned and
        // llm_complete records the signal as refusalSignal.
        const pendingRefusal = refusals.pending();
        if (pendingRefusal && (extractionError || substitutes.length > 0)) {
          const declined = substitutes.length > 0
            ? { ...pendingRefusal, fallbackModel: substitutes.join(', ') }
            : pendingRefusal;
          throw declinedError(declined, { resultMsg: msg, ...(extractionError && { cause: extractionError }) });
        }

        // No refusal signal, and a substitute served the call: a model substitution. The
        // result is not used. A schema failure the result also has rides along as the
        // cause, and its schemaErrors on the llm_error, as on a declined request.
        if (substitutes.length > 0) {
          const substitutionErr = new SdkModelSubstitutionError(
            { requestedModel: resolvedModel, servedModels: answerModels, label: progressLabel },
            extractionError ? { cause: extractionError } : undefined
          );
          console.error(`[${progressLabel}] ${substitutionErr.message}`);
          if (onProgress) {
            errorEmitted = true;
            emit({
              type: 'llm_error',
              elapsed: (Date.now() - startTime) / 1000,
              error: substitutionErr.message,
              errorName: substitutionErr.name,
              schemaErrors: extractionError?.schemaErrors ?? null,
              jsonSchema,
              ...sdkDiagnostics,
              answerModels: [...answerModels],
              refusalFallback: refusals.fallback()
            });
          }
          throw substitutionErr;
        }

        if (pendingRefusal) {
          console.warn(
            `[${progressLabel}] a refusal signal (category: ${pendingRefusal.category || 'none given'}) ` +
            `preceded a clean ${msg.stop_reason} finish; returning the result`
          );
        }

        // Emit diagnostics for BOTH success and extraction-failure paths.
        // llm_complete on success; llm_error on extraction failure. Same envelope.
        if (onProgress) {
          if (extractionError) {
            errorEmitted = true;
            emit({
              type: 'llm_error',
              elapsed: (Date.now() - startTime) / 1000,
              error: extractionError.message,
              errorName: extractionError.name,
              schemaErrors: extractionError.schemaErrors || null,
              jsonSchema,
              ...sdkDiagnostics,
              answerModels: [...answerModels]
            });
          } else {
            emit({
              type: 'llm_complete',
              elapsed: (Date.now() - startTime) / 1000,
              result: finalResult,
              jsonSchema,
              channel: outputChannel,
              ...sdkDiagnostics,
              answerModels: [...answerModels],
              refusalSignal: pendingRefusal,
              refusalFallback: refusals.fallback()
            });
          }
        }

        if (extractionError) throw extractionError;
        return finalResult;
      }

      // Cost ceiling tripped — explicit, non-transient. isTransientError matches
      // `error_max_budget_usd` in the subtype/message and returns false; the operator
      // must decide, we never auto-retry spend.
      // MUST precede the generic subtype.includes('error') branch (error_max_budget_usd also matches it).
      if (msg.type === 'result' && msg.subtype === 'error_max_budget_usd') {
        clearTimeout(timeoutId);
        const spent = typeof msg.total_cost_usd === 'number' ? msg.total_cost_usd.toFixed(2) : '?';
        const budgetErr = new Error(
          `SDK error_max_budget_usd: per-call budget exceeded ` +
          `($${spent} spent, limit $${Number(options.maxBudgetUsd).toFixed(2)}) - ${progressLabel}`
        );
        budgetErr.sdkSubtype = msg.subtype;
        budgetErr.sdkErrors = msg.errors || [];
        throw budgetErr;
      }

      // Handle error results (generic) — KEEP Task 2.1's enrichment so a sustained
      // upstream overload (error_during_execution / overloaded_error) stays auto-retryable.
      if (msg.type === 'result' && msg.subtype && msg.subtype.includes('error')) {
        clearTimeout(timeoutId);
        const errorDetails = msg.errors?.join(', ') || 'Unknown error';
        const sdkErr = new Error(`SDK ${msg.subtype}: ${errorDetails}`);
        sdkErr.sdkSubtype = msg.subtype;     // e.g. 'error_during_execution', 'error_max_budget_usd'
        sdkErr.sdkErrors = msg.errors || []; // e.g. ['overloaded_error']
        throw sdkErr;
      }

      // Handle other result types (e.g., cancelled, interrupted)
      if (msg.type === 'result') {
        clearTimeout(timeoutId);
        throw new Error(`SDK unexpected result: ${msg.subtype || 'unknown'}`);
      }
    }

    clearTimeout(timeoutId);
    throw new Error('SDK: No result received from query');

  } catch (error) {
    clearTimeout(timeoutId);

    // Resolve the error we will actually throw BEFORE emitting, so the llm_error below
    // carries the same message the caller (and the retry classifier) sees.
    let finalError;
    if (error instanceof StructuredOutputExtractionError) {
      // Preserve structured-output extraction errors as-is (they carry diagnostics)
      finalError = error;
    } else if (error && error.sdkSubtype) {
      // Our own enriched SDK errors (budget overrun / generic error-result) were thrown from the
      // stream loop, NOT by the idle abort — preserve them so a concurrent abort can't reclassify
      // a PERMANENT budget error as a retryable timeout (the cost ceiling must never auto-retry).
      finalError = error;
    } else if ((error && error.name === 'AbortError') || abortController.signal.aborted) {
      // It was an idle/stall abort. Message must still start with
      // "SDK timeout after" so isSdkTimeoutError (and thus isTransientError) keeps
      // classifying it as transient — the wording past that is diagnostic.
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      // Measure idle from the abort instant (captured in the timer callback), not
      // from the catch block which runs after iterator teardown — otherwise a real
      // stall reads e.g. "idle 900.1s (idle limit: 900s)", slightly self-contradictory.
      const idleSec = (((idleAbortedAt ?? Date.now()) - lastActivityAt) / 1000).toFixed(1);
      finalError = new Error(
        `SDK timeout after ${elapsed}s idle ${idleSec}s with no streamed activity ` +
        `(idle limit: ${idleTimeoutMs / 1000}s) - ${progressLabel}`
      );
    } else {
      finalError = error;
    }

    // A refusal signal earlier in the stream names whatever failure followed it: an
    // iterator throw, "no result received", or an idle abort, which would otherwise
    // read as a transient `SDK timeout` and be retried. The failure is kept as the cause.
    const pendingRefusal = refusals.pending();
    if (pendingRefusal && !isRefusalError(finalError)) {
      finalError = refusalError(pendingRefusal, finalError);
    }

    // Close the per-call record on EVERY failure path. Only three sites inside the loop
    // emit llm_error (a declined request, an is_error success result, an extraction
    // failure); an idle abort, error_max_budget_usd, a generic error result, "no result
    // received" and any iterator throw all land here. Without this emission the per-call log
    // (lib/observability/llm-call-log.js) keeps a prompt-only file with no outcome,
    // no index.jsonl line, and a retained in-flight entry holding the full prompt
    // (~250KB for the article call) — once per node-level retry, since each retry
    // mints a fresh callId. Wrapped because a throwing onProgress must not replace
    // the real failure with the logger's.
    if (!errorEmitted) {
      errorEmitted = true;
      try {
        emit({
          type: 'llm_error',
          elapsed: (Date.now() - startTime) / 1000,
          error: finalError && finalError.message,
          errorName: finalError && finalError.name,
          jsonSchema,
          ...(finalError instanceof SdkRefusalError && refusalFields(finalError))
        });
      } catch { /* the pipeline error below is the one that matters */ }
    }

    throw finalError;
  }
}

/**
 * Detect whether an error came from this module's idle/stall abort path. The
 * thrown message format is:
 *   `SDK timeout after <elapsed>s idle <idleSec>s with no streamed activity (idle limit: <limit>s) - <label>`
 * (built in the abort branch of sdkQueryImpl's catch). Callers wrapping
 * sdkQueryImpl with retry-on-timeout logic should use this rather than ad-hoc
 * substring matches that drift apart across call sites.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
function isSdkTimeoutError(err) {
  return Boolean(err && typeof err.message === 'string' && /SDK timeout after/.test(err.message));
}

/**
 * Get the model's idle (stall) window for compatibility with existing code.
 *
 * NOTE: the returned value is now an IDLE-window duration (15 min) — the max time
 * tolerated with NO streamed activity before aborting — NOT a total-duration cap.
 * A healthy long call that keeps streaming runs well past this. Callers must not
 * treat it as a hard end-to-end SLA.
 *
 * @param {string} model - Model name
 * @returns {number} - Idle window in milliseconds
 */
function getModelTimeout(model) {
  return MODEL_TIMEOUTS[model] || MODEL_TIMEOUTS.sonnet;
}

/**
 * Create a semaphore for limiting concurrency
 *
 * @param {number} limit - Maximum concurrent operations
 * @returns {Function} - Async function wrapper: (fn) => Promise
 *
 * @example
 * const semaphore = createSemaphore(3);
 * const results = await Promise.all(
 *   items.map(item => semaphore(() => processItem(item)))
 * );
 */
function createSemaphore(limit) {
  let running = 0;
  const queue = [];

  return async function withSemaphore(fn) {
    if (running >= limit) {
      await new Promise(resolve => queue.push(resolve));
    }

    running++;
    try {
      return await fn();
    } finally {
      running--;
      if (queue.length > 0) {
        const next = queue.shift();
        next();
      }
    }
  };
}

/**
 * Check if Claude Agent SDK is available
 *
 * @param {Function} sdkQuery - The traced sdkQuery function
 * @returns {Promise<boolean>}
 */
async function isClaudeAvailable(sdkQuery) {
  try {
    await sdkQuery({
      prompt: 'Respond with exactly: ok',
      model: 'haiku',
      systemPrompt: 'You are a health check. Respond with exactly one word: ok',
      // One fixed word: the cheapest, fastest level is enough (the Haiku 5.5 effort guide's 'low').
      effort: 'low',
      // H21 applies here too: an ungated call runs with the SDK's full default tool set,
      // which changed across the 0.3 line (Task tools, embedded find/grep). A one-word
      // health check needs none.
      disableTools: true
    });
    return true;
  } catch (error) {
    console.error('[SDK Health Check] Failed:', error.message);
    return false;
  }
}

module.exports = {
  sdkQueryImpl,
  query,  // Export raw SDK query for subagent use
  getModelTimeout,
  isClaudeAvailable,
  isSdkTimeoutError,
  createSemaphore,
  sanitizeSchemaForSdk,
  MODEL_TIMEOUTS,
  MODEL_BUDGETS,
  MODEL_IDS,
  MODEL_CHOICES,
  MODEL_SWITCHES,
  resolveModelIds,
  buildSdkOptions,
  SCHEMA_STOP,
  SCHEMA_STOP_MARKER
};
