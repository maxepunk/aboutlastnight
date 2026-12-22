/**
 * SDK startup check: no model call.
 *
 * Starts the bundled Claude Code on the options the pipeline sends (lib/llm/client.js
 * buildSdkOptions, one start per alias, in the isolation probe's call shapes) and sends it no
 * prompt: the prompt is a stream that never speaks, so no turn runs and no model is called. The
 * CLI itself still talks to Anthropic as it starts (its bootstrap data, the account's connector
 * list, telemetry). It then asks the running
 * CLI what it loaded. Run it after any change to the Agent SDK version, before the live probes:
 * it says whether the CLI takes the options at all, and whether any MCP server reached the
 * session, which the isolation forbids (mcpServers {} with strictMcpConfig). SDK 0.3.333 moved
 * the servers into the initialize request; an empty `mcpServers` sends none either way, and
 * `--strict-mcp-config` still goes on the command line.
 *
 * Two things keep outside servers out, and either is enough alone: `settingSources: []` (in CLI
 * 2.1.356 the operator's servers come in with the user settings, which it was not in 2.1.282)
 * and `strictMcpConfig`. So a clean start proves little by itself, and the check ends with two
 * controls, each one more start with nothing sent: the user settings loaded with the isolation
 * kept, which must still show no server (strictMcpConfig alone holds), and the user settings
 * loaded with strictMcpConfig off, which shows the servers this machine would leak. If that one
 * shows none, the machine has none to leak and the controls prove nothing either way; the run
 * says so.
 *
 * It cannot see the tool list, the memory paths, the thinking text or the model that answers:
 * those arrive with a turn, and scripts/probe-sdk-isolation.js reads them on a live call.
 *
 * Usage:
 *   node scripts/check-sdk-startup.js                  # fable, opus, sonnet, haiku
 *   node scripts/check-sdk-startup.js --model opus     # one or a comma list
 *   node scripts/check-sdk-startup.js --no-controls    # the starts alone
 *
 * Exits non-zero when a start fails or any MCP server is in a session. Requiring this file
 * starts nothing (require.main guard).
 */
'use strict';

const { PROBE_CALLS, PROBE_SCHEMA, parseModels } = require('./probe-sdk-isolation');
const { startupVerdict } = require('./lib/probe-verdicts');

const ANSWER_MS = 60000;
/** Servers connect after the CLI answers; a status read at once can miss one. */
const SETTLE_MS = 5000;
/** Every settings source, as a session with no isolation would load them. */
const ALL_SETTINGS = ['user', 'project', 'local'];

/** Reject when `promise` has not settled in `ms`. */
function within(promise, ms, what) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not answer in ${ms / 1000}s`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * Start the CLI for one alias, read what it loaded, and close it.
 *
 * @param {string} alias - a PROBE_CALLS key
 * @param {Object} deps
 * @param {Function} deps.query - the Agent SDK's query (injected so tests can stand in for it)
 * @param {Function} deps.buildSdkOptions - lib/llm/client.js
 * @param {Object} deps.modelIds - MODEL_IDS
 * @param {Function} [deps.change] - changes the built options in place (the controls)
 * @param {number} [deps.settleMs] - how long to let servers connect before reading them
 * @returns {Promise<{obs: Object, verdict: {ok: boolean, failures: string[]}}>}
 */
async function startOne(alias, { query, buildSdkOptions, modelIds, change = null, settleMs = SETTLE_MS }) {
  const abortController = new AbortController();
  const { options } = buildSdkOptions(
    { ...PROBE_CALLS[alias], systemPrompt: 'Startup check. Nothing is sent.', jsonSchema: PROBE_SCHEMA },
    abortController
  );
  if (change) change(options);
  // A prompt stream that never speaks: the CLI starts and answers control requests, and no
  // turn runs, so no model is called.
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  async function* nothing() { await held; }

  const obs = { alias, pinnedId: modelIds[alias], version: null, mcpServersApplied: undefined, servers: null, error: null };
  let session = null;
  try {
    session = query({ prompt: nothing(), options });
    const init = await within(session.initializationResult(), ANSWER_MS, 'Claude Code');
    obs.version = init.claude_code_version ?? null;
    obs.mcpServersApplied = init.mcp_servers_applied;
    if (settleMs > 0) await new Promise((resolve) => setTimeout(resolve, settleMs));
    const servers = await within(session.mcpServerStatus(), ANSWER_MS, 'The MCP status request');
    obs.servers = (Array.isArray(servers) ? servers : []).map((s) => ({ name: String(s.name), status: String(s.status) }));
  } catch (err) {
    obs.error = err && err.message ? err.message : String(err);
  } finally {
    release();
    try { if (session) session.close(); } catch (_) { /* closing a session that never started */ }
    abortController.abort();
  }
  return { obs, verdict: startupVerdict(obs) };
}

function report({ obs, verdict }) {
  const lines = [`[${obs.alias}] ${obs.pinnedId}  ${verdict.ok ? 'PASS' : 'FAIL'}  (Claude Code ${obs.version ?? 'version not reported'})`];
  if (Array.isArray(obs.servers)) {
    lines.push(`  MCP servers in the session: ${obs.servers.length === 0 ? 'none' : obs.servers.map((s) => `${s.name} (${s.status})`).join(', ')}`);
  }
  verdict.failures.forEach((f) => lines.push(`  x ${f}`));
  return lines.join('\n');
}

/**
 * The two controls, on one alias: what strictMcpConfig alone holds back, and what this machine
 * would leak without it.
 *
 * @param {string} alias
 * @param {Object} deps - startOne's
 * @returns {Promise<{ok: boolean, lines: string[]}>}
 */
async function runControls(alias, deps) {
  const names = (obs) => (obs.servers || []).map((s) => `${s.name} (${s.status})`).join(', ');
  const kept = await startOne(alias, { ...deps, change: (o) => { o.settingSources = ALL_SETTINGS.slice(); } });
  const off = await startOne(alias, { ...deps, change: (o) => { o.settingSources = ALL_SETTINGS.slice(); delete o.strictMcpConfig; } });
  const lines = ['Controls (user settings loaded, no prompt sent):'];
  if (kept.obs.error || off.obs.error) {
    lines.push(`  x a control start failed: ${kept.obs.error || off.obs.error}`);
    return { ok: false, lines };
  }
  const leaked = kept.obs.servers.length;
  const visible = off.obs.servers.length;
  lines.push(`  isolation kept: ${leaked === 0 ? 'no MCP server' : `x ${leaked} MCP servers reached the session: ${names(kept.obs)}`}`);
  lines.push(`  strictMcpConfig off: ${visible} MCP server${visible === 1 ? '' : 's'}${visible > 0 ? `: ${names(off.obs)}` : ''}`);
  if (leaked > 0) lines.push('  x strictMcpConfig no longer keeps the operator\'s servers out');
  else if (visible === 0) lines.push('  This machine has no MCP server to leak, so the controls prove nothing either way.');
  else lines.push('  strictMcpConfig alone keeps them out.');
  return { ok: leaked === 0, lines };
}

async function main(argv = process.argv.slice(2)) {
  let aliases;
  try {
    aliases = parseModels(argv);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 2;
    return;
  }
  require('./lib/console-env').loadConsoleEnv();   // the models the console runs, its switches included
  const { query, buildSdkOptions, MODEL_IDS } = require('../lib/llm/client');
  const deps = { query, buildSdkOptions, modelIds: MODEL_IDS };
  console.log(`SDK startup check: ${aliases.join(', ')} (one start each, no prompt sent, no model call)\n`);
  let failed = 0;
  for (const alias of aliases) {
    const result = await startOne(alias, deps);
    console.log(report(result) + '\n');
    if (!result.verdict.ok) failed++;
  }
  let controlsOk = true;
  if (!argv.includes('--no-controls')) {
    const controls = await runControls(aliases[aliases.length - 1], deps);
    console.log(controls.lines.join('\n') + '\n');
    controlsOk = controls.ok;
  }
  console.log(failed === 0 && controlsOk ? 'Every start passed.' : `${failed} of ${aliases.length} starts failed${controlsOk ? '' : ', and a control failed'}.`);
  process.exitCode = failed === 0 && controlsOk ? 0 : 1;
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Startup check crashed:', err);
    process.exit(1);
  });
}

module.exports = { startOne, runControls, report, main };
