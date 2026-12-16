/**
 * Node Helpers - Shared utilities for workflow nodes
 *
 * DRY extraction from photo-nodes.js, arc-specialist-nodes.js, evaluator-nodes.js, ai-nodes.js
 * These functions were duplicated 4x across node files.
 *
 * @module node-helpers
 */

const { sdkQuery, createProgressLogger } = require('../../llm');
const { createBatches, processWithConcurrency, pairRepliesWithBatch } = require('../../evidence-preprocessor');
const { getCanonicalName, getThemeNPCs } = require('../../theme-config');
const {
  carriedEdits, formatEditLines, locateQuotedText, CHANGED_EDITS_KEY, DIRECTOR_EDIT_PREFIX, EDIT_LINES_GUIDE, WEAVE_EDIT_LINES_GUIDE,
  MAP_EDIT_LINES_GUIDE, isMap, weaveDirectorsShare
} = require('../../hand-edit-diff');
const { WEAVE_CHECKS_SOURCE, MEETING_ROUNDS, weaveForRework, pickedAngleOf, weaveIdOf } = require('../../weave');
const { MAP_CHECKS_SOURCE } = require('../../map');

// ═══════════════════════════════════════════════════════════════════════════
// NON-ROSTER PC VALIDATION (Commit 8.xx)
// Three-category character model: Roster PCs, NPCs, Non-Roster PCs
// Non-roster PCs = valid game characters NOT in session roster and NOT NPCs
// They can appear in arcs (evidence-based mentions) but don't count for coverage
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get all non-roster PCs for a session
 *
 * Computes: allCharacters - roster - npcs
 *
 * Used by arc generation prompts to provide the LLM with the list of
 * valid non-roster characters that can be mentioned (evidence-based only).
 *
 * @param {string[]} roster - Session roster (characters present at investigation)
 * @param {string[]} allCharacters - All valid PC names from theme config
 * @param {string[]} npcs - NPC names from theme config
 * @returns {string[]} Array of non-roster PC first names
 */
function getNonRosterPCs(roster = [], allCharacters = [], npcs = []) {
  const rosterLower = new Set(roster.map(n => n.toLowerCase().trim()));
  const npcLower = new Set(npcs.map(n => n.toLowerCase().trim()));

  return allCharacters.filter(name => {
    const nameLower = name.toLowerCase().trim();
    return !rosterLower.has(nameLower) && !npcLower.has(nameLower);
  });
}

/**
 * Safely parse JSON with informative error messages
 *
 * Used by all nodes that receive Claude responses.
 * Provides context and response preview in error messages for debugging.
 *
 * @param {string} response - JSON string to parse
 * @param {string} context - Description for error messages (e.g., "arc analysis")
 * @returns {Object} Parsed JSON object
 * @throws {Error} With actionable message including context and response preview
 */
function safeParseJson(response, context = 'response') {
  try {
    return JSON.parse(response);
  } catch (error) {
    // Truncate response for logging (avoid huge error messages)
    const preview = response.length > 500
      ? response.substring(0, 500) + '... [truncated]'
      : response;

    throw new Error(
      `Failed to parse ${context}: ${error.message}\n` +
      `Response preview: ${preview}`
    );
  }
}

/**
 * Get SDK client from config or use default with progress logging
 *
 * Supports dependency injection for testing - nodes can receive
 * a mock client via config.configurable.sdkClient
 *
 * When using the real SDK (not a mock), automatically injects
 * progress logging via createProgressLogger. This provides visibility
 * into Claude's thinking and tool usage for all SDK calls.
 *
 * Commit 8.16: Extracts sessionId from config and passes to createProgressLogger
 * for SSE progress streaming. If sessionId is present, progress events are
 * emitted to progressEmitter for client consumption.
 *
 * SDK-proper error handling:
 * - Validates callback is a function before passing to SDK
 * - Catches and logs SDK error codes (RATE_LIMIT_EXCEEDED, etc.)
 *
 * @param {Object} config - Graph config with optional configurable.sdkClient and configurable.sessionId
 * @param {string} [context='sdk'] - Log prefix for progress messages (e.g., 'generateOutline')
 * @returns {Function} SDK query function (wrapped with logging if using real SDK)
 */
function getSdkClient(config, context = 'sdk') {
  // If mock client is injected (for testing), return it directly
  if (config?.configurable?.sdkClient) {
    return config.configurable.sdkClient;
  }

  // Extract sessionId for SSE streaming (Commit 8.16)
  const sessionId = config?.configurable?.sessionId || null;

  // Create progress logger with sessionId for SSE emission
  const progressLogger = createProgressLogger(context, sessionId);
  const hasValidLogger = typeof progressLogger === 'function';

  if (!hasValidLogger) {
    console.warn(`[${context}] createProgressLogger did not return a function, progress logging disabled`);
  }

  // SDK-proper: wrap with defensive callback validation and error handling
  return async (options) => {
    // Determine which onProgress to use (if any)
    const callerProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
    const effectiveProgress = callerProgress || (hasValidLogger ? progressLogger : undefined);

    try {
      return await sdkQuery({
        ...options,
        onProgress: effectiveProgress
      });
    } catch (error) {
      // SDK error codes per documentation
      if (error.code === 'RATE_LIMIT_EXCEEDED') {
        console.error(`[${context}] Rate limit exceeded - retry after delay`);
      } else if (error.code === 'AUTHENTICATION_FAILED') {
        console.error(`[${context}] Authentication failed - check API key`);
      } else if (error.code === 'CONTEXT_LENGTH_EXCEEDED') {
        console.error(`[${context}] Context too large - consider truncation`);
      }
      throw error;
    }
  };
}

/**
 * Create a timestamped result object
 *
 * Standardizes the structure of empty/error results across nodes.
 *
 * @param {string} type - Type of result (e.g., 'photo-analysis', 'specialist-analysis')
 * @param {Object} options - Additional fields to include
 * @returns {Object} Timestamped result object
 */
function createTimestampedResult(type, options = {}) {
  return {
    type,
    analyzedAt: new Date().toISOString(),
    ...options
  };
}

/**
 * Validate that required fields exist in an object
 *
 * @param {Object} obj - Object to validate
 * @param {string[]} requiredFields - Array of field names that must exist
 * @param {string} context - Description for error messages
 * @throws {Error} If any required field is missing
 */
function validateRequiredFields(obj, requiredFields, context) {
  const missing = requiredFields.filter(field => obj[field] === undefined);
  if (missing.length > 0) {
    throw new Error(`${context} missing required fields: ${missing.join(', ')}`);
  }
}

/**
 * Safely convert issues array to string for error messages
 *
 * Handles cases where issues may be undefined, non-array, or contain objects.
 *
 * @param {*} issues - Issues array (or undefined/other)
 * @returns {string} Human-readable issues string
 */
function formatIssuesForMessage(issues) {
  if (!Array.isArray(issues) || issues.length === 0) {
    return 'unspecified issues';
  }
  return issues
    .map(i => typeof i === 'string' ? i : JSON.stringify(i))
    .join(', ');
}

/**
 * Ensure value is an array (coerces string/object to single-element array)
 *
 * Used at node input boundaries per LangGraph pattern:
 * - Reducers handle merging, nodes handle validation
 * - Normalize data at boundaries, not in multiple places (DRY)
 *
 * @param {*} value - Value to normalize (string, array, object, null, undefined)
 * @returns {Array} Always returns an array
 *
 * @example
 * ensureArray(['a', 'b'])  // ['a', 'b']
 * ensureArray('single')    // ['single']
 * ensureArray(null)        // []
 * ensureArray(undefined)   // []
 * ensureArray({foo: 'bar'}) // [{foo: 'bar'}]
 */
function ensureArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

/**
 * Extract full content from evidence item with comprehensive fallback chain
 *
 * DRY extraction from routeTokensByDisposition (and the arc packages, until they went
 * in phase 4, brief 4.6).
 * Used to ensure evidence cards and pull quotes have verbatim content available.
 *
 * Fallback priority:
 * 1. fullContent (preprocessed field)
 * 2. fullDescription (memory tokens from Notion)
 * 3. rawData.fullDescription (nested memory token data)
 * 4. content (paper evidence)
 * 5. rawData.content (nested paper evidence data)
 * 6. rawData.description (legacy field)
 * 7. description (legacy field)
 * 8. summary (last resort)
 *
 * @param {Object} item - Evidence item (token or paper evidence)
 * @returns {string} Full content string (never null/undefined)
 */
function extractFullContent(item) {
  if (!item) return '';
  return item.fullContent ||
         item.fullDescription ||
         item.rawData?.fullDescription ||
         item.content ||
         item.rawData?.content ||
         item.rawData?.description ||
         item.description ||
         item.summary ||
         '';
}

/**
 * Synthesize playerFocus from session config and director notes
 *
 * SINGLE SOURCE OF TRUTH for playerFocus structure.
 * Used by:
 * - input-nodes.js (parseRawInput) when processing raw input
 * - fetch-nodes.js (loadDirectorNotes) for backwards compatibility with legacy files
 *
 * PlayerFocus drives arc analysis via the playerFocusAlignment criterion (15%).
 *
 * Phase 3 (brief 3.5):
 * - The whiteboard is read as its regions, each under the heading the players
 *   wrote. The suspect list that took the first group whose model-written label held
 *   "suspect" is gone, with the secondary and combined suspect lists built from it
 *   (nothing read them). An older parse's `groups` read as regions.
 * - A split final vote travels with the accusation (`votes`).
 * - With no charge, the investigation focus is the room's verdict on Marcus
 *   Blackwood's death; it no longer assumes a killing.
 *
 * @param {Object} sessionConfig - Session configuration with roster, accusation
 * @param {Object} directorNotes - Director notes with observations, whiteboard
 * @returns {Object} PlayerFocus object with investigation context
 */
function synthesizePlayerFocus(sessionConfig, directorNotes) {
  const whiteboard = directorNotes?.whiteboard || {};
  const rawProse = directorNotes?.rawProse || '';
  const quotes = directorNotes?.quotes || [];
  const postInvestigationDevelopments = directorNotes?.postInvestigationDevelopments || [];
  const accusation = sessionConfig?.accusation || {};

  // Each region of the whiteboard under the players' own heading. A parse from
  // before phase 3 has groups ({label, members}) in their place.
  const regions = Array.isArray(whiteboard.regions)
    ? whiteboard.regions
    : (Array.isArray(whiteboard.groups) ? whiteboard.groups : []).map(g => ({
      label: g?.label || '',
      location: '',
      entries: Array.isArray(g?.members) ? g.members : []
    }));

  // Extract connections as context
  const whiteboardConnections = (whiteboard.connections || []).map(c =>
    `${c.from} → ${c.to}${c.label ? ` (${c.label})` : ''}`
  );

  // Primary suspects from accusation
  const primarySuspects = accusation.accused || [];

  return {
    // What the article is about
    primaryInvestigation: accusation.charge || "How the room reached its verdict on Marcus Blackwood's death",

    // Who the group statement accused
    primarySuspects,

    // The formal accusation details. Brief 2.2: verdictKind travels with them, so a
    // verdict with no culprit (empty accused) reads as that and not as "not parsed".
    // Absent on a parse written before verdict kinds existed. Phase 3 (3.5): so does a
    // split final vote.
    accusation: {
      accused: accusation.accused || [],
      charge: accusation.charge || '',
      reasoning: accusation.notes || '',
      ...(accusation.verdictKind && { verdictKind: accusation.verdictKind }),
      ...(Array.isArray(accusation.votes) && { votes: accusation.votes })
    },

    // Director observations (what ACTUALLY happened - highest weight for narrative)
    // Enriched schema (2026-04): raw prose + quote bank + post-investigation news
    directorObservations: {
      rawProse,
      quotes,
      postInvestigationDevelopments
    },

    // The whiteboard parse: a model's reading of the photo of the room's working
    // notes, context for how the room reasoned (renderWhiteboardConnections labels it so)
    whiteboardContext: {
      namesFound: whiteboard.names || [],
      regions,
      connections: whiteboardConnections,
      notes: whiteboard.notes || [],
      structureType: whiteboard.structureType || 'unknown',
      ambiguities: whiteboard.ambiguities || []
    },

    // Emotional hook - synthesized from accusation reasoning
    emotionalHook: accusation.notes || '',

    // Open questions - things to explore in article
    openQuestions: [
      ...(whiteboard.notes || []),
      ...whiteboardConnections
    ]
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// EVIDENCE CURATION HELPERS
// ═══════════════════════════════════════════════════════════════════════════════
//
// These functions support the hybrid programmatic + batched AI curation approach.
// Token routing is done programmatically (no AI needed since disposition is already tagged).
// Paper evidence scoring is done via batched Sonnet calls.
// Report building is done programmatically from scored items.

/**
 * Route memory tokens by disposition (NO AI needed)
 *
 * Token disposition is already tagged during fetchMemoryTokens.
 * This function simply filters and transforms based on that tag.
 *
 * @param {Array} tokens - Preprocessed token items with disposition field
 * @returns {Object} { exposed: Array, buried: Array }
 */
function routeTokensByDisposition(tokens) {
  // Defensive check for invalid input
  if (!Array.isArray(tokens)) {
    console.warn('[routeTokensByDisposition] Invalid tokens array, returning empty routing');
    return { exposed: [], buried: [] };
  }

  const exposed = [];
  const buried = [];

  for (const t of tokens) {
    if (t.disposition === 'exposed') {
      exposed.push({
        id: t.id,
        sourceType: 'memory-token',
        owner: t.ownerLogline,
        summary: t.summary,
        // DRY: Use extractFullContent() helper for verbatim quoting
        fullContent: extractFullContent(t),
        // Legacy content field kept for backwards compatibility
        content: extractFullContent(t),
        characterRefs: t.characterRefs ?? [],
        narrativeTimeline: t.narrativeTimelineContext,
        temporalContext: 'PARTY',
        tags: t.tags ?? [],
        // Preserve raw data for downstream use
        rawData: t.rawData
      });
    } else if (t.disposition === 'buried') {
      buried.push({
        // id intentionally omitted — token IDs like "sam004" leak whose memory was buried
        // Evidence boundaries: Nova CANNOT know whose memories went to which accounts
        sourceType: 'memory-token',
        shellAccount: t.shellAccount,
        amount: t.transactionAmount,
        time: t.sessionTransactionTime,
        temporalContext: 'INVESTIGATION'
      });
    }
    // All tokens are now either 'exposed' or 'buried' — no unknown disposition
  }

  return { exposed, buried };
}

/**
 * Extract owner name from logline for compact summaries
 *
 * Returns canonical full name (e.g., "Alex Reeves" instead of "Alex")
 * to ensure consistent character attribution across the pipeline.
 *
 * @param {string} ownerLogline - e.g., "Alex's memory of..." or "ALEX: ..."
 * @param {Object} canonicalCharacters - Notion-derived map of firstName -> fullName
 * @returns {string} Canonical full name (e.g., "Alex Reeves") or first name if not found
 */
function extractOwnerName(ownerLogline, canonicalCharacters = {}) {
  if (!ownerLogline) return 'Unknown';
  // Extract first name from "Alex's memory of..." or "ALEX: ..."
  const match = ownerLogline.match(/^(\w+)/);
  const firstName = match ? match[1] : ownerLogline.substring(0, 20);
  // Map to canonical full name using Notion-derived map
  return getCanonicalName(firstName, canonicalCharacters);
}

/**
 * Build compact summaries of exposed tokens for corroboration scoring
 *
 * These summaries are included in each paper scoring batch to enable
 * the +2 TOKEN_CORROBORATION criterion.
 *
 * @param {Array} exposedTokens - Routed exposed tokens
 * @param {Object} canonicalCharacters - Notion-derived map of firstName -> fullName
 * @returns {Array} Compact summaries (~80 chars each)
 */
function buildExposedTokenSummaries(exposedTokens, canonicalCharacters = {}) {
  return exposedTokens.map(t => ({
    id: t.id,
    owner: extractOwnerName(t.owner, canonicalCharacters),
    chars: (t.characterRefs || []).slice(0, 3).join(', '),
    gist: (t.summary || '').substring(0, 60)
  }));
}

/**
 * Derive active narrative threads from included paper + exposed tokens
 *
 * @param {Array} includedPaper - Paper evidence items that scored >= 2
 * @param {Array} exposedTokens - Routed exposed tokens
 * @returns {Array} Up to 10 narrative thread names
 */
function deriveNarrativeThreads(includedPaper, exposedTokens) {
  // Defensive check for invalid inputs
  if (!Array.isArray(includedPaper) || !Array.isArray(exposedTokens)) {
    console.warn('[deriveNarrativeThreads] Invalid input arrays, returning empty threads');
    return [];
  }

  const threads = new Set();

  // Collect narrative threads from paper evidence
  for (const p of includedPaper) {
    const itemThreads = p.narrativeThreads || p.rawData?.narrativeThreads;
    if (Array.isArray(itemThreads)) {
      itemThreads.forEach(t => threads.add(t));
    }
  }

  // Add threads from token tags that match known thread patterns
  const threadKeywords = ['funding', 'marriage', 'drug', 'espionage', 'party', 'underground', 'memory'];
  for (const t of exposedTokens) {
    const tags = t.tags ?? [];
    if (Array.isArray(tags)) {
      tags.forEach(tag => {
        if (typeof tag === 'string' && threadKeywords.some(k => tag.toLowerCase().includes(k))) {
          threads.add(tag);
        }
      });
    }
  }

  return [...threads].slice(0, 10);
}

/**
 * Build curationReport programmatically from scored items
 *
 * This replaces the Opus-generated curationReport with a programmatic version
 * that's faster and more reliable.
 *
 * @param {Array} scoredPaper - Paper evidence items with score, include, criteriaMatched, etc.
 * @param {Array} exposedTokens - Routed exposed tokens
 * @param {Object} context - { roster, suspects }
 * @returns {Object} curationReport with included, excluded, curationSummary
 */
function buildCurationReport(scoredPaper, exposedTokens, context) {
  // Defensive validation
  if (!context || typeof context !== 'object') {
    console.warn('[buildCurationReport] Invalid context, using defaults');
    context = { roster: [], suspects: [] };
  }

  // Ensure scoredPaper is an array
  if (!Array.isArray(scoredPaper)) {
    console.warn('[buildCurationReport] Invalid scoredPaper array, returning empty report');
    scoredPaper = [];
  }

  // Ensure exposedTokens is an array
  if (!Array.isArray(exposedTokens)) {
    console.warn('[buildCurationReport] Invalid exposedTokens array');
    exposedTokens = [];
  }

  const included = scoredPaper.filter(p => p.include);
  const excluded = scoredPaper.filter(p => !p.include);

  // Extract unique characters from exposed tokens
  const tokenCharacters = [...new Set(
    exposedTokens.flatMap(t => t.characterRefs || [])
  )];

  // Derive active narrative threads from included paper + exposed tokens
  const activeThreads = deriveNarrativeThreads(included, exposedTokens);

  return {
    included: included.map(p => ({
      name: p.name,
      score: p.score,
      criteriaMatched: p.criteriaMatched || [],
      relevanceNote: p.relevanceNote || ''
    })),
    excluded: excluded.map(p => ({
      name: p.name,
      score: p.score,
      reason: p.excludeReason || 'insufficientConnection',
      note: p.excludeNote || '',
      rescuable: p.rescuable ?? (p.score >= 1)
    })),
    curationSummary: {
      totalUnlocked: scoredPaper.length,
      totalCurated: included.length,
      totalExcluded: excluded.length,
      rosterPlayers: context.roster || [],
      tokenCharacters,
      suspects: context.suspects || [],
      activeNarrativeThreads: activeThreads
    }
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// ARC VALIDATION HELPERS
// ═══════════════════════════════════════════════════════════════════════════════
//
// These functions support programmatic validation of arc generation output.
// Strict ID matching replaces LLM semantic matching for evidence grounding.

/**
 * Extract all valid evidence IDs from evidence bundle
 *
 * Used for strict programmatic validation of arc keyEvidence references.
 * Arcs can only reference evidence IDs that exist in this set.
 *
 * Commit 8.12: Created for arc validation - evidence grounding must be strict.
 *
 * @param {Object} evidenceBundle - Curated evidence bundle from Phase 1.8
 * @returns {Set<string>} Set of all valid evidence IDs
 */
function buildValidEvidenceIds(evidenceBundle) {
  const ids = new Set();

  if (!evidenceBundle) {
    console.warn('[buildValidEvidenceIds] No evidence bundle provided');
    return ids;
  }

  // Exposed tokens - use both id and tokenId as valid references
  const exposedTokens = evidenceBundle.exposed?.tokens || [];
  for (const t of exposedTokens) {
    if (t.id) ids.add(t.id);
    if (t.tokenId) ids.add(t.tokenId);
  }

  // Exposed paper evidence - use id, notionId, name, and pageId as valid references.
  // notionId (brief 2.1): a rescued item has no `id`, and the record view names it
  // by its Notion id, so an arc citing the id it was shown must pass this check.
  const exposedPaper = evidenceBundle.exposed?.paperEvidence || [];
  for (const p of exposedPaper) {
    if (p.id) ids.add(p.id);
    if (p.notionId) ids.add(p.notionId);
    if (p.name) ids.add(p.name);  // Some arcs reference by name
    if (p.pageId) ids.add(p.pageId);  // Notion page ID
  }

  // NOTE: Buried transactions and relationships are intentionally EXCLUDED from valid IDs.
  // A buried sale is the ledger's: a piece of evidence names it as "ledger" (phase 4b,
  // brief 1B; lib/evidence.js EVIDENCE_SOURCES).

  console.log(`[buildValidEvidenceIds] Extracted ${ids.size} valid evidence IDs`);
  return ids;
}

// ═══════════════════════════════════════════════════════════════════════════════
// REVISION CONTEXT HELPER (DRY)
// ═══════════════════════════════════════════════════════════════════════════════
//
// Centralized helper for building revision context across all revision loops.
// Addresses the "whack-a-mole" problem where fixing one issue causes regression
// of previously-correct output. By providing the full previous output + specific
// feedback, the revision prompt enables TARGETED fixes instead of full regeneration.
//
// SOLID: Single Responsibility - this helper only formats revision context
// SOLID: Open/Closed - extensible for new phases without modification
// SOLID: Dependency Inversion - nodes depend on this abstraction, not vice versa

/**
 * The bar a structural criterion must reach, as every judge prompt states it: a
 * criterion scored below it failed. One constant for the judges (evaluator-nodes.js
 * imports it from here, since it already requires this file) and for the revision
 * context, whose must-fix lines are a failed criterion's fix when the evaluation lists
 * no must-fix line of its own (phase 18, run 2b, brief K).
 */
const STRUCTURAL_PASS_SCORE = 0.8;

/**
 * The rework's line under SHOULD CONSIDER (phase 3, 3.10): where the items came from, and
 * no rule for them. What a rework does with a suggestion is WHAT THIS REWORK DOES's to
 * say, once (R23). The generation prompts' old preamble added "Apply them where they serve
 * the piece", which in a rework is a second, wider scope; it went with its last reader,
 * the parked detective's branch (phase 4, brief 4.7c; R1).
 */
const REWORK_SHOULD_CONSIDER_LINE = 'These came from the evaluation that ran before this pass.';

/**
 * The code checks that write validationResults, keyed by the `source` each stamps on
 * it, with the label the journalist revision context prints its lines under.
 *
 * The 4b fix batch (the integrator's ruling): a code check's findings reach an automatic
 * rework too, written in code with must-fix steps only. Only a judge's revisionGuidance
 * is left out of an automatic pass.
 *
 * Phase 4 (brief 4.4): a code check's lines print under its own label in place of ISSUES
 * TO ADDRESS, each line the defect and its fix, and the automatic scope names the label.
 * The weave checks (lib/weave.js checkWeave, the arc stage's check node) are the first;
 * they replace the arc check, whose roster coverage left the arc stage. The map checks
 * (lib/map.js mapFindings, the map's check node; brief 4.6) are the second. A code check
 * scores nothing. Phase 18, run 2b (brief K): a check's lines print as they always have, and
 * only a judge's findings read a limit's name in place of its code.
 */
const CODE_CHECKS = {
  [WEAVE_CHECKS_SOURCE]: {
    label: 'WEAVE CHECK FAILURES'
  },
  [MAP_CHECKS_SOURCE]: {
    label: 'MAP CHECK FAILURES'
  }
};

/** The heading a judge's must-fix lines print under in a rework; a code check's label takes its place. */
const ISSUES_HEADING = 'ISSUES TO ADDRESS';

/** The label over the director's note in a rework, at every stop (run 2c, R36; the wording doc's part 8). */
const DIRECTOR_NOTE_LABEL = "THE DIRECTOR'S NOTE:";

/**
 * The blank line, then the opening of a block that can follow the director's note in a revision
 * context: the findings' heading on a line of its own (ISSUES_HEADING or a code check's label),
 * the <HAND_EDITS> tag (whole, or emptied as the removed-phrase scan leaves it), or the rule over
 * WHAT THIS REWORK DOES, which always comes last.
 */
const AFTER_DIRECTOR_NOTE = new RegExp(
  `\\n\\n(?=(?:${[ISSUES_HEADING, ...Object.values(CODE_CHECKS).map((check) => check.label)].join('|')}):\\n|<HAND_EDITS>|═)`,
  'g'
);

/**
 * Where the director's note ends in a revision context (run 2c, R36): the note runs from the line
 * after DIRECTOR_NOTE_LABEL to the blank line before the context's next block, since buildRevisionContext
 * prints its blocks in a fixed order and nothing of its own between the note and the next block.
 * One rule, which the removed-phrase scan reads (lib/__tests__/fixtures/removed-phrases.js); until
 * run 2c the note's NOTE line marked the end. A paragraph of the note that opened exactly as one of
 * those blocks does would end it early, a case no note has shown.
 *
 * @param {string} text - a revision context, or a prompt that holds one
 * @param {number} from - where the note's text begins
 * @returns {number} the index of the blank line that closes the note, or -1 when no block follows
 */
function directorNoteEnd(text, from) {
  AFTER_DIRECTOR_NOTE.lastIndex = from;
  const end = AFTER_DIRECTOR_NOTE.exec(String(text));
  return end ? end.index : -1;
}

/** The code check that wrote these results, by its own `source` key, or null for a judge. */
function codeCheckOf(validationResults) {
  const source = validationResults?.source;
  return typeof source === 'string' && Object.prototype.hasOwnProperty.call(CODE_CHECKS, source) ? CODE_CHECKS[source] : null;
}

/** The codes a judge's finding opens with, as one group: the one pattern leadingRuleIds and withLimitNames read. */
const LEADING_RULE_IDS = /^\s*((?:T\d{1,2}(?:\s*(?:,|&|\/|and)\s*)?)+)/;

/**
 * The rule ids a finding opens with ("T3: ...", "T4, T6: ..."), or none: the one reading,
 * which the verdict guard (evaluator-nodes.js) and the rework's filter below both use.
 *
 * @param {*} finding
 * @returns {string[]}
 */
function leadingRuleIds(finding) {
  const lead = String(finding == null ? '' : finding).match(LEADING_RULE_IDS);
  return lead ? lead[1].match(/T\d{1,2}/g) : [];
}

/**
 * A judge's finding as a rework reads it (phase 18, run 2b, brief K; R27): each code it opens
 * with replaced by the limit's name (evaluator-nodes.js LIMIT_CODES), the separators between
 * them and the rest of the finding as stored. Nothing a writer or a rework reads names a rule
 * by number; the stored finding, the console and the judges' parsing still read the code
 * (leadingRuleIds). A code it does not hold stays as it is.
 *
 * LIMIT_CODES is read when a finding is named, not when this file loads: evaluator-nodes.js
 * requires this file at its top, so a require here at load would read it half built.
 *
 * @param {string} finding
 * @returns {string}
 */
function withLimitNames(finding) {
  const text = String(finding);
  const lead = text.match(LEADING_RULE_IDS);
  if (!lead) return text;
  const { LIMIT_CODES } = require('./evaluator-nodes');
  const named = lead[0].replace(/T\d{1,2}/g, (code) => {
    const limit = LIMIT_CODES.find((each) => each.code === code);
    return limit ? limit.name : code;
  });
  return `${named}${text.slice(lead[0].length)}`;
}

/**
 * A verdict as a rework may read it, beside the director's standing edits (FA,
 * requirement 7): every finding located in the director's text left out (lib/hand-edit-diff.js
 * locateQuotedText: a quote of an edit's text, of a cut, or of a sentence a rewrite
 * removed). That is each structural issue and each suggestion that quotes it, a
 * criterion's notes and fix that quote it or that sit under the rule ids of an issue left
 * out (requirement 5; the verdict's `criteriaRules`), its score staying, and the judge's
 * guidance once one of its issues was left out or it quotes the director's text, since
 * its steps walk through those issues. At a send-back the verdict is the one the stop showed,
 * which no judge wrote with the director's newest edits in view (final review, finding
 * 3); after an evaluation the verdict guard has already left such findings out, so this
 * is the same rule held at the rework's door.
 *
 * A code check's failures stay whole (phase 4b, brief 1B): the checks read only the writer's
 * text (R11), and file a fault the director's change causes as a concern, so every failure
 * is the writer's to fix. Since phase 4b a weave check's line names the line it is about in
 * the director's words for it, which may be words the director wrote, such as the name of a
 * thread they added whose evidence the writer gave a document the record lacks: read as a
 * finding located in their text, it would never reach the rework that fixes it.
 *
 * @param {Object|null} validationResults
 * @param {Object[]} edits - the standing edits the rework's starting version carries
 * @param {Object} output - that version
 * @returns {Object|null}
 */
function withoutDirectorsFindings(validationResults, edits, output) {
  if (!validationResults || typeof validationResults !== 'object' || edits.length === 0) return validationResults;
  if (codeCheckOf(validationResults)) return validationResults;
  const located = (text) => typeof text === 'string' && locateQuotedText(text, edits, output).editIds.length > 0;
  const keep = (finding) => !located(typeof finding === 'string' ? finding : (finding && finding.message));
  const verdict = { ...validationResults };
  let issueLeftOut = false;
  const leftOutRules = new Set();
  ['structuralIssues', 'issues'].forEach((key) => {
    if (!Array.isArray(verdict[key])) return;
    const kept = verdict[key].filter(keep);
    verdict[key].filter((finding) => !kept.includes(finding)).forEach((finding) => {
      issueLeftOut = true;
      leadingRuleIds(typeof finding === 'string' ? finding : (finding && finding.message)).forEach((id) => leftOutRules.add(id));
    });
    verdict[key] = kept;
  });
  const rulesOf = (key) => (verdict.criteriaRules && Array.isArray(verdict.criteriaRules[key]) ? verdict.criteriaRules[key] : []);
  if (Array.isArray(verdict.advisoryWarnings)) {
    verdict.advisoryWarnings = verdict.advisoryWarnings
      .filter((w) => keep(w) && !(typeof w === 'string' && w.startsWith(DIRECTOR_EDIT_PREFIX)));
  }
  if (verdict.criteriaScores && typeof verdict.criteriaScores === 'object') {
    verdict.criteriaScores = Object.fromEntries(Object.entries(verdict.criteriaScores).map(([key, value]) => {
      if (!value || typeof value !== 'object') return [key, value];
      const covered = rulesOf(key).some((id) => leftOutRules.has(id));
      if (!covered && !located([value.notes, value.fix].filter((t) => typeof t === 'string').join(' '))) return [key, value];
      const { notes, fix, ...score } = value;
      return [key, score];
    }));
  }
  ['revisionGuidance', 'feedback'].forEach((key) => {
    if (typeof verdict[key] === 'string' && verdict[key] && (issueLeftOut || located(verdict[key]))) verdict[key] = '';
  });
  return verdict;
}

/**
 * Build revision context for any phase (DRY helper)
 *
 * This solves the "whack-a-mole" revision problem by providing:
 * 1. The FULL previous output that was evaluated (not just a summary)
 * 2. What needs to change, each finding once
 *
 * The context (phase 3, brief 3.3; TH7) has no fixed "preserve" text: the director's note
 * sets how much a send back keeps. Phase 3 (3.10; R23): an automatic pass fixes the must-fix
 * items and takes up a suggestion only where it touches a line it is already changing for
 * one; everything else stays word for word, for the reason the context gives with it (the 4b
 * fix batch). A code check's lines print under the check's own label (CODE_CHECKS) in place
 * of ISSUES TO ADDRESS (phase 4, brief 4.4).
 *
 * Phase 18, run 2b (brief K; R27): a rework is shown findings, not scores. The evaluation is
 * its must-fix lines under their heading and, on an automatic pass, its suggestions under
 * SHOULD CONSIDER, each finding once. No summary, confidence, readiness line, score,
 * criterion's name or judge's guidance prints: the prompt read found one finding stated three
 * times (a criterion's fix, the must-fix line, the guidance) ahead of the director's note. An
 * evaluation that failed a criterion and lists no must-fix line has the failed criteria's
 * fixes as its must-fix lines. A judge's finding reads the limit's name in place of its code
 * (withLimitNames). On a director's round the note comes first, then the findings, the
 * director's edits and the scope, and the suggestions stay out, since the note is the task.
 *
 * One context for every theme (phase 4, brief 4.7c; R1): the parked detective's branch,
 * its PRESERVE lists, its four numbered instructions, its SHOULD CONSIDER preamble and its
 * previous-output header, went with the old stages its reworks wrote, and with it the
 * theme option that chose it.
 *
 * @param {Object} options - Revision context options
 * @param {string} options.phase - Phase name ('arcs', 'outline', 'article')
 * @param {number} options.revisionCount - Current revision attempt number
 * @param {Object} options.validationResults - The evaluation's own record of what it
 *   found: `phase`, `passed`, `criteriaScores`, `structuralIssues` (must fix),
 *   `advisoryWarnings` (should consider), `revisionGuidance`. The rework reads the two lists,
 *   and a failed criterion's fix only when the must-fix list is empty. All three of
 *   evaluatePhase's post-SDK returns write one — pass, fail under the cap, fail
 *   at the cap — as does the fact-check short-circuit, so a rework that follows
 *   an evaluation never reads a stale verdict. (Its error branch and its two
 *   skip branches return no record at all, leaving whatever the channel held.)
 * @param {Object|Array} options.previousOutput - The full previous output to improve. A story
 *   map (phase 4, brief 4.6) gets the map's context: its edits' wording, and, since no
 *   evaluator reads the map (spec 5.4; brief 4.6b), no evaluation line when no check result
 *   is in hand and no line about the evaluator's issues after the director's note
 * @param {string|null} [options.humanFeedback] - Human reviewer feedback (highest priority in revision prompt)
 * @param {Object|Array|null} [options.handEdits] - the director's standing edits at this stop
 *   (lib/hand-edit-diff.js: the state channel, a list of edits, or a diff stored before the
 *   edits had ids); those `previousOutput` carries are rendered as <HAND_EDITS> (F1), and
 *   no finding located in their text reaches the rework (withoutDirectorsFindings; FA)
 * @param {number} [options.round] - the director's round a send back opens (the stop's
 *   "Round N"); named in the banner of a send-back rework (brief 2.3)
 * @param {string} [options.outputName] - what the context calls the output the rework
 *   starts from, where it differs from the phase's name: 'weave' for the arc stage's
 *   rework (phase 4, brief 4.4). The phase still names the stamp the findings must carry.
 * @param {'reweave'|'send-back'|null} [options.meetingRound] - the story meeting's round
 *   mark (brief 4.5; lib/weave.js meetingRoundOf). The weave's rework always passes it, and
 *   then the mark, never the note's presence, decides: a reweave fits the director's
 *   changes in and keeps every other line; a send-back takes the note as its task; null is
 *   an automatic pass, which reads no note. Its <HAND_EDITS> reads the meeting's changes,
 *   and a director's round prints no evaluation, since its rework reads no finding from
 *   before the round. Its PREVIOUS OUTPUT prints the weave as the rework reads it (lib/weave.js
 *   weaveForRework: no pick). A caller that leaves it out (the outline and the article)
 *   decides by the note's presence, as before.
 * @returns {Object} { contextSection, previousOutputSection }
 *
 * @example
 * const { contextSection, previousOutputSection } = buildRevisionContext({
 *   phase: 'arcs',
 *   outputName: 'weave',
 *   revisionCount: 1,
 *   validationResults: state.validationResults,
 *   previousOutput: state.weave
 * });
 */
/** Words joined as a list is read: "a", "a and b", "a, b and c". */
function listOfWords(words) {
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words.join('');
}

/**
 * The ids of the director's standing edits a reweave fits into the angle they have open (3 final,
 * item 1; spec 2026-10-06 section 7, R3): each edit on that angle (a line of its pitch, a thread
 * they flipped into or out of it), on "from your notes" when it is the first angle (R11), on one of its threads (a thread's name or line, a thread they
 * added to it), or on a connection between two of its threads. Each edit is read by the element its
 * place names first (lib/hand-edit-diff.js `at`).
 *
 * @param {Object[]} edits - the standing edits the version carries
 * @param {Object} weave - the version the rework starts from
 * @param {Object} open - the angle the director has open
 * @returns {string[]}
 */
function openAngleEditIds(edits, weave, open) {
  const idOf = (value) => (typeof value === 'string' ? value.trim() : '');
  const openId = weaveIdOf(open);
  const firstAngle = (Array.isArray(weave && weave.angles) ? weave.angles : []).find((angle) => angle && typeof angle === 'object');
  const firstId = firstAngle ? weaveIdOf(firstAngle) : '';
  const threadIds = new Set((Array.isArray(open.threads) ? open.threads : []).map(idOf).filter(Boolean));
  const joins = new Map((Array.isArray(weave && weave.connections) ? weave.connections : [])
    .filter((connection) => connection && typeof connection === 'object')
    .map((connection) => [weaveIdOf(connection), Array.isArray(connection.joins) ? connection.joins.map(idOf) : []]));
  return edits.filter((edit) => {
    const at = Array.isArray(edit.at) ? edit.at : [];
    const collection = at[0] && at[0].key;
    if (collection === 'fromYourNotes') return firstId !== '' && firstId === openId;
    const id = at[1] && at[1].match ? weaveIdOf(at[1].match) : '';
    if (!id) return false;
    if (collection === 'angles') return id === openId;
    if (collection === 'threads') return threadIds.has(id);
    if (collection === 'connections') {
      const joined = joins.get(id) || [];
      return joined.length === 2 && joined.every((thread) => threadIds.has(thread));
    }
    return false;
  }).map((edit) => edit.id);
}

function buildRevisionContext(options) {
  const { phase, revisionCount, previousOutput, handEdits, round } = options;
  const outputName = typeof options.outputName === 'string' && options.outputName ? options.outputName : phase;

  // Brief 4.5 (ruling 1): at the story meeting the round mark decides the scope, the banner
  // and the rules for the director's edits; the note is only what the director wrote. Every
  // other caller decides by the note's presence, as before.
  const meetingMode = Object.prototype.hasOwnProperty.call(options, 'meetingRound');
  const meetingRound = meetingMode && MEETING_ROUNDS.includes(options.meetingRound) ? options.meetingRound : null;
  const directorsRound = meetingMode ? meetingRound !== null : Boolean(options.humanFeedback);
  const humanFeedback = meetingMode && !meetingRound ? null : options.humanFeedback;

  // Brief 4.6: the map's context, when the version the rework starts from is a map. Its
  // edits have their own wording below, and since no evaluator reads the map (spec 5.4;
  // brief 4.6b), it prints no evaluation line without a check result and no line about the
  // evaluator's issues after the director's note.
  const mapMode = !meetingMode && phase === 'outline' && isMap(previousOutput);

  // F1: the director's edits the version this rework starts from carries, by id. FA
  // (requirement 7): the rework reads the verdict without the findings located in them.
  const standingEdits = carriedEdits(handEdits, previousOutput);
  const validationResults = withoutDirectorsFindings(options.validationResults, standingEdits, previousOutput);

  // ─────────────────────────────────────────────────────────────────────────────
  // Build context section (the findings a rework acts on)
  // ─────────────────────────────────────────────────────────────────────────────

  // ───────────────────────────────────────────────────────────────────────────
  // PROMPT-REVIEW B4: the evaluator's feedback has to arrive in a form the
  // reviser can act on.
  //
  // The evaluator emits criteriaScores as {score, type, notes, fix} objects and
  // splits its findings into structuralIssues/advisoryWarnings. This builder used
  // to interpolate the objects directly (`[object Object]`) and only read a legacy
  // `issues` array (absent from the current schema, so every revision prompt said
  // "(no specific issues listed)"). Measured on five consecutive sessions: the
  // reviser was told to make targeted fixes with nothing to target.
  //
  // Shared-channel half: validationResults is ONE channel for all three phases,
  // so the outline reviser consumed the arc evaluator's leftovers. A mismatched
  // stamp now drops the block entirely — no feedback beats wrong feedback.
  // ───────────────────────────────────────────────────────────────────────────

  /** Accept both the current {score,...} object and the legacy bare number. */
  const scoreOf = v => typeof v === 'number' ? v : (v && typeof v.score === 'number' ? v.score : null);

  const stamped = validationResults?.phase;
  const phaseMismatch = !!(stamped && stamped !== phase);

  const criteria = phaseMismatch ? {} : (validationResults?.criteriaScores || {});

  // Brief 1.3: must-fix and should-consider are two lists, not one. Concatenated,
  // an advisory suggestion arrived at the writer as a defect it had to fix.
  // A judge's own `issues` array never reaches a rework (brief 4.7c); its must-fix list is
  // `structuralIssues`.
  const rawIssues = phaseMismatch ? [] : (validationResults?.structuralIssues || []);

  const advisories = phaseMismatch ? [] : (validationResults?.advisoryWarnings || []);

  // A code check's guidance text, which prints under the check's label. A judge's guidance
  // (revisionGuidance, or a legacy record's feedback) never reaches a rework (brief K): its
  // steps restate the must-fix lines, and the prompt read found it the third copy of one fix.
  const feedback = phaseMismatch
    ? ''
    : (validationResults?.revisionGuidance || validationResults?.feedback || '');

  // Brief 1.3: `passed` is the field every evaluator branch writes; a send-back after a pass
  // lands with a record that found nothing to say, which is still an evaluation in hand.
  const passed = phaseMismatch ? false : validationResults?.passed === true;
  const hasEvaluation = !phaseMismatch && (
    passed || Object.keys(criteria).length > 0 || rawIssues.length > 0 ||
    advisories.length > 0 || !!feedback
  );

  // The 4b fix batch (the integrator's ruling): a code check's findings are not a judge's.
  // They print on every pass under the check's own label (CODE_CHECKS). Phase 4 (brief 4.4):
  // the label heads the check's lines in place of ISSUES TO ADDRESS, each line the defect and
  // its fix, and a guidance text a check writes follows its lines under the same label.
  const codeCheck = codeCheckOf(validationResults);
  const issuesHeading = codeCheck ? codeCheck.label : ISSUES_HEADING;

  // The 4b fix batch (the integrator's ruling): a criterion failed only when it scored below
  // the bar, whatever an issue's words say of it.
  const failed = (score) => score !== null && score < STRUCTURAL_PASS_SCORE;

  // Brief K (R27): the must-fix lines are the evaluation's own. When it failed a criterion and
  // lists none (two stored evaluations of the old shape, in June, did), the failed criteria's
  // fixes are the must-fix lines, without a score or a criterion's name. An advisory criterion
  // fails nothing, so its fix is no must-fix line; a passing criterion's fix (a stored verdict
  // carries one) never prints. Since phase 3 (3.4) a judge writes a must-fix line under the
  // codes of each failed criterion it wrote none for (evaluator-nodes.js truthIssueLines), so
  // this reads only a record from before that.
  const failedFixes = Object.values(criteria)
    .filter((value) => value && typeof value === 'object' && value.type !== 'advisory' && failed(scoreOf(value))
      && value.fix && String(value.fix).trim())
    .map((value) => String(value.fix));
  const mustFix = rawIssues.length > 0 ? rawIssues : failedFixes;
  // Brief K (R27): on a director's round the note is the task, so the suggestions stay out.
  const suggestions = directorsRound ? [] : advisories;

  // A judge's finding reads the limit's name in place of its code (withLimitNames); a code
  // check's line prints as the check wrote it.
  const findingText = (text) => (codeCheck ? text : withLimitNames(text));
  const formatIssue = (i) => {
    if (typeof i === 'string') return `  - ${findingText(i)}`;
    if (i && i.message) return `  - ${findingText(i.message)}${i.severity ? ` (${i.severity})` : ''}`;
    return `  - ${JSON.stringify(i)}`;
  };

  const issuesList = mustFix.length > 0
    ? mustFix.map(formatIssue).join('\n')
    : '  (none reported)';

  // Brief 1.3: the suggestions, under their own heading. Omitted entirely when there
  // are none. The line under it says only where they came from (phase 3, 3.10), since
  // WHAT THIS REWORK DOES states what a rework does with a suggestion.
  const shouldConsiderBlock = suggestions.length > 0
    ? `

SHOULD CONSIDER:
${REWORK_SHOULD_CONSIDER_LINE}

${suggestions.map(formatIssue).join('\n')}`
    : '';

  const feedbackBlock = codeCheck && feedback ? `\n${feedback}` : '';

  // Brief K (R27): the evaluation is its findings alone. On a director's round it prints only
  // when it holds a must-fix line, after the note. On an automatic pass, whose scope names the
  // must-fix heading, the heading prints over "(none reported)" when it holds none, as a
  // check's always has; with no evaluation in hand the line says so. Brief 4.5: a director's
  // round at the story meeting reads no finding from before the round (its caller passes none).
  // Brief 4.6b: the map's rework reads the map checks' lines, or nothing when no check result
  // is in hand (after going back to the map, R9, the result is cleared).
  let evaluationBlock;
  if (directorsRound) {
    evaluationBlock = mustFix.length > 0 ? `${issuesHeading}:
${issuesList}${feedbackBlock}` : '';
  } else if (mapMode && !hasEvaluation) {
    evaluationBlock = '';
  } else if (hasEvaluation) {
    evaluationBlock = `${issuesHeading}:
${issuesList}${feedbackBlock}${shouldConsiderBlock}`;
  } else {
    evaluationBlock = '(no evaluator feedback for this phase)';
  }

  // Spec 2026-09-19 §4.3: the director's edits, after the director's note and before the
  // instructions. Present on EVERY pass of the round, not only the first.
  //
  // F1 (spec 2026-10-02 section 7): the edits stand at the stop by id, and the block
  // lists those the version this rework starts from carries, each with its place and
  // the director's text, and under a rewrite each sentence it removed (FA). Its rule
  // depends on the kind of rework. An automatic pass fixes the writer's text, a moved
  // block's included, so the director's text stays as written, each moved block stays
  // in its place, and every cut and removed sentence stays out (and code puts back what
  // it changes anyway; ai-nodes.js). A send-back may change an edit only
  // where the structural change the note asks for means it no longer fits, and returns
  // each one it changed, with why (CHANGED_EDITS_KEY, which the rework call's schema
  // carries; ai-nodes.js). EDIT_LINES_GUIDE says how to read the lines, in the words
  // the judges' section uses.
  //
  // Brief 4.7f: the article's rule is stated here alone; the article writer's task gives these
  // edits precedence ("the director's edits first, as HAND_EDITS gives them") and restates
  // neither the rule nor its exception. A cut takes its material with it, under the same
  // exception: the cut check finds only the cut's own sentences coming back
  // (lib/hand-edit-diff.js), so the rule asks the rework to retell the cut in no other words.
  //
  // Brief 4.5: the story meeting's changes have their own wording, by the round mark: an
  // automatic pass and a reweave keep every change of the director's (code holds both to
  // them, lib/hand-edit-diff.js settleEdits), and a send-back may change one only where its
  // note needs it, saying why.
  // Piece 3 (brief 3C, R2): the roles went; each thread the director flipped keeps its place in
  // that angle, and each thread they added stays where they put it.
  const WEAVE_EDITS_FINAL = 'the text they wrote stays exactly as written, each thread they brought into an angle stays in it and each they left out of one stays out, each thread they added stays in the weave where they put it, and each removed sentence stays out of it.';
  // Brief 4.6: the map's edits have their own wording, by the note's presence as the
  // outline's had: an automatic pass keeps every edit of the director's (code holds it to
  // them, lib/hand-edit-diff.js settleEdits), and a send-back may change one only where its
  // note needs it, saying why. The wording names beats, photos and the top photo, so it is
  // the map's when the version the rework starts from is a map (mapMode, above). Task 4.14b,
  // fix round 1: a section the director emptied is dropped, and stays so as a struck beat stays
  // struck (code holds it by its slot too, lib/hand-edit-diff.js settleEdits). Phase 4b, piece 4
  // (R3): the order of a section's beats is the order the article tells them, and the director's
  // order of a section stays, each beat it names in that section (fix A: the order stands only while
  // the section holds them all; code puts it back too, lib/hand-edit-diff.js restoreMapOrder).
  const MAP_EDITS_FINAL = 'the text they wrote stays exactly as written, each beat and photo they moved stays where they put it, the beats of each section they ordered stay in that section, in the order they set, each beat they added stays, each beat they struck stays in leftOut, each section they dropped stays in dropped, each removed sentence stays out, and the top photo they chose stays the top photo.';
  // Brief 4.7f: the article's edits, one list for both kinds of rework. The integrator, at
  // 4.7f's merge: the send-back's exception comes first, as the map's and the meeting's do,
  // and what a cut block said has a sentence of its own, bounded to that block.
  const BUNDLE_EDITS_FINAL = 'the text the director wrote stays exactly as written, each block they moved stays where they put it, each removed sentence stays out, and each block they cut stays out';
  const BUNDLE_CUT_CONTENT = 'What a block they cut said is not said again anywhere in the article.';
  let handEditsRule;
  if (mapMode) {
    handEditsRule = humanFeedback
      ? `Each edit of the director's is final unless the structural change their note asks for means it no longer fits: ${MAP_EDITS_FINAL} List each edit this rework changes, removes or brings back in ${CHANGED_EDITS_KEY}, with its id and one sentence on why.`
      : `This automatic pass fixes the writer's lines. Each edit of the director's is final: ${MAP_EDITS_FINAL}`;
  } else if (meetingMode) {
    if (meetingRound === 'send-back') {
      handEditsRule = `Each change of the director's is final unless the structural change their note asks for means it no longer fits: ${WEAVE_EDITS_FINAL} List each change this rework alters, removes or brings back in ${CHANGED_EDITS_KEY}, with its id and one sentence on why.`;
    } else if (meetingRound === 'reweave') {
      handEditsRule = `Each change of the director's is final: ${WEAVE_EDITS_FINAL}`;
    } else {
      handEditsRule = `This automatic pass fixes the writer's text. Each change of the director's is final: ${WEAVE_EDITS_FINAL}`;
    }
  } else {
    handEditsRule = humanFeedback
      ? `Each edit of the director's is final unless the structural change their note asks for means it no longer fits: ${BUNDLE_EDITS_FINAL}. ${BUNDLE_CUT_CONTENT} List each edit this rework changes, removes or brings back in ${CHANGED_EDITS_KEY}, with its id and one sentence on why.`
      : `This automatic pass fixes the writer's text, in a block the director moved too. Each edit of the director's is final: ${BUNDLE_EDITS_FINAL}. ${BUNDLE_CUT_CONTENT}`;
  }
  let handEditsIntro;
  if (meetingMode) handEditsIntro = `The director's changes to the weave at the story meeting. ${WEAVE_EDIT_LINES_GUIDE}`;
  else if (mapMode) handEditsIntro = `The director's edits on the map, by id. ${MAP_EDIT_LINES_GUIDE}`;
  else handEditsIntro = `The director's edits, by id: text the director wrote into the previous version, text they cut from it (marked cut), or a block they moved (marked moved). ${EDIT_LINES_GUIDE}`;
  const handEditsBlock = standingEdits.length > 0
    ? `<HAND_EDITS>
${handEditsIntro}
${handEditsRule}

${formatEditLines(standingEdits, previousOutput)}
</HAND_EDITS>

`
    : '';

  // Brief 2.3: which pass this is. A send back is the director's round, not an
  // automated pass: the send back resets the automated counter, so its banner used
  // to read "automated pass 0" above the director's own note. The discriminator is
  // the one the increment nodes use: the feedback slot, or at the story meeting the
  // round mark (brief 4.5).
  const roundWords = meetingRound === 'reweave' ? "the director's reweave" : "the director's send back";
  const passLabel = directorsRound
    ? (Number.isInteger(round) && round > 0 ? `round ${round}: ${roundWords}` : roundWords)
    : `automated pass ${revisionCount}`;

  // Brief 1.3: the instruction "if a criterion is scoring well (>=80%), do NOT
  // change anything related to it" used to sit at item 3. On session 091826 every
  // criterion scored above 0.8, so it told the writer to change nothing, and the
  // director's "rethink the closing" came back as a relabel.
  //
  // Phase 3 (3.3, TH7): the instructions carry no fixed "preserve" or "do not
  // regenerate" text. On a send back the director's note sets how much the rework keeps.
  // Every reworker carries this section, so the rethink rule and the must-fix /
  // suggestion rule are stated here and nowhere else in a rework (3.3 review, finding 2).
  // The parked detective's four numbered lines went with its branch (phase 4, brief
  // 4.7c; R1).
  //
  // Phase 3 (3.10): an automatic pass states R23 once. It fixes the must-fix items,
  // takes up a suggestion only where it touches a line it is already changing for one,
  // and leaves everything else word for word. The line it replaces let a rework take a
  // suggestion up wherever it made the output "truer to the record": at the gate the
  // automatic arc reworks kept 53% and 62% of their sentences, and one article rework
  // changed 20 of 27 paragraphs to fix one pronoun. Each part names only the lists
  // this context carries.
  //
  // The 4b fix batch (3.10 review minor 3; the plan's rule for model-facing text: each
  // rule once, with its reason): the scope carries its reason, which lets a rework decide
  // the edge case, such as a suggestion that half-touches a line it is fixing. The lines
  // no finding names passed what ran before the pass, and at the gate the new errors that
  // reached the director were in lines rewritten with no finding behind them. Every
  // automatic rework is evaluated again (graph.js), so the reason says where the errors
  // came from, not that the next evaluation never reads the line.
  //
  // Brief K (R27): CRITERIA SCORES no longer prints, so the clauses that named its fixes and
  // its suggestions went with it: a failed criterion's fix is a must-fix line when it prints at
  // all, and the suggestions are SHOULD CONSIDER's alone.
  const automaticScope = [
    `This rework fixes the must-fix items: the ${issuesHeading}.`,
    suggestions.length > 0 && 'Take up a SHOULD CONSIDER item only where it touches a line this rework is already changing for a must-fix item.',
    `Everything else in the previous ${outputName} stays word for word.`,
    'Those lines passed the check or evaluation that ran before this pass, and in past reworks the new errors that reached the director were in lines rewritten with no finding behind them.',
    // 3 final, item 4: the weave's automatic passes (the check rework and the fact-check fix) keep
    // every id, which the director's edits and pick find their elements by.
    meetingMode && "Every angle, thread, connection and question keeps its id, because the director's edits and pick find them by it.",
    // Fix C5: so does the map's check rework, whose every beat the director's edits find by its id:
    // a renumbered beat reads as removed, so code does not put the director's order back on it, and
    // the page reports the move as removed (fix C2).
    mapMode && "Every beat keeps its id, because the director's edits find each beat by it."
  ].filter(Boolean).join(' ');
  // Brief 4.5 (TH7, R23): the director's two rounds at the story meeting, each stated
  // once. A reweave fits the director's changes in and keeps every line no change needs;
  // a send-back takes the note as its task, with nothing found before the round to fix.
  // Piece 3 (brief 3C, R3; spec 2026-10-06 section 7): a reweave works on the angle the director
  // has open, named here in words, since the weave the rework reads carries no pick
  // (weaveForRework). Code puts back everything outside it (lib/weave.js holdOutsideOpenAngle), and
  // the scope says so with its reason, so the rework spends no effort there. <HAND_EDITS> lists
  // every standing edit, those on other angles from earlier looks included, so the scope names by
  // id the changes it fits in, those on the open angle and on its threads (3 final, item 1).
  // 3 final, item 3: a send-back's scope names the open angle too, as context for its note.
  const openAngle = MEETING_ROUNDS.includes(meetingRound) ? pickedAngleOf(previousOutput) : null;
  const openAngleWords = openAngle ? `${weaveIdOf(openAngle)} ("${typeof openAngle.headline === 'string' ? openAngle.headline.trim() : ''}")` : '';
  const openEditIds = openAngle && meetingRound === 'reweave' ? openAngleEditIds(standingEdits, previousOutput, openAngle) : [];
  const otherEditIds = openAngle && meetingRound === 'reweave' ? standingEdits.map((edit) => edit.id).filter((id) => !openEditIds.includes(id)) : [];
  const reweaveAsks = [
    openAngle
      ? openEditIds.length > 0 && `${listOfWords(openEditIds)} in <HAND_EDITS>`
      : standingEdits.length > 0 && 'each change in <HAND_EDITS>',
    humanFeedback && 'each change the note above asks for'
  ].filter(Boolean).join(', and ');
  // 3 final, item 2 (spec 2026-10-06 section 7): a thread the director added to the open angle gets
  // the pieces of the record that tell it, or none, which the meeting then reads as the record
  // holding nothing for it (console/checkpoint-view-logic.js meetingView).
  const openThreadIds = new Set(openAngle && Array.isArray(openAngle.threads)
    ? openAngle.threads.map((id) => (typeof id === 'string' ? id.trim() : ''))
    : []);
  const addedThreadNames = openAngle && meetingRound === 'reweave'
    ? Object.keys(weaveDirectorsShare(standingEdits).addedThreads)
      .filter((id) => openThreadIds.has(id))
      .map((id) => {
        const thread = (Array.isArray(previousOutput.threads) ? previousOutput.threads : []).find((each) => weaveIdOf(each) === id);
        return `"${(thread && typeof thread.name === 'string' && thread.name.trim()) || id}"`;
      })
    : [];
  const addedThreadsLine = addedThreadNames.length > 0
    ? ` The director added ${listOfWords(addedThreadNames)} to this angle: give ${addedThreadNames.length > 1 ? 'each' : 'it'} as its evidence the pieces of the record that tell it, when the record holds them, and no evidence when it holds none, because the meeting then tells the director the record cannot carry it.`
    : '';
  const otherEditsLine = otherEditIds.length > 0
    ? ` The director's other changes in <HAND_EDITS>, ${listOfWords(otherEditIds)}, are on other angles or on threads outside this one, and stand as they are.`
    : '';
  let reweaveScope;
  if (!reweaveAsks) {
    reweaveScope = 'The director asked for a reweave at the story meeting with no change to fit in. This rework returns the weave with every line word for word.';
  } else if (openAngle) {
    reweaveScope = `The director asked for a reweave at the story meeting of the angle they have open, ${openAngleWords}. This rework fits the director's changes on that angle and on its threads into it: ${reweaveAsks}.${otherEditsLine}${addedThreadsLine} It rewrites the lines of that angle a change needs, such as its story, its question or where it ends up, and the connections between the threads now in it, and keeps every other line word for word, because the director reads the reweave against their own version and checks each line it changed. When the note says what the article argues, that reaches every line of the angle the director did not write: its card line, its story, its threads' lines and its connections are rewritten wherever they make some other point. Every other angle, every thread outside the open angle and every connection that does not join two of its threads stay as written, because the director may still switch to another angle, and code puts back anything there that changes. A thread the open angle shares with another angle may be reworded, and the new words show in every angle that tells it.`;
  } else {
    reweaveScope = `The director asked for a reweave at the story meeting. This rework fits the director's changes into the weave: ${reweaveAsks}. It rewrites the lines a change needs and keeps every other line word for word, because the director reads the reweave against their own version and checks each line it changed.`;
  }
  // 3 final, item 3: a note written against the angle the director had open ("angle 2, but less about
  // Taylor") lands on that angle, so a send-back's scope names it, without limiting the rethink to it.
  const sentBackAngleLine = openAngle && meetingRound === 'send-back'
    ? ` The director had the angle ${openAngleWords} open when they sent the weave back, so a note about "this angle" or "the angle" is about that one; the rethink still reaches any angle, as far as the note asks.`
    : '';
  // Phase 17, fix wave 3 (the director's call after the final review): code holds the map's
  // headline (lib/map.js holdHeadline), and a map send-back with the director's note is the one
  // pass whose headline stands as its rework writes it (ai-nodes.js reviseOutline, by the same
  // feedback slot). The map writer's task, which the rework reads, says the map carries the
  // settled angle's headline word for word, so this scope says when the note may change it.
  const MAP_SEND_BACK_HEADLINE = "The map's headline stays word for word unless the director's note asks for a new one: then write the headline the note asks for, as the brief says a headline is written.";
  const mapHeadlineLine = mapMode && directorsRound ? ` ${MAP_SEND_BACK_HEADLINE}` : '';
  // Brief K: the clause on an issue to address prints only when a must-fix line does, which on a
  // director's round is the one evaluation block it prints.
  const noteScope = `The director's note above is the task, and it sets how much of the previous ${outputName} this rework keeps: change what the note asks, as far as it asks, so a note that asks for a rethink gets a rethink. What the note leaves alone stays as it was${mustFix.length > 0 ? ', unless an issue to address needs it changed' : ''}.${sentBackAngleLine}${mapHeadlineLine}`;
  let scope;
  if (meetingRound === 'reweave') scope = reweaveScope;
  else if (directorsRound) scope = noteScope;
  else scope = automaticScope;
  const instructionsSection = `═══════════════════════════════════════════════════════════════════════════════
WHAT THIS REWORK DOES:
═══════════════════════════════════════════════════════════════════════════════

${scope}`;

  // The note's own block (run 2c, R36; the wording doc's part 8): the director's note under its
  // own name, at every stop, and nothing after it. The two NOTE lines that followed it went: the
  // note is the task, as WHAT THIS REWORK DOES says. Where the director's words end is where the
  // context's next block begins (directorNoteEnd), which the removed-phrase scan reads
  // (lib/__tests__/fixtures/removed-phrases.js instructionText).
  const noteBlock = humanFeedback ? `${DIRECTOR_NOTE_LABEL}\n${humanFeedback}` : '';

  // Brief K (R27): the director's note comes first, then the findings, the director's edits and
  // the scope, each a block of its own with a blank line between. An automatic pass carries no
  // note, so it opens on its findings as before.
  const blocks = [noteBlock, evaluationBlock, handEditsBlock, instructionsSection]
    .map((block) => block.replace(/\n+$/, ''))
    .filter(Boolean);
  const contextSection = `
═══════════════════════════════════════════════════════════════════════════════
REVISION CONTEXT: ${outputName.toUpperCase()} (${passLabel})
═══════════════════════════════════════════════════════════════════════════════

${blocks.join('\n\n')}
`.trim();

  // ─────────────────────────────────────────────────────────────────────────────
  // Build previous output section (the full output to improve)
  // ─────────────────────────────────────────────────────────────────────────────

  let previousOutputText;
  // Brief 4.5: at the story meeting the rework reads the weave without the director's pick.
  const shownOutput = meetingMode ? weaveForRework(previousOutput) : previousOutput;

  if (shownOutput === null || shownOutput === undefined) {
    previousOutputText = '(No previous output available - this appears to be the first generation attempt)';
  } else if (Array.isArray(shownOutput)) {
    previousOutputText = JSON.stringify(shownOutput, null, 2);
  } else if (typeof shownOutput === 'object') {
    previousOutputText = JSON.stringify(shownOutput, null, 2);
  } else {
    previousOutputText = String(shownOutput);
  }

  // Phase 3 (3.3): the header says what the version is, not how little to change it
  // (TH7).
  const previousOutputSection = `
═══════════════════════════════════════════════════════════════════════════════
PREVIOUS ${outputName.toUpperCase()} OUTPUT (the version this rework starts from):
═══════════════════════════════════════════════════════════════════════════════

${previousOutputText}

═══════════════════════════════════════════════════════════════════════════════
END PREVIOUS OUTPUT
═══════════════════════════════════════════════════════════════════════════════
`.trim();

  return {
    contextSection,
    previousOutputSection
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// CANONICAL CHARACTER EXTRACTION (RC2)
// ═══════════════════════════════════════════════════════════════════════════════
//
// Extracts canonical character map from Notion token owner data at fetch time.
// Stored in state.canonicalCharacters for downstream PromptBuilder use.

/**
 * Extract canonical character map from Notion token owner data
 *
 * Builds a first-name -> full-name map directly from Notion owner strings.
 * No hardcoded character list required — Notion is the sole source of truth.
 *
 * Owner strings from Notion are already canonical full names (e.g., "Sarah Blackwood")
 * via resolveRelationNames. This function derives the firstName -> fullName mapping.
 *
 * @param {Array} tokens - Fetched tokens with `owners` arrays
 * @param {string} theme - Theme name (unused, kept for signature compatibility)
 * @param {Array} [paperEvidence] - Optional paper evidence with character references
 * @returns {Object} Map of firstName -> fullName (e.g., { "Sarah": "Sarah Blackwood" })
 */
function extractCanonicalCharacters(tokens, theme = 'journalist', paperEvidence = []) {
  const characters = {};

  for (const token of tokens) {
    for (const ownerRaw of (token.owners || [])) {
      if (!ownerRaw) continue;
      // Trim once so BOTH the key derivation and the stored canonical value
      // are whitespace-clean (Notion full names can carry trailing spaces, e.g. "Riley Torres ").
      const owner = String(ownerRaw).trim();
      if (!owner) continue;
      // Derive first name from Notion's canonical full name
      const firstName = owner.includes(' ') ? owner.split(' ')[0] : owner;
      const firstNameKey = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();
      // First occurrence wins (preserves Notion's canonical form)
      if (!characters[firstNameKey]) {
        characters[firstNameKey] = owner;
      }
    }
  }

  return characters;
}

/**
 * Resolve the session roster from wherever it currently lives (CODE-REVIEW H4).
 *
 * The roster arrives at the `await-roster` checkpoint, which the graph reaches at
 * 1.51 -- BEFORE parseRawInput stamps it onto sessionConfig at 0.1. Nodes that
 * read only `state.sessionConfig?.roster` therefore saw NOTHING during the whole
 * photo branch: the character-ID parser had no valid-name list to disambiguate
 * against and the caption writer had no names to use.
 *
 * The incremental channel wins when it has entries; sessionConfig is the
 * fallback for a from-files run, where there is no await-roster capture.
 *
 * @param {Object|null} state - workflow state
 * @returns {string[]} roster names (possibly empty)
 */
function resolveRoster(state) {
  return state?.roster?.length ? state.roster : (state?.sessionConfig?.roster || []);
}

/**
 * Normalize a director-typed rosterPronouns map to canonical first-name keys (F1 / X-1).
 *
 * generateRosterSection iterates state.canonicalCharacters (Notion-derived,
 * title-cased first-name keys) and resolves pronouns by that key. The director,
 * however, types pronouns keyed by whatever roster string they entered
 * ("victoria", "Victoria Kingsley", "Vic"). Without re-keying, any case- or
 * form-divergence silently falls through to they/them. This re-keys each typed
 * entry to its canonical first name when a match exists, preserving the value;
 * unmatched entries are kept under their original key so nothing is dropped.
 *
 * Match order per typed entry:
 *   1. exact canonical key (case-insensitive)
 *   2. typed string equals a canonical FULL name (case-insensitive) -> that key
 *   3. no match -> keep original key
 *
 * @param {Object|null} rosterPronouns - director-typed map: typedName -> pronouns
 * @param {Object|null} canonicalCharacters - Notion map: canonicalFirstName -> fullName
 * @returns {Object} pronouns re-keyed by canonical first name where resolvable
 */
function normalizeRosterPronounsToCanonical(rosterPronouns, canonicalCharacters) {
  const pronouns = rosterPronouns || {};
  const canonical = canonicalCharacters || {};
  const canonicalKeys = Object.keys(canonical);
  const out = {};

  for (const [typedName, value] of Object.entries(pronouns)) {
    const typedLower = String(typedName).toLowerCase().trim();

    // 1. Case-insensitive canonical key match.
    let resolvedKey = canonicalKeys.find(k => k.toLowerCase() === typedLower);

    // 2. Typed string equals a canonical full name -> map to its first-name key.
    if (!resolvedKey) {
      resolvedKey = canonicalKeys.find(
        k => String(canonical[k]).toLowerCase().trim() === typedLower
      );
    }

    // 3. Fall back to the original typed key (preserve, don't drop).
    out[resolvedKey || typedName] = value;
  }

  return out;
}

/**
 * F1 invariant guard: roster names with NO match in canonicalCharacters.
 * A roster PC absent from canonicalCharacters loses their pronoun + canonical
 * surname in generateRosterSection (silent they/them). Matching mirrors
 * normalizeRosterPronounsToCanonical: canonical first-name key (case-insensitive)
 * OR canonical full-name value (case-insensitive, trimmed).
 * @param {Array|null} roster - roster entries (strings or {name})
 * @param {Object|null} canonicalCharacters - firstName -> fullName map
 * @returns {string[]} uncovered roster names (empty = invariant holds)
 */
function findUncoveredRosterNames(roster, canonicalCharacters) {
  const canonical = canonicalCharacters || {};
  const keys = Object.keys(canonical);
  const keyLower = new Set(keys.map(k => k.toLowerCase().trim()));
  const fullLower = new Set(keys.map(k => String(canonical[k]).toLowerCase().trim()));
  const uncovered = [];
  for (const entry of (roster || [])) {
    const name = (entry && entry.name) || entry;
    if (!name) continue;
    const lower = String(name).toLowerCase().trim();
    if (!keyLower.has(lower) && !fullLower.has(lower)) uncovered.push(name);
  }
  return uncovered;
}

module.exports = {
  safeParseJson,
  getSdkClient,
  createTimestampedResult,
  validateRequiredFields,
  formatIssuesForMessage,
  ensureArray,
  extractFullContent,
  synthesizePlayerFocus,

  // Evidence curation helpers (Commit 8.11+)
  routeTokensByDisposition,
  buildExposedTokenSummaries,
  buildCurationReport,
  deriveNarrativeThreads,

  // Arc validation helpers (Commit 8.12+)
  buildValidEvidenceIds,

  // Arc resolution helpers (Commit 8.25)

  // Non-roster PCs (Commit 8.xx) - Three-category character model
  getNonRosterPCs,
  resolveRoster,

  // Canonical character extraction (RC2)
  extractCanonicalCharacters,

  // F1 invariant guard: roster names with no canonicalCharacters match
  findUncoveredRosterNames,

  // Revision context helper (DRY)
  buildRevisionContext,
  withoutDirectorsFindings,
  leadingRuleIds,
  withLimitNames,
  // Run 2c (R36): the note's label in a rework, and where the director's words end
  DIRECTOR_NOTE_LABEL,
  directorNoteEnd,

  // The bar a criterion must reach: the judges' and the revision context's one constant
  // (phase 3, 3.10; evaluator-nodes.js imports it)
  STRUCTURAL_PASS_SCORE,

  // Re-export batching utilities from preprocessor for convenience
  createBatches,
  processWithConcurrency,
  pairRepliesWithBatch,  // the one rule for pairing a batch's replies with its inputs

  // F1 (X-1): canonical-key normalization for director-typed pronouns
  normalizeRosterPronounsToCanonical
};
