/**
 * The arc stage's nodes (phase 4, brief 4.4; spec
 * docs/superpowers/specs/2026-10-02-story-meeting-and-map.md sections 4.1, 4.2, 4.5 and 10).
 *
 * The arc writer pitches two or three angles over one shared set of threads, in one call
 * (analyzeArcsPlayerFocusGuided; phase 4b, piece 3, brief 3B); code checks the weave
 * (validateArcStructure, lib/weave.js checkWeave); the fact check scores the truth criteria on
 * every angle and marks the weave it judged (evaluator-nodes.js); and the arc rework
 * (reviseArcs) fixes what a check or the fact check found. The director picks an angle and
 * settles it at the story meeting, and every later writer works from the settled angle.
 *
 * The story meeting (brief 4.5): the director's round, a reweave or a send-back, marked
 * explicitly (`_meetingRound`), is the rework's too. A reweave fits the director's changes
 * into the angle they have open and keeps every line they did not touch, and code puts back
 * everything outside that angle (piece 3, brief 3C, R3); a send-back rethinks the weave as the
 * note asks. Code holds every pass but a send-back to the director's edits, keeps every answer
 * with its question, and keeps the writer's last weave as the meeting's baseline. The
 * checks read only the writer's text (R11): the director's share of the weave is never a
 * check's failure, and a check that finds a fault in it files a concern for the meeting. The
 * director's pick (`picked`, R1) is code's, as an answer is: stripped from a writer's or a
 * rework's output and carried over after every rework while its angle survives.
 *
 * History: the arcs came from parallel specialists (8.12), then one player-focus-guided
 * call (8.15), then a split into the arc call and an interweaving call (8.28). On
 * 0926262 the five arcs ran to 1,300 to 2,100 words each, the interweaving call wrote
 * links the arc cards hid, the director's read of the session was filed as a caveat, and
 * the arc judge ran three times. Phase 4 replaces them with the weave: the long
 * write-ups, the interweaving call and the every-player rule at this stage went. Since phase
 * 4b, piece 3, the lens work reaches the meeting as the angles, each a different way the
 * threads make a story, and as evidence marked supporting its thread or cutting against it; the
 * roles, the main thread and the stronger main thread went. The detective's arc branches went
 * with them (ruling R1): its theme starts no session until it has its own stages.
 *
 * The graph's node names stay (analyzeArcs, validateArcs, evaluateArcs, reviseArcs), so
 * a thread's stop types and checkpoints keep their names (R3).
 */

const { PHASES, stopRoundOf } = require('../state');
const { CHECKPOINT_TYPES } = require('../checkpoint-helpers');
const { isSdkTimeoutError } = require('../../llm');
// The pure module, not lib/llm's index: several node tests mock lib/llm with a factory.
const { isRefusalError } = require('../../llm/refusal');
const { isTransientError } = require('../../llm/retry');
// Which model writes the weave and reworks it (Fable, or Opus by the director's switch).
const { weaveModel, isFableLimit, roundStoppedBy, FABLE_LIMIT_ADVICE } = require('../../weave-model');
const {
  getSdkClient,
  getNonRosterPCs,
  buildRevisionContext
} = require('./node-helpers');
// Brief 4.13: the weave writer's and its reworks' identity lines are the theme's.
const { getThemeNPCs, getThemeNPCEntries, identityLineOf } = require('../../theme-config');
const { traceNode } = require('../../observability');
const { WEAVE_SYSTEM_PROMPT, WEAVE_SCHEMA } = require('../../sdk-client/subagents');
const { renderDirectorEnrichmentBlock, directorTensionSentences } = require('../../prompt-renderers/director-notes-renderer');
const { renderRecordView, recordIdOf } = require('../../prompt-renderers/record-view');
const { withSessionClock, timeOfDayLine } = require('../../prompt-renderers/session-clock');
const { DERIVED_LABELS } = require('../../prompt-renderers/derived-labels');
const { renderArcAccusation, renderWhiteboardConnections, DIRECTOR_NOTES_LABEL } = require('../../prompt-renderers/director-words-renderer');
const { guestReporterLine } = require('../../prompt-renderers/session-authors');
const { directorAccusationText } = require('../../accusation-verdict');
// rosterWithPronounsSection: the roster with pronouns, the one
// builder the arc writer and the outline writer print it with. systemPromptOpening: the
// opening every writer's and judge's system prompt shares (brief 4.13b).
const { systemPromptOpening, buildDirectorGuidanceSection, filterGateNotes, rosterWithPronounsSection } = require('../../prompt-builder');
const { loadRuleSet } = require('../../rule-set');
const { WEAVE_QUESTIONS_PROPERTY, WEAVE_QUESTION_THREAD_KEY, weaveQuestionsOf, carriedWeaveQuestions, withoutAnswers } = require('../../writer-questions');
const {
  CONNECTION_KINDS, QUESTION_WORD_BOUND, PICKED_KEY, WEAVE_CHECKS_SOURCE, FACT_CHECK_MARK_KEY, MEETING_ROUNDS,
  isWeave, weaveForPrompt, weaveKey, factCheckMarkOf, isMeetingApproved, meetingRoundOf,
  weaveFindings, withPickFrom, withHeldQuestionThreads, holdOutsideOpenAngle, writersShareOf, weaveWritersTextBlank, meetingLengthOf, weaveIdOf
} = require('../../weave');
// Phase 4b (brief 1B; R10): the evidence under each line, the sources a piece may name, and what
// the checks the weave and the map share read.
const { SOURCES_GLOSS, EVIDENCE_PIECE_SCHEMA, evidenceContextOf, isCharacterSheet } = require('../../evidence');
// Phase 4b (brief 1B; R5): the meeting's page as it first opens, counted as the stops log counts it.
const { meetingCheckpointData } = require('../../meeting');
const { wordsShown } = require('../../stop-pages');
const {
  carriedEdits, settleEdits, reportWithHeld, threadPlacesOf, weaveDirectorsShare, directorEditConcern, SEND_BACK_PASS, REWEAVE_PASS, CHANGED_EDITS_KEY
} = require('../../hand-edit-diff');
// Brief 4.5: a send-back that carries the director's edits asks for the list of those it
// changed, as the outline's and the article's send-backs do (F1): one schema rule, one strip.
// Run 2b (R25): the writers' builder, whose FINANCIAL_SUMMARY the weave writer prints as the map
// and article writers and the judges do (getPromptBuilder(null, state)._buildFinancialSummary).
const { reworkSchemaWithChangedEdits, takeChangedEdits, getPromptBuilder } = require('./ai-nodes');

/**
 * The director's standing notes for the arc writer and the arc rework (phase 2, brief
 * 2.2).
 *
 * The same section the outline and article prompts carry, built by the same two
 * functions (prompt-builder.js), with the gate `arc-selection`: on the director's round
 * (brief 4.5, by its mark) the round's note is already in the rework, under THE DIRECTOR'S
 * NOTE, and is filtered out; every other note stands.
 *
 * @param {Object} state
 * @returns {string} '\n\n<DIRECTOR_GUIDANCE>...' or '' when there are no notes
 */
function buildArcStandingNotes(state) {
  const actingOn = meetingRoundOf(state) ? (state._arcFeedback || null) : null;
  const notes = filterGateNotes(state.directorGateNotes || [], actingOn, 'arc-selection');
  const section = buildDirectorGuidanceSection(notes);
  return section ? `\n\n${section}` : '';
}

/**
 * The arc writer's system prompt: its opening (lib/prompt-builder.js systemPromptOpening;
 * brief 4.13b): the theme's identity line, the session's <this-session> block, then <world>
 * and <limits> from the theme's rules folder, then the prompt's own text. The call's <brief>
 * and <job-weave> go in its user prompt, <brief> first.
 *
 * @param {Object} [sessionConfig] - state.sessionConfig, carrying reportingMode
 * @param {string} [theme='journalist'] - state.theme: its identity line, <this-session> block and rules
 * @returns {string}
 */
function weaveSystemPrompt(sessionConfig, theme = 'journalist') {
  return `${systemPromptOpening(theme, 'arc', sessionConfig)}\n\n${WEAVE_SYSTEM_PROMPT}`;
}

/**
 * The room's conclusions and the director's words, from state.
 *
 * @param {Object} state - Current workflow state
 * @returns {Object} accusation, whiteboard, the director's prose and its indexes, and the
 *   roster. Run 2b (R25): the investigation focus went; it printed the charge a third time.
 */
function extractPlayerFocusContext(state) {
  const playerFocus = state.playerFocus || {};
  const directorNotes = state.directorNotes || {};
  const sessionConfig = state.sessionConfig || {};

  return {
    accusation: playerFocus.accusation || {},
    whiteboard: playerFocus.whiteboardContext || {},
    // Enriched director-notes shape (2026-04): rawProse primary, quotes + tx refs + post-investigation news as structured extras
    directorProse: directorNotes.rawProse || '',
    directorQuotes: directorNotes.quotes || [],
    directorTransactionLinks: directorNotes.transactionReferences || [],
    directorPostInvestigation: directorNotes.postInvestigationDevelopments || [],
    roster: sessionConfig.roster || []
  };
}

/**
 * The director's words the weave's "from your notes" may quote: the notes, then the
 * input-review corrections.
 *
 * @param {Object} state
 * @returns {string[]}
 */
function directorWordsOf(state) {
  return [
    state.directorNotes && state.directorNotes.rawProse,
    ...(Array.isArray(state.inputReviewCorrections) ? state.inputReviewCorrections : [])
  ].filter(text => typeof text === 'string' && text.trim());
}

// ═══════════════════════════════════════════════════════════════════════════
// THE ARC WRITER'S PROMPT
// ═══════════════════════════════════════════════════════════════════════════

/**
 * The label over the director's notes, which the weave writer and its rework print as the notes'
 * heading: the one label every prompt that prints the notes puts over them (phase 18, run 2h,
 * R47; director-words-renderer.js DIRECTOR_NOTES_LABEL). Exported here under its old name, which
 * the judges (evaluator-nodes.js) import.
 */
const ARC_NOTES_LABEL = DIRECTOR_NOTES_LABEL;

/**
 * The OUTPUT FORMAT line for the weave's questions: the list stays empty unless the record
 * leaves something only the director can settle, then one entry's shape, its kinds, its
 * `about` and its `thread` in the schema's own wording (WEAVE_QUESTIONS_PROPERTY), so the format
 * and the schema say one thing.
 *
 * @returns {string}
 */
function weaveQuestionsFormatLine() {
  const { kind, about, [WEAVE_QUESTION_THREAD_KEY]: thread } = WEAVE_QUESTIONS_PROPERTY.items.properties;
  return `"questions" stays [] unless the record leaves something only the director can settle. Each entry:
{ "id": "q1", "kind": ${kind.enum.map(value => JSON.stringify(value)).join(' | ')}, "about": ${JSON.stringify(about.description)}, "question": "The question for the director", "changes": "What its answer changes in print", "${WEAVE_QUESTION_THREAD_KEY}": ${JSON.stringify(thread.description)} }`;
}

/**
 * One piece of evidence as the OUTPUT FORMAT shows it (phase 4b, brief 1B; R1): its sources and
 * what it shows in the schema's own wording (lib/evidence.js EVIDENCE_PIECE_SCHEMA), so the
 * format and the schema say one thing, and its stances. A weave's piece flags no card: only a
 * beat on the map does.
 *
 * @returns {string}
 */
function evidencePieceFormat() {
  const { sources, shows, stance } = EVIDENCE_PIECE_SCHEMA.properties;
  return `{ "sources": [${JSON.stringify(sources.description)}], "shows": ${JSON.stringify(shows.description)}, "stance": ${stance.enum.map(value => JSON.stringify(value)).join(' | ')} }`;
}

/**
 * The arc writer's OUTPUT FORMAT: the weave's shape with a placeholder in each field, its kinds
 * listed from the schema's constants (lib/weave.js), its angles first, each thread and each
 * connection with its evidence underneath (phase 4b, briefs 1B and 3B).
 *
 * Phase 18, run 2b (brief I): a send-back that carries the director's edits is told to list the
 * edits it changed, and its call's schema asks for that list (reworkSchemaWithChangedEdits). Its
 * format then shows the list after the questions, one entry in the words that schema gives its
 * id and its reason, so the format the rework is pointed at and the call agree.
 *
 * @param {Object} [options]
 * @param {Object|null} [options.changedEdits] - the changed-edits property of the call's schema,
 *   or null (the writer, a reweave and an automatic pass) for the format without it
 * @returns {string}
 */
function weaveOutputFormat({ changedEdits = null } = {}) {
  const alternatives = (values) => values.map(value => JSON.stringify(value)).join(' | ');
  return `## OUTPUT FORMAT

Return one JSON object in this shape:
{
  "angles": [
    {
      "id": "a1",
      "headline": "The headline the article would print for this angle",
      "gist": "One sentence that says what the article argues, for its card",
      "story": "The story that takes a reader from the question to the answer, in two or three plain sentences, in the third person",
      "question": "The question the article asks near its top and answers at its end, one whose answer has to be worked out",
      "lands": "Why it lands: what the players find of themselves in it, and what it says about the real world when this session gives it something to say",
      "ends": "Where it ends up: Nova's answer to the question, which is what the article argues, in a sentence or two",
      "threads": ["t1", "t2"]
    }
  ],
  "fromYourNotes": "The director's own read of the session, the whole of it, copied exactly",
  "threads": [
    {
      "id": "t1",
      "name": "What happened, with its people, in a few plain words",
      "line": "The thread in one plain line, in the third person",
      "verdict": true,
      "evidence": [
        ${evidencePieceFormat()}
      ]
    }
  ],
  "connections": [
    {
      "id": "c1",
      "joins": ["t1", "t2"],
      "line": "Where the two threads connect, in one plain line",
      "kind": ${alternatives(CONNECTION_KINDS)},
      "evidence": [
        ${evidencePieceFormat()}
      ]
    }
  ],
  "questions": []${changedEdits ? `,\n${changedEditsFormat(changedEdits)}` : ''}
}

${weaveQuestionsFormatLine()}`;
}

/**
 * The changed-edits list as the OUTPUT FORMAT shows it: its key, then one entry with its id and
 * its reason in the call schema's own descriptions (phase 18, run 2b, brief I).
 *
 * @param {Object} property - the changed-edits property of the rework call's schema
 * @returns {string}
 */
function changedEditsFormat(property) {
  const { id, reason } = property.items.properties;
  return `  "${CHANGED_EDITS_KEY}": [
    { "id": ${JSON.stringify(id.description)}, "reason": ${JSON.stringify(reason.description)} }
  ]`;
}

/**
 * The arc writer's task (phase 4, briefs 4.4 and 4.5; phase 4b, briefs 1B and 3B; spec 2026-10-06
 * sections 4, 5 and 9): which field holds what, and the page's bound. The weave writer's own part
 * (<job-weave>) says what an angle, a thread and a connection are, and how each line is said;
 * the task points at it and states only what it does not say: that the director opens one angle
 * at a time, that the writer's own lines with any angle open come to about 375 words and which
 * lines those are, that the evidence is not counted, that a check counts the words, and what to
 * leave out first when a page runs long (phase 18, run 2c: the wording doc, part 4). The bound
 * itself is not printed: the checks hold the writer's own words to the allowance lib/word-count.js
 * pageLengthOf's rule gives, MEETING_WORD_BOUND less the words code prints, never less than
 * MEETING_WORD_FLOOR, 400, so 375 holds with the angle whose page runs longest open (R5; each
 * figure 50 lower until the endings pass of 2026-12-03, lib/weave.js MEETING_WORD_BOUND);
 * where each lands in the weave's fields, the words
 * "from your notes" holds, the verdict flag, where a piece names its sources, and the bound on a
 * question (R4: QUESTION_WORD_BOUND).
 */
const WEAVE_TASK = `Pitch two or three angles for the director to read in a few minutes at the story meeting and pick from. The director opens one angle at a time. With any one angle open, your lines on the page come to about 375 words: that angle's pitch, its threads and its connections, the questions, and the headline and one-line summary of each other angle. The evidence under a line is not counted. A check counts the words and says when a page runs over. Write each line in full, plain words. When the page is too long, leave out a thread or a connection before you clip a sentence. <job-weave> below says what an angle, a thread and a connection are, and how each line is said. The fields hold them:

- **angles**: each angle's **headline**, the article's own printed line; its **gist**, one sentence that says what it argues, for its card; its **story**; its **question**; where it **ends** up, which is the argument; why it **lands** with the players; and its **threads**, the ids of the threads it tells, in the order it tells them.
- **fromYourNotes**: when angle 1 is the director's read, that read, the whole of it: one unbroken passage, copied exactly from the notes or the corrections. When every angle is your own, the field stays out.
- **threads**: the one set of threads the angles draw on, each a **name** and one **line**. The thread that carries the verdict has "verdict": true.
- **evidence**: under each thread, the pieces of the record that tell it, and under each connection, the pieces that show what the two threads share; each piece with its **sources** from the Sources list, what it **shows**, and its **stance**. Each thread has at least one piece that supports it, so the map writer can tell it from the record.
- **connections**: each one **line**, with the ids of the two threads it **joins** and its **kind**.
- **questions**: the questions <job-weave> allows, each with what its answer changes in print as "changes", and the id of the thread it sits beside as "thread". Each comes to ${QUESTION_WORD_BOUND} words or fewer across its about, question and changes, so the director reads it in a glance.`;

/**
 * The three-category character block: who was played in this session (the roster), the game's
 * own characters, and the game's characters not played in this session.
 *
 * Phase 4 (brief 4.4): the every-player line is gone from the first list's line. Every
 * player appears by the time the article is written, and the map places each (spec
 * 4.5); the weave holds the threads the story needs.
 *
 * Phase 18, run 2h (the wording doc's part 10, "The weave writer's list of who was played"): the
 * three labels in the words the list of names uses, and the line under the last says a thread
 * names one only through what the record or the director's words show of them.
 *
 * @param {string[]} roster - session roster (first names)
 * @param {string} theme - the session's theme, for its NPCs
 * @param {string[]} allCharacters - every known game character (Notion-derived)
 * @returns {string}
 */
function buildCharacterCategoriesBlock(roster = [], theme = 'journalist', allCharacters = []) {
  const themeNPCs = getThemeNPCs(theme);
  const nonRosterPCs = getNonRosterPCs(roster, allCharacters, themeNPCs);
  // Run 2b (R25): the game's own characters without an alias, as the roster section lists them
  // (prompt-builder.js generateRosterSection), so Blake and the Valet read as the one person the
  // limits say they are.
  const ownCharacters = getThemeNPCEntries(theme)
    .filter((entry) => !(entry && typeof entry === 'object' && entry.aliasOf))
    .map((entry) => (typeof entry === 'string' ? entry : entry && entry.name))
    .filter(Boolean);

  return `### Character Categories

**Played in this session** (they were at the investigation; the part about this session says how Nova knows what they did):
${JSON.stringify(roster)}

**The game's own characters** (never players):
${ownCharacters.join(', ')}

**Not played in this session**:
${nonRosterPCs.length > 0 ? `${nonRosterPCs.join(', ')}\n- A thread names one only through what the record or the director's words show of them.` : '(none this session)'}
`;
}

/**
 * The arc writer's user prompt up to its <DIRECTOR_GUIDANCE>: the output format; what
 * the room concluded (the accusation and the director's account of it, the whiteboard
 * reading when the board holds something, the director's notes and corrections and their
 * sentences about Blake and the Valet, the roster with the time-of-day line and, when the session
 * has one, the guest reporter's line, the character categories, the roster with pronouns and the
 * character context); the record with its investigation's timeline, the money totals the map and
 * article writers read (FINANCIAL_SUMMARY, when an account has a total), and the
 * sources a piece of evidence may name; the weave's task; and the rule set's <brief> then
 * <job-weave>, last, from the theme's rules folder. The arc rework opens with
 * the same sections (phase 2, 2.3), so whatever the writer reads reaches its rework.
 *
 * Phase 18, run 2b (R25, R26): the investigation focus went, since it printed the charge a third
 * time under a heading that read as an instruction; the totals the limits say the record gives
 * print after the record, through the builder the map writer's prompt uses, so the block is the
 * map writer's byte for byte; and an empty whiteboard is left out by the renderer's own option.
 *
 * @param {Object} state - Current workflow state
 * @param {Object} [options]
 * @param {Object|null} [options.changedEdits] - the changed-edits property of a send-back's call
 *   schema, which its OUTPUT FORMAT then shows (weaveOutputFormat); the writer passes none
 * @returns {string}
 */
function buildWeaveSections(state, { changedEdits = null } = {}) {
  const context = extractPlayerFocusContext(state);
  const evidenceSummary = extractEvidenceSummary(state.evidenceBundle || {});
  const allCharacters = Object.keys(state.canonicalCharacters || {});
  const { craft } = loadRuleSet('arc', { theme: state.theme || 'journalist' });
  const blakeSentences = directorTensionSentences(state.narrativeTensions, context.directorProse);
  // Phases 14 and 15 (R5): who shares the byline, after the session roster, only when the
  // session has a guest reporter (phase 17: each reporter apart).
  const guestLine = guestReporterLine(state.sessionConfig, state.theme || 'journalist');
  // Brief E (R7): when the investigation ran, after the session roster; with no sale and no
  // exposure, none. The weave writer reads no SESSION_FACTS, so it reads the line here.
  const whenLine = timeOfDayLine(state.sessionConfig, state.evidenceBundle);
  // Run 2b (R25): '' when no account has a total, else the block with its leading newline, as
  // the map writer's prompt prints it after the record.
  const money = getPromptBuilder(null, state)._buildFinancialSummary(state.shellAccounts || []);
  // Run 2b (R26): '' when the board holds nothing, as the map and article writers read it.
  const whiteboard = renderWhiteboardConnections(context.whiteboard, { omitWhenEmpty: true });

  const characterContext = state.characterData?.characters && Object.keys(state.characterData.characters).length > 0 ? `
### Character Context (${DERIVED_LABELS.characterContext})
${Object.entries(state.characterData.characters).map(([name, data]) => {
  const parts = [];
  if (data.groups?.length) parts.push(`Member of: ${data.groups.join(', ')}`);
  if (data.role) parts.push(`Role: ${data.role}`);
  if (data.relationships) {
    const rels = Object.entries(data.relationships).slice(0, 4).map(([k, v]) => `${k} (${v})`).join(', ');
    if (rels) parts.push(`Relationships: ${rels}`);
  }
  return parts.length > 0 ? `- ${name}: ${parts.join(' | ')}` : null;
}).filter(Boolean).join('\n')}

IMPORTANT: Take group memberships from the paper documents in <RECORD>, not from memory content. Where this list differs from those documents, the documents decide.
` : '';

  // The director's sentences about Blake and the Valet, the one tension the code
  // gathers since 3.6 (directorTensionSentences drops the retired types).
  const blakeSection = blakeSentences.length > 0 ? `
### Blake and the Valet in the director's notes
${DERIVED_LABELS.narrativeTensions}

${blakeSentences.map(sentence => `- ${sentence}`).join('\n')}
` : '';

  return `# The Weave

${weaveOutputFormat({ changedEdits })}

---

## SECTION 1: WHAT THE PLAYERS CONCLUDED

### The Accusation
${renderArcAccusation(context.accusation, directorAccusationText(state), "Players' Reasoning")}

${whiteboard ? `${whiteboard}\n\n` : ''}### ${ARC_NOTES_LABEL}

${renderDirectorEnrichmentBlock({
  rawProse: context.directorProse,
  quotes: context.directorQuotes,
  transactionReferences: context.directorTransactionLinks,
  postInvestigationDevelopments: context.directorPostInvestigation,
  corrections: state.inputReviewCorrections || [],
  sessionConfig: withSessionClock(state.sessionConfig, state.evidenceBundle)
})}
${blakeSection}
### Session Roster (the players at the investigation)
${JSON.stringify(context.roster)}
${whenLine ? `${whenLine}\n` : ''}${guestLine ? `${guestLine}\n` : ''}
${buildCharacterCategoriesBlock(context.roster, state.theme || 'journalist', allCharacters).trimEnd()}

${rosterWithPronounsSection(state.sessionConfig, state.canonicalCharacters)}
${characterContext}
---

## SECTION 2: THE RECORD

The ${evidenceSummary.exposedTokens.length} memories that were made public and ${evidenceSummary.exposedPaper.length} paper documents in full, then the investigation's timeline: every sale, memory turned in, bonus and transfer, in time order.
${renderRecordView(state.evidenceBundle, { sessionConfig: state.sessionConfig })}${money ? `\n${money}` : ''}

### Sources
A piece of evidence names each of its sources by one of these document ids, or as ${SOURCES_GLOSS}.
${JSON.stringify(evidenceSummary.allEvidenceIds)}

---

## SECTION 3: THE WEAVE

${WEAVE_TASK}

---

## SECTION 4: THE BRIEF AND YOUR PART

${craft}
`;
}

/**
 * The arc writer's user prompt: its sections, then the director's standing notes, last.
 *
 * @param {Object} state - Current workflow state
 * @returns {string}
 */
function buildWeavePrompt(state) {
  return `${buildWeaveSections(state)}${buildArcStandingNotes(state)}`;
}

// ═══════════════════════════════════════════════════════════════════════════
// THE ARC WRITER
// ═══════════════════════════════════════════════════════════════════════════

/** How many pieces of evidence a weave carries under its threads and connections, for the log. */
function evidenceCountOf(weave) {
  return [...(weave.threads || []), ...(weave.connections || [])]
    .reduce((n, element) => n + (element && Array.isArray(element.evidence) ? element.evidence.length : 0), 0);
}

/**
 * The weave a writer or a rework returned, as the state stores it: its fields as the
 * model wrote them, with only the well-formed questions kept, and without the director's
 * keys (R12; brief 4.5b; piece 3, R1). The pick (`picked`) and an `answer` on a question are
 * written only by the director at the meeting: WEAVE_SCHEMA leaves extra keys open, and a
 * model-written answer would show at the meeting as answered and print in the settled weave as
 * the director's words, and a model-written pick would send an angle on that the director never
 * chose.
 *
 * @param {Object} result - the model's output
 * @param {string} who - the call, for the error
 * @returns {Object}
 * @throws {Error} when the output holds no threads
 */
function weaveFromOutput(result, who) {
  if (!isWeave(result) || result.threads.length === 0) {
    throw new Error(`The ${who} returned no threads: its output is not a weave.`);
  }
  const { [PICKED_KEY]: _pick, ...weave } = weaveForPrompt(result);
  return {
    ...weave,
    questions: withoutAnswers(weaveQuestionsOf(result.questions))
  };
}

/**
 * The arc writer's one call: the weave, with the weave's schema.
 *
 * @param {Object} state - Current workflow state
 * @param {Object} config - Graph config with the SDK client
 * @returns {Promise<Object>} the weave
 * @throws {Error} when the call fails or returns no threads
 */
async function generateWeave(state, config) {
  const startTime = Date.now();
  const sdkClient = getSdkClient(config, 'generateWeave');
  const prompt = buildWeavePrompt(state);
  console.log(`[generateWeave] Prompt built: ${prompt.length} characters`);

  const result = await sdkClient({
    prompt,
    systemPrompt: weaveSystemPrompt(state.sessionConfig, state.theme),
    model: weaveModel(),
    jsonSchema: WEAVE_SCHEMA,
    disableTools: true,  // H21: pure structured output
    label: 'The weave'
  });

  const weave = weaveFromOutput(result, 'weave writer');
  console.log(`[generateWeave] Complete: ${weave.threads.length} threads, ${evidenceCountOf(weave)} pieces of evidence, in ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
  return weave;
}

/**
 * The arc writer's node: one weave in one call (phase 4, brief 4.4).
 *
 * Skips when the thread already holds a weave (a replay). Fails loud (N7): a failed call
 * throws, so the node's retry policy retries a transient failure and a persistent one
 * surfaces against the clean pre-node snapshot for the director's resume. The old arc
 * channels (narrativeArcs, _arcAnalysisCache) are no longer written; they went with their
 * last readers (brief 4.6).
 *
 * @param {Object} state - Current state: the evidence bundle, the room's conclusions,
 *   the director's notes, the roster
 * @param {Object} config - Graph config with the SDK client
 * @returns {Promise<Object>} `{weave, _weaveBaseline, _arcReworkTimeout: null, currentPhase}`:
 *   the weave twice, since the writer's weave is the baseline the story meeting's diffs
 *   start from (brief 4.5)
 */
async function analyzeArcsPlayerFocusGuided(state, config) {
  if (isWeave(state.weave)) {
    console.log('[analyzeArcs] Skipping: the thread already holds a weave');
    return { currentPhase: PHASES.ARC_SYNTHESIS };
  }
  if (!state.evidenceBundle) {
    throw new Error('Arc analysis failed: the state holds no curated evidence bundle for the weave to read. Roll back to the evidence stop to curate it again.');
  }

  const directorNotes = state.directorNotes || {};
  const whiteboard = state.playerFocus?.whiteboardContext || {};
  console.log(`[analyzeArcs] Writing the weave: ${(directorNotes.rawProse || '').length} chars of notes, whiteboard.regions ${JSON.stringify((whiteboard.regions || []).map(r => r?.label || ''))}, roster ${JSON.stringify(state.sessionConfig?.roster || [])}`);

  try {
    const weave = await generateWeave(state, config);
    return {
      weave,
      _weaveBaseline: weave,
      _arcReworkTimeout: null,
      currentPhase: PHASES.ARC_SYNTHESIS
    };
  } catch (error) {
    const isTimeout = isSdkTimeoutError(error);
    console.error(`[analyzeArcs] ${isTimeout ? 'Timeout' : 'Error'}:`, error.message);
    // The original stays the cause, so a declined request is still named and still
    // permanent after the re-wrap (retry.js reads the cause chain).
    if (isFableLimit(error)) throw new Error(`Arc analysis failed: ${error.message} ${FABLE_LIMIT_ADVICE}`, { cause: error });
    const wrapped = new Error(`Arc analysis failed${isTimeout ? ' (timeout)' : ''}: ${error.message}`, { cause: error });
    // What retry.js reads an outage by, which the re-wrap would lose, so the retry policy runs the
    // pitch again. The Fable limit above goes without it: calling again meets the same limit.
    if (isTransientError(error)) {
      if (error.sdkSubtype !== undefined) wrapped.sdkSubtype = error.sdkSubtype;
      if (error.apiErrorStatus !== undefined) wrapped.apiErrorStatus = error.apiErrorStatus;
    }
    throw wrapped;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// THE ARC REWORK
// ═══════════════════════════════════════════════════════════════════════════

/** A note may correct how the game works; the correction reaches every thread it touches. */
const NOTE_CORRECTS_A_MECHANIC = 'The director knows the game, so a note that corrects a game mechanic (burial attribution, evidence boundaries) corrects every thread it touches, not only the one it names.';

/**
 * Each kind of arc rework's task, the clause its first line gives after the theme's rework
 * identity (lib/theme-config.js identityLineOf, the call `arc-rework`; brief 4.13): why the
 * rework runs and where its task is (phase 3, brief 3.3; TH7; brief 4.5). On a send-back,
 * the director's note in the revision context; on a reweave, the angle the director has open,
 * with the revision context saying what the rework fits into it (their changes, their note, or
 * both, since a reweave can be a note alone; 3 fix A); on an automatic pass, after a weave check
 * or the fact check, what the revision context says it found. How much of the previous weave a rework keeps is the
 * revision context's to say (buildRevisionContext), once. Each clause opens with the mark
 * that joins it to the identity.
 */
const ARC_REWORK_CLAUSES = {
  'send-back': ": the director sent it back, and the director's note in the revision context is the task.",
  reweave: ': the director asked at the story meeting for a reweave of the angle they have open, and the revision context names that angle and says what this rework fits into it.',
  automatic: ' after an automatic check or fact check; the revision context lists what it found and what this rework fixes.'
};

/**
 * The rules the arc rework's system prompt adds after its writer's, for one kind of
 * rework, by the story meeting's round mark (brief 4.5; lib/weave.js meetingRoundOf): the
 * theme's rework identity with the rework's task, and on the director's round the line on
 * a note that corrects a game mechanic.
 *
 * @param {'reweave'|'send-back'|null} round - the director's round, or null for an automatic pass
 * @param {string} theme - the theme the rework holds, whose rework identity opens the rules
 * @returns {string}
 * @throws {TypeError} on any other round, such as the old boolean
 * @throws {Error} for a theme with no rework identity line, naming it
 */
function arcRevisionRules(round, theme) {
  if (round !== null && !MEETING_ROUNDS.includes(round)) {
    throw new TypeError(`arcRevisionRules takes the story meeting's round mark: 'reweave', 'send-back' or null (got ${JSON.stringify(round)}).`);
  }
  const line = `${identityLineOf(theme, 'arc-rework')}${ARC_REWORK_CLAUSES[round === null ? 'automatic' : round]}`;
  return round === null ? line : `${line}\n\n${NOTE_CORRECTS_A_MECHANIC}`;
}

/**
 * The arc rework's system prompt: the arc writer's, then the rework rules for this kind
 * of rework (phase 2, 2.3). The writer's brings the theme's identity line, the
 * <this-session> block, <world> and <limits>.
 *
 * @param {'reweave'|'send-back'|null} [round=null] - the director's round, by its mark
 * @param {Object} [sessionConfig] - state.sessionConfig, carrying reportingMode
 * @param {string} [theme='journalist'] - state.theme, read by the writer's part and the
 *   rework rules alike (weaveSystemPrompt's default)
 * @returns {string}
 */
function getArcRevisionSystemPrompt(round = null, sessionConfig = undefined, theme = 'journalist') {
  return `${weaveSystemPrompt(sessionConfig, theme)}\n\n${arcRevisionRules(round, theme)}`;
}

/**
 * The arc rework's task, the last section before the standing notes. It defers to the
 * revision context for what the rework changes and how far (TH7, R23).
 */
const ARC_REWORK_TASK = `## YOUR TASK

Rework the PREVIOUS WEAVE OUTPUT as the revision context above directs, and return the whole weave in the OUTPUT FORMAT at the top.`;

/**
 * The arc rework's prompt (phase 2, 2.3): the arc writer's sections, then the revision
 * block (the revision context, the previous weave, the task), then the standing notes
 * (<DIRECTOR_GUIDANCE>) last.
 *
 * @param {Object} state - Current workflow state
 * @param {string} contextSection - the revision context (buildRevisionContext)
 * @param {string} previousOutputSection - the previous weave (buildRevisionContext)
 * @param {Object} [options]
 * @param {Object|null} [options.changedEdits] - on a send-back that carries the director's
 *   edits, the changed-edits property of its call's schema, which the OUTPUT FORMAT shows
 *   (run 2b, brief I)
 * @returns {string}
 */
function buildArcRevisionPrompt(state, contextSection, previousOutputSection, { changedEdits = null } = {}) {
  return `${buildWeaveSections(state, { changedEdits })}
---

# Weave Rework

${contextSection}

---

${previousOutputSection}

---

${ARC_REWORK_TASK}${buildArcStandingNotes(state)}`;
}

/**
 * The weave a rework returned, as the state stores it (weaveFromOutput: no answer the rework
 * wrote):
 * - the questions (carriedWeaveQuestions, briefs 4.5 and 4.5b): every answered question,
 *   its words and the director's answer kept (it may take a new id), and every question the
 *   rework did not answer, whatever kind of rework; an answer the rework wrote is no answer;
 * - the director's pick, carried over while its angle survives by id, so the meeting reopens on
 *   the angle the director had open, or on the first angle when the rework dropped it (piece 3,
 *   R1; lib/weave.js withPickFrom);
 * - each question's thread, kept only while the weave holds it: a question whose thread the
 *   rework dropped or renumbered sits by the pitch, answered or not, with its answer (R10;
 *   lib/weave.js withHeldQuestionThreads); one whose thread came from the version the rework
 *   started from (answered, or carried by code) keeps it only while the weave holds that same
 *   thread under the id, by its name or its line, or reworded in both while no other thread took
 *   its earlier words (fix round 1, finding 4; the final review);
 * - the fact check's mark: the fix (an automatic pass on a weave the fact check judged)
 *   keeps it, counting the fix; a check rework starts from a weave not yet judged, so
 *   there is none to keep; a director's round writes the weave without it, so the
 *   checks and the fact check run again on the new round.
 *
 * @param {Object} result - the rework's output
 * @param {Object} previous - the weave the rework started from
 * @param {Object} options
 * @param {boolean} options.directorRound
 * @returns {Object}
 */
function weaveFromRework(result, previous, { directorRound }) {
  const weave = withHeldQuestionThreads(withPickFrom({
    ...weaveFromOutput(result, 'arc rework'),
    questions: carriedWeaveQuestions(result && result.questions, previous.questions)
  }, previous), previous, result && result.questions);
  const mark = directorRound ? null : factCheckMarkOf(previous);
  return mark ? { ...weave, [FACT_CHECK_MARK_KEY]: { ...mark, fixes: (mark.fixes || 0) + 1 } } : weave;
}

/**
 * The arc rework's call for a state, as reviseArcs sends it (brief 4.5): the one place it
 * is built, so scripts/render-prompts.js renders exactly what the node sends, for an
 * automatic pass, a reweave and a send-back alike. The round mark decides the rework's
 * system prompt, its scope (buildRevisionContext) and, on a send-back that carries the
 * director's edits, the schema that asks which edits it changed. A director's round reads
 * no finding from before the round.
 *
 * @param {Object} state - the weave, the findings, the round mark and its note, the
 *   director's standing edits
 * @returns {{meetingRound: string|null, before: Object, edits: Object[], asksForChangedEdits: boolean,
 *            prompt: string, systemPrompt: string, jsonSchema: Object, label: string}}
 */
function arcReworkCall(state) {
  const revisionCount = state.arcRevisionCount || 0;
  const meetingRound = meetingRoundOf(state);
  const directorRound = meetingRound !== null;
  const note = directorRound ? (state._arcFeedback || null) : null;
  const before = weaveForPrompt(state.weave);
  const edits = carriedEdits(state._weaveHandEdits, before);
  const asksForChangedEdits = meetingRound === 'send-back' && edits.length > 0;
  const { contextSection, previousOutputSection } = buildRevisionContext({
    phase: 'arcs',
    outputName: 'weave',
    revisionCount,
    // Brief 2.3: a round's banner names the round it opens, as the stop shows it (task 4.12c:
    // the stop's round, the one rule).
    round: stopRoundOf(CHECKPOINT_TYPES.ARC_SELECTION, state),
    validationResults: directorRound ? null : state.validationResults,
    previousOutput: before,
    handEdits: state._weaveHandEdits,
    humanFeedback: note,
    meetingRound
  });
  // Run 2b (brief I): the OUTPUT FORMAT shows the changed-edits list exactly when the call's
  // schema asks for it, in that schema's words.
  const jsonSchema = asksForChangedEdits ? reworkSchemaWithChangedEdits(WEAVE_SCHEMA) : WEAVE_SCHEMA;
  const changedEdits = asksForChangedEdits ? jsonSchema.properties[CHANGED_EDITS_KEY] : null;
  return {
    meetingRound,
    before,
    edits,
    asksForChangedEdits,
    prompt: buildArcRevisionPrompt(state, contextSection, previousOutputSection, { changedEdits }),
    systemPrompt: getArcRevisionSystemPrompt(meetingRound, state.sessionConfig, state.theme),
    jsonSchema,
    label: `Arc revision ${revisionCount}`
  };
}

/**
 * The arc rework: one pass on the weave, built from the writer's own sections, with the
 * weave's schema (arcReworkCall). An automatic pass runs after a failed check or after
 * the fact check found a breach, and fixes what it found in the writer's text. The
 * director's round (brief 4.5), marked `_meetingRound`, runs on a reweave or a send-back
 * at the story meeting: a reweave fits the director's changes into the angle they have open
 * and keeps every other line, and code puts back by id everything outside that angle, each
 * put-back in the round's report (lib/weave.js holdOutsideOpenAngle; piece 3, brief 3C, R3); a
 * send-back rethinks the weave as the note asks (TH7) and may change one of the director's
 * edits, saying why (the changed-edits list its schema adds). Neither reads a finding from
 * before the round.
 *
 * Every pass but a send-back is held to the director's standing edits: code puts back
 * each line it changed (lib/hand-edit-diff.js settleEdits), and the round's report
 * (`_weaveHandEditReport`) records each change and each restore. The weave a pass leaves is the writer's last
 * weave (`_weaveBaseline`), the meeting's next diffs start from it; a director's round
 * also keeps the version the director left (`_weaveMarks`), from which the meeting reads
 * what the round changed.
 *
 * A rework that fails keeps the weave it started from. The director's round does not run
 * (ruling 6), whatever stopped it, as at the map and the desk (since 2026-12-15; before, only a
 * timeout): the round's count goes back, the meeting reopens with the director's version, and
 * `_arcReworkTimeout` names the round and its note, which the stop says did not run, with the
 * reason when it was no timeout (lib/weave-model.js roundStoppedBy). Ending the run there would
 * file their note as applied. An automatic pass that times out or meets an outage
 * (lib/llm/retry.js isTransientError) gives back only the count its pass raised (ruling 5) and
 * is retried free by the routing; the third in a row, the Fable limit, and any other failure
 * end the run in an error, which the routing takes to the end, and Resume goes on from the
 * weave it kept.
 *
 * @param {Object} state - Current state: the weave, the findings, the round mark and its
 *   note, the director's standing edits
 * @param {Object} config - Graph config with the SDK client
 * @returns {Promise<Object>} partial state
 */
async function reviseArcs(state, config) {
  const revisionCount = state.arcRevisionCount || 0;
  const previous = state.weave;
  if (!isWeave(previous)) {
    console.error('[reviseArcs] No weave to rework.');
    return {
      _arcFeedback: null,
      _meetingRound: null,
      errors: [{
        phase: PHASES.ARC_SYNTHESIS,
        type: 'revision-no-previous-output',
        message: 'Cannot rework: the state holds no weave.',
        timestamp: new Date().toISOString()
      }],
      currentPhase: PHASES.ERROR
    };
  }

  const meetingRound = meetingRoundOf(state);
  const directorRound = meetingRound !== null;
  const note = directorRound ? (state._arcFeedback || null) : null;
  const sdkClient = getSdkClient(config, 'reviseArcs');
  const startTime = Date.now();
  console.log(`[reviseArcs] Starting ${directorRound ? `the director's ${meetingRound}` : `automatic pass ${revisionCount}`}`);

  try {
    // Built inside the try, so a throw lands in state as this node's error contract.
    const call = arcReworkCall(state);
    const result = await sdkClient({
      prompt: call.prompt,
      systemPrompt: call.systemPrompt,
      model: weaveModel(),
      jsonSchema: call.jsonSchema,
      disableTools: true,
      label: call.label
    });

    const { output, reasons } = takeChangedEdits(result);
    let pass = revisionCount;
    if (meetingRound === 'send-back') pass = SEND_BACK_PASS;
    else if (meetingRound === 'reweave') pass = REWEAVE_PASS;
    // Piece 3 (brief 3C, R3): a Reweave works on the angle the director has open, and code puts
    // back everything outside it before the director's edits are settled, so a question beside a
    // thread the rework dropped from another angle keeps its thread.
    // Fix round 1, finding 4: the hold reads the open angle as the director's standing flips leave
    // it, since settleEdits puts each back after it.
    const hold = meetingRound === 'reweave'
      ? holdOutsideOpenAngle(output, call.before, { places: threadPlacesOf(call.edits) })
      : { weave: output, held: [] };
    const settled = settleEdits(state._weaveHandEditReport, {
      edits: call.edits,
      before: call.before,
      after: weaveFromRework(hold.weave, previous, { directorRound }),
      pass,
      reasons: call.asksForChangedEdits ? reasons : []
    });
    // Fix round 1, finding 5 (R1): an angle code put back for the director's edits on it keeps their
    // pick, which weaveFromRework took off while the pass's weave lacked the angle.
    const weave = withPickFrom(settled.output, previous);
    console.log(`[reviseArcs] Complete: ${weave.threads.length} threads, ${evidenceCountOf(weave)} pieces of evidence, in ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
    return {
      weave,
      _weaveBaseline: weaveForPrompt(weave),
      _weaveHandEditReport: reportWithHeld(settled.report, hold.held),
      ...(directorRound && { _weaveMarks: { round: meetingRound, from: call.before, at: new Date().toISOString() } }),
      _meetingRound: null,
      _arcFeedback: null,
      _arcReworkTimeout: null,
      currentPhase: PHASES.ARC_SYNTHESIS
    };
  } catch (error) {
    // A declined request is never the free timeout retry below, whatever words its
    // explanation carries: it would be declined again.
    const isTimeout = !isRefusalError(error) && error.message?.includes('timeout') && error.message?.includes('limit');
    const transient = isTimeout || isTransientError(error);
    const consecutive = ((state._arcReworkTimeout && state._arcReworkTimeout.consecutive) || 0) + 1;
    const at = new Date().toISOString();
    if (directorRound) {
      console.error(`[reviseArcs] The director's ${meetingRound} did not run; the meeting reopens with the director's version:`, error.message);
      return {
        _meetingRound: null,
        _arcFeedback: null,
        _arcReworkTimeout: {
          consecutive: 1, attempt: revisionCount, round: meetingRound, note, at,
          ...roundStoppedBy(error, { refused: isRefusalError(error), transient })
        },
        humanArcRevisionCount: Math.max(0, (state.humanArcRevisionCount || 1) - 1),
        currentPhase: PHASES.ARC_SYNTHESIS
      };
    }
    if (transient && !isFableLimit(error) && consecutive < 3) {
      console.warn(`[reviseArcs] ${isTimeout ? 'Timeout' : error.message} ${consecutive}/2: keeping the weave as a free retry`);
      return {
        _arcReworkTimeout: { consecutive, attempt: revisionCount, at },
        arcRevisionCount: Math.max(0, (state.arcRevisionCount || 1) - 1),
        currentPhase: PHASES.ARC_SYNTHESIS
      };
    }

    console.error('[reviseArcs] Error:', error.message);
    return {
      _meetingRound: null,
      _arcFeedback: null,
      _arcReworkTimeout: null,
      errors: [{
        phase: PHASES.ARC_SYNTHESIS,
        type: 'arc-revision-failed',
        message: isFableLimit(error) ? `${error.message} ${FABLE_LIMIT_ADVICE}` : error.message,
        timestamp: new Date().toISOString()
      }],
      currentPhase: PHASES.ERROR
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// THE RECORD'S IDS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * The record's documents and sales, with every id a document is cited by.
 *
 * @param {Object} evidenceBundle - Curated evidence bundle
 * @returns {Object} the exposed memories and documents, and `allEvidenceIds`, the document
 *   ids a piece of evidence may name
 */
function extractEvidenceSummary(evidenceBundle) {
  const exposed = evidenceBundle?.exposed || {};

  // Ids follow the record view's rule (brief 2.1), so the list names each document by
  // the id its <document> tag carries.
  const exposedTokens = (exposed.tokens || []).map(t => ({
    id: recordIdOf(t),
    owner: t.owner || t.ownerLogline,
    summary: t.summary,
    characterRefs: t.characterRefs || [],
    timeline: t.temporalContext || 'party-night'
  }));

  // A rescued item has no `id`: it is named by its Notion id, as in the view. A player's
  // character sheet is never in the record (the director's ruling, 2026-10-10), so it is never
  // a source either, on a thread fetched before the fetch left sheets out.
  const exposedPaper = (exposed.paperEvidence || []).filter(p => !isCharacterSheet(p)).map(p => ({
    id: recordIdOf(p) || p.name,
    name: p.name,
    summary: p.summary || p.description?.substring(0, 200),
    characterRefs: p.characterRefs || [],
    timeline: p.temporalContext || 'BACKGROUND'
  }));

  return {
    exposedTokens,
    exposedPaper,
    // The exposed documents only: a buried sale is the ledger's, which a piece names as
    // "ledger" (lib/evidence.js EVIDENCE_SOURCES).
    allEvidenceIds: [
      ...exposedTokens.map(t => t.id),
      ...exposedPaper.map(p => p.id)
    ].filter(Boolean)
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// THE WEAVE CHECKS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * The length of the story meeting's page with each angle open, of the writer's share of the weave
 * (phase 4b, brief 1B; piece 3, R5; fix round 4, lib/word-count.js pageLengthOf's rule): the worst
 * angle's `{page, writer, allowance}` (lib/weave.js meetingLengthOf), with `angle`, its id.
 * - Each angle's page: the stop's page of the weave, its questions and the verdict, with that
 *   angle picked and no round's lines (lib/meeting.js meetingCheckpointData on a first look),
 *   counted by lib/stop-pages.js wordsShown, the count the stops log records, which leaves the
 *   folded evidence out. Only the writer's share is counted (lib/weave.js writersShareOf), so the
 *   director's version is never held to the bound (Review focus 3).
 * - Its overhead, the words the writer did not write: the same page with every field the writer
 *   writes holding no word (lib/weave.js weaveWritersTextBlank). The connections and the cards on
 *   the page change with the angle open, so each angle has its own.
 * - The worst angle is the one whose writer's words run furthest past its allowance (or least
 *   within it); the first such angle, on a tie. A weave with no angle id is counted once, as it
 *   opens, with `angle` null.
 *
 * @param {Object} state - the weave and the session's parse
 * @param {Object} directorsShare - the director's share of the weave (weaveDirectorsShare)
 * @returns {{page: number, writer: number, allowance: number, angle: (string|null)}}
 */
function meetingPageWords(state, directorsShare) {
  const share = writersShareOf(weaveForPrompt(state.weave), directorsShare);
  const pageOf = (weave) => wordsShown(CHECKPOINT_TYPES.ARC_SELECTION, meetingCheckpointData({ weave, sessionConfig: state.sessionConfig }, { evidenceIndex: {}, maxRevisions: 0 }));
  const lengthWith = (weave) => meetingLengthOf(pageOf(weave), pageOf(weaveWritersTextBlank(weave)));
  const ids = [...new Set((Array.isArray(share.angles) ? share.angles : []).map((angle) => weaveIdOf(angle)).filter(Boolean))];
  if (ids.length === 0) return { ...lengthWith(share), angle: null };
  return ids
    .map((angle) => ({ ...lengthWith({ ...share, [PICKED_KEY]: angle }), angle }))
    .reduce((worst, length) => (length.writer - length.allowance > worst.writer - worst.allowance ? length : worst));
}

/**
 * The weave checks' node (phase 4, brief 4.4; spec 4.5): code checks the weave the
 * writer wrote (lib/weave.js weaveFindings), free, before the fact check.
 *
 * Writes validationResults on every outcome, stamped for the weave it checked (`phase`
 * and `weaveKey`), with each failure as one line that names the defect and its fix; a
 * rework reads them under the checks' own label (node-helpers.js CODE_CHECKS). Writes
 * `_arcValidation`, which the routing reads and the meeting shows: a check still failing
 * when the stop opens is kept there. Player coverage left this stage: the map places
 * every player.
 *
 * The checks read only the writer's text (R11, brief 4.5): the director's share of the
 * weave, read from the standing edits it carries, is never a failure. A fault their change
 * causes, such as the verdict thread they left out, is a concern under the edit's id, kept in
 * `_arcValidation.concerns` for the meeting to show beside the line; no rework reads it.
 *
 * Phase 4b (brief 1B; spec 2026-10-05 sections 4.1 and 6.1): the checks read the evidence
 * under each line against the record (lib/evidence.js evidenceContextOf), and the meeting's
 * page with each angle open, counted with its overhead (meetingPageWords), so the writer's own
 * words are held to the allowance lib/word-count.js pageLengthOf's rule gives (fix round 4; piece
 * 3, R5), recorded on `_arcValidation.words` as the worst angle's `{page, writer, allowance,
 * angle}`. Each failure carries its place, so the meeting shows a check still failing beside its
 * line.
 *
 * Once the meeting is approved it checks nothing and writes nothing, so a replay past
 * the meeting leaves a later stage's findings in validationResults as they were.
 *
 * @param {Object} state - Current state: the weave, the evidence bundle, the director's words
 * @returns {Object} partial state
 */
function validateArcStructure(state) {
  if (isMeetingApproved(state)) {
    console.log('[validateArcs] Skipping: the story meeting is approved');
    return {};
  }
  const weave = state.weave;
  const forPrompt = weaveForPrompt(weave);
  const directorsShare = weaveDirectorsShare(carriedEdits(state._weaveHandEdits, forPrompt), forPrompt);
  const words = isWeave(weave) ? meetingPageWords(state, directorsShare) : null;
  const { failures, concerns } = weaveFindings(weave, {
    evidence: evidenceContextOf(state),
    directorWords: directorWordsOf(state),
    directorsShare,
    length: words
  });
  const key = weaveKey(weave);
  const passed = failures.length === 0;
  const counted = words ? `${words.page} words on the meeting's page${words.angle ? ` with angle ${words.angle} open` : ''}, ${words.writer} the writer's of ${words.allowance} it may use` : 'no page';
  console.log(`[validateArcs] ${passed ? 'Passed' : `Failed: ${failures.map(f => f.type).join(', ')}`} (${counted}, weave ${key})${concerns.length > 0 ? `, ${concerns.length} concern(s) about the director's changes` : ''}`);

  return {
    _arcValidation: {
      weaveKey: key,
      passed,
      failures,
      concerns: concerns.map(c => directorEditConcern(c.editIds, c.finding)),
      words,
      checkedAt: new Date().toISOString()
    },
    validationResults: {
      phase: 'arcs',
      source: WEAVE_CHECKS_SOURCE,
      weaveKey: key,
      passed,
      ready: passed,
      structuralPassed: passed,
      structuralIssues: failures.map(f => f.message)
    }
  };
}

module.exports = {
  // The arc writer: one weave in one call (phase 4, brief 4.4)
  analyzeArcsPlayerFocusGuided: traceNode(analyzeArcsPlayerFocusGuided, 'analyzeArcsPlayerFocusGuided', {
    stateFields: ['playerFocus', 'evidenceBundle']
  }),

  // The arc rework: a check rework, the fact check's fix, or the director's round
  reviseArcs: traceNode(reviseArcs, 'reviseArcs', {
    stateFields: ['weave', 'validationResults', '_meetingRound']
  }),

  // The weave checks
  validateArcStructure: traceNode(validateArcStructure, 'validateArcStructure', {
    stateFields: ['weave']
  }),

  // Shared by name: the record's ids, and the director's-notes label the fact check
  // prints too. (hasInterweavingPlan went with the outline judge, its last reader:
  // phase 4, brief 4.6.)
  extractEvidenceSummary,
  ARC_NOTES_LABEL,

  // Export for testing
  _testing: {
    weaveSystemPrompt,
    buildWeavePrompt,
    buildWeaveSections,
    generateWeave,
    weaveFromOutput,
    weaveFromRework,
    extractPlayerFocusContext,
    extractEvidenceSummary,
    buildArcRevisionPrompt,
    arcReworkCall,
    getArcRevisionSystemPrompt,
    arcRevisionRules,
    ARC_REWORK_CLAUSES,
    NOTE_CORRECTS_A_MECHANIC,
    ARC_REWORK_TASK,
    WEAVE_TASK,
    buildCharacterCategoriesBlock,
    buildArcStandingNotes,
    directorWordsOf,
    // Phase 4b (brief 1B): a piece of evidence in the OUTPUT FORMAT, and the meeting's page counted
    evidencePieceFormat,
    meetingPageWords
  }
};
