/**
 * The weave stage (phase 4, brief 4.4; spec 2026-10-02 sections 4.1, 4.2, 4.5 and 10).
 *
 * The arc writer writes one weave in one call, from what it reads today; code checks
 * it; one fact check scores the truth criteria and marks the weave it judged; one
 * automatic fix runs on a breach, and the stop opens without a second judge call. The
 * interweaving call is gone. Every model call here is a recording stand-in.
 */

const arcNodes = require('../workflow/nodes/arc-specialist-nodes');
const { analyzeArcsPlayerFocusGuided, reviseArcs, validateArcStructure } = arcNodes;
const { weaveSystemPrompt, buildWeavePrompt, buildWeaveSections, buildArcRevisionPrompt, getArcRevisionSystemPrompt } = arcNodes._testing;
const { evaluateArcs, evaluateArticle, _testing: evalTesting } = require('../workflow/nodes/evaluator-nodes');
const { buildEvaluationSystemPrompt, buildEvaluationUserPrompt, getPhaseCriteria, TRUTH_ONLY_EVALUATION_RULES } = evalTesting;
const { DIRECTOR_EDIT_PREFIX } = require('../hand-edit-diff');
const { _testing: graphTesting } = require('../workflow/graph');
const { routeArcValidation, routeArcEvaluation, incrementArcRevision } = graphTesting;
const { buildRevisionContext, STRUCTURAL_PASS_SCORE } = require('../workflow/nodes/node-helpers');
const { WEAVE_SCHEMA, WEAVE_SYSTEM_PROMPT } = require('../sdk-client/subagents');
const subagents = require('../sdk-client/subagents');
const { isTransientError } = require('../llm/retry');
const ruleSet = require('../rule-set');
const { RULE_SET_CALLS } = ruleSet;
// Brief 4.13 (R14): a call names the theme whose rules folder it reads; these read the journalist's.
const loadRuleSet = (call) => ruleSet.loadRuleSet(call, { theme: 'journalist' });
const loadModeBlock = (mode) => ruleSet.loadModeBlock(mode, { theme: 'journalist' });
const { identityLineOf } = require('../theme-config');
const { REVISION_CAPS, getDefaultState, PHASES } = require('../workflow/state');
const { weaveKey, withFactCheckMark, WEAVE_CHECKS_SOURCE, MEETING_WORD_BOUND } = require('../weave');
const { reworkFixtureState } = require('./fixtures/rework-state');
const { instructionText, findRemovedPhrases } = require('./fixtures/removed-phrases');

const clone = (v) => JSON.parse(JSON.stringify(v));
const count = (haystack, needle) => haystack.split(needle).length - 1;

/** A model stand-in that records each call and answers with `answer(options)`. */
function recordingSdk(answer) {
  const calls = [];
  const sdk = async (options) => { calls.push(options); return clone(typeof answer === 'function' ? answer(options) : answer); };
  sdk.calls = calls;
  return sdk;
}

/**
 * The fixture state, which carries a weave whose evidence names its record's documents,
 * at the arc stage: the meeting not yet approved (the fixture's arc selection is the
 * later stages').
 */
function weaveState(overrides = {}) {
  // Brief 4.6: the fixture is past the meeting; the weave stage runs before its approval.
  return { ...reworkFixtureState('journalist'), meetingApproved: false, ...overrides };
}

/** A fact-check verdict with one breach in thread t2. */
const BREACH = {
  ready: false, structuralPassed: false, overallScore: 0.4,
  criteriaScores: { evidenceTruth: { score: 0.4, type: 'structural', notes: 'Thread t2 states a buried memory.', fix: 'Report the sale.' } },
  structuralIssues: ['T3: "Morgan sold the BizAI memory" in thread t2 states what a buried memory held; the record holds only its sale. Report the sale.'],
  advisoryWarnings: [],
  confidence: 'high'
};
const CLEAN = { ready: true, structuralPassed: true, overallScore: 1, criteriaScores: {}, structuralIssues: [], advisoryWarnings: [], confidence: 'high' };

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => jest.restoreAllMocks());

describe('the arc writer writes one weave in one call', () => {
  it('sends one call with the weave\'s schema, and stores the weave; the old arc channels are not written', async () => {
    const state = weaveState({ weave: null });
    const sdk = recordingSdk(reworkFixtureState('journalist').weave);
    const update = await analyzeArcsPlayerFocusGuided(state, { configurable: { sdkClient: sdk, theme: 'journalist' } });
    expect(sdk.calls).toHaveLength(1);
    expect(sdk.calls[0].jsonSchema).toBe(WEAVE_SCHEMA);
    expect(sdk.calls[0].model).toBe('opus');
    expect(sdk.calls[0].disableTools).toBe(true);
    expect(update.weave.threads.map((t) => t.id)).toEqual(reworkFixtureState('journalist').weave.threads.map((t) => t.id));
    ['narrativeArcs', '_arcAnalysisCache', 'specialistAnalyses'].forEach((channel) => expect(update).not.toHaveProperty(channel));
  });

  it('keeps only well-formed questions on the weave it stores', async () => {
    const weave = { ...reworkFixtureState('journalist').weave, questions: [{ id: 'q1', kind: 'player', about: 'Riley', question: 'What did Riley do?', changes: 'Where Riley appears.' }, { kind: 'ledger', about: 'x', question: 'y' }] };
    const update = await analyzeArcsPlayerFocusGuided(weaveState({ weave: null }), { configurable: { sdkClient: recordingSdk(weave) } });
    expect(update.weave.questions).toEqual([weave.questions[0]]);
  });

  it('skips when the thread already holds a weave (a replay)', async () => {
    const sdk = recordingSdk({});
    const update = await analyzeArcsPlayerFocusGuided(weaveState(), { configurable: { sdkClient: sdk } });
    expect(sdk.calls).toHaveLength(0);
    expect(update).not.toHaveProperty('weave');
  });

  it('an outage keeps what the retry policy reads it by, and the Fable limit ends the pitch saying how to go on', async () => {
    const thrownBy = (error) => analyzeArcsPlayerFocusGuided(weaveState({ weave: null }), { configurable: { sdkClient: async () => { throw error; } } }).catch((e) => e);
    const outage = await thrownBy(Object.assign(new Error('SDK result error (overloaded, HTTP 529) - The weave'), { sdkSubtype: 'overloaded', apiErrorStatus: 529 }));
    expect(outage.message).toMatch(/^Arc analysis failed: SDK result error/);
    expect(isTransientError(outage)).toBe(true);
    const limit = await thrownBy(Object.assign(new Error("SDK result error (rate_limit, HTTP 429) - The weave: You've hit your Fable limit"), { sdkSubtype: 'rate_limit', apiErrorStatus: 429 }));
    expect(limit.message).toMatch(/Fable limit.*take WEAVE_MODEL=fable out/);
    expect(isTransientError(limit)).toBe(false);
  });

  it('throws when the writer returns no threads, so the graph retries or the director sees the failure', async () => {
    const sdk = recordingSdk({ story: 'x', threads: [] });
    await expect(analyzeArcsPlayerFocusGuided(weaveState({ weave: null }), { configurable: { sdkClient: sdk } }))
      .rejects.toThrow(/no threads/);
  });

  it('the system prompt: the identity line, the mode block, the world and the limits, then the role, and no every-player line', () => {
    const state = weaveState();
    const system = weaveSystemPrompt(state.sessionConfig, 'journalist');
    // Brief 4.13: the identity line is the theme's, and the prompt's own text follows the rules.
    expect(system.split('\n')[0]).toBe(identityLineOf('journalist', 'arc'));
    // Piece 3 (brief 3B): the writer pitches the angles.
    expect(system.split('\n')[0]).toMatch(/you pitch the angles/);
    expect(system.endsWith(`\n\n${WEAVE_SYSTEM_PROMPT}`)).toBe(true);
    expect(system.indexOf(loadModeBlock('remote'))).toBeLessThan(system.indexOf('<world>'));
    expect(count(system, loadRuleSet('arc').core)).toBe(1);
    expect(system).not.toMatch(/<(brief|job-[a-z]+)>/);
    // The prompt's own text: the rule files state their own rules.
    expect(WEAVE_SYSTEM_PROMPT).not.toMatch(/roster member|placement|every player|each player|narrative arcs/i);
  });

  it("the user prompt's output format and task describe the weave, and the task points at <job-weave>", () => {
    const prompt = buildWeaveSections(weaveState());
    expect(prompt.startsWith('# The Weave\n')).toBe(true);
    const format = prompt.slice(prompt.indexOf('## OUTPUT FORMAT'), prompt.indexOf('## SECTION 1'));
    // Phase 4b (brief 1B; R1): each thread a name and a line, and each thread and connection
    // its evidence, each piece its sources, what it shows and its stance.
    // Piece 3 (brief 3B): the angles, each its pitch and its threads; a question's thread.
    ['"angles"', '"headline"', '"gist"', '"story"', '"question"', '"lands"', '"ends"', '"fromYourNotes"', '"threads"', '"name"', '"line"', '"verdict"', '"evidence"',
      '"sources"', '"shows"', '"stance"', '"connections"', '"kind"', '"joins"', '"questions"', '"changes"', '"thread"']
      .forEach((field) => expect(format).toContain(field));
    ['"role"', '"reason"', '"convergence"', '"strongerMainThread"', 'main-thread'].forEach((field) => expect(format).not.toContain(field));
    expect(format).toContain('"person" | "moment" | "document" | "line"');
    expect(format).toContain('"supports" | "cuts-against"');
    expect(format).toContain('"player" | "pronoun" | "figure"');
    const task = prompt.slice(prompt.indexOf('## SECTION 3'), prompt.indexOf('## SECTION 4'));
    // Phase 18 (B; the read, part 2): the task points at <job-weave> by name, and cites no rule by number.
    expect(task).toContain('<job-weave> below says what an angle, a thread and a connection are, and how each line is said.');
    expect(task).toContain('**questions**: the questions <job-weave> allows, each with what its answer changes in print as "changes"');
    expect(task).toContain("when angle 1 is the director's read, that read, the whole of it: one unbroken passage");
    expect(task).toContain('The thread that carries the verdict has "verdict": true.');
    expect(task).not.toMatch(/\b[TC]\d{1,2}\b|<craft-|the room/);
    // The argument (the director, 2026-12-15): the card line says what the angle argues, the question
    // is one whose answer has to be worked out, and the director's read is copied whole.
    expect(format).toContain('"gist": "One sentence that says what the article argues, for its card"');
    expect(format).toContain('"question": "The question the article asks near its top and answers at its end, one whose answer has to be worked out"');
    expect(format).toContain('"fromYourNotes": "The director\'s own read of the session, the whole of it, copied exactly"');
    expect(task).toContain('its **gist**, one sentence that says what it argues, for its card;');
    expect(task).toContain('where it **ends** up, which is the argument;');
    // "Why it lands" as the endings pass left it (2026-12-03); "where it ends up" is the argument again (2026-12-15).
    expect(format).toContain('"lands": "Why it lands: what the players find of themselves in it, and what it says about the real world when this session gives it something to say"');
    expect(format).toContain('"ends": "Where it ends up: Nova\'s answer to the question, which is what the article argues, in a sentence or two"');
    expect(format).toContain('"line": "Where the two threads connect, in one plain line"');
    expect(format).not.toMatch(/\b[TC]\d{1,2}\b/);
    // Run 2c (the wording doc, part 4): the task gives the writer's own share, and no longer the page's bound.
    expect(task).toContain('With any one angle open, your lines on the page come to about 375 words');
    expect(task).not.toContain(`comes to at most ${MEETING_WORD_BOUND} words`);
    expect(task).toContain('under each connection, the pieces that show what the two threads share;');
    expect(task).not.toContain('touch');
    // The old shape's words went: a claim, a receipt, a connection named exactly.
    expect(`${format}${task}`).not.toMatch(/\bclaim|\breceipt|named exactly|"detail"/i);
    // The prompt's own text: the craft files state their own rules.
    const own = prompt.replace(loadRuleSet('arc').craft, '');
    ['narrativeArcs', 'analysisNotes', 'characterPlacements', 'arcSource', 'evidenceStrength', 'caveats', 'emotionalHook', 'interweav', 'synthesisNotes', 'writerQuestions']
      .forEach((retired) => expect(`${retired}: ${own.includes(retired)}`).toBe(`${retired}: false`));
  });

  // Phase 18, run 2h: the line's approved label, "Played in this session".
  it('the every-player lines are gone from the line of who was played', () => {
    const prompt = buildWeaveSections(weaveState());
    const rosterLine = prompt.split('\n').find((line) => line.startsWith('**Played in this session**'));
    expect(rosterLine).toBeDefined();
    expect(rosterLine).not.toMatch(/placement|writerQuestions|question|MUST|each has/);
  });

  it('still reads the record, the morning timeline, the notes and corrections, the accusation word for word, the whiteboard reading and the roster with pronouns', () => {
    const state = weaveState();
    const prompt = buildWeaveSections(state);
    expect(prompt.match(/^<RECORD>$/gm)).toHaveLength(1);
    expect(prompt.match(/^<investigation-timeline>$/gm)).toHaveLength(1);
    expect(prompt).toContain(state.directorNotes.rawProse);
    expect(prompt).toContain(state.inputReviewCorrections[0]);
    expect(prompt).toContain(state.sessionConfig.accusationRaw);
    expect(prompt).toContain("### The Whiteboard (a model's reading of the photo)");
    expect(prompt).toContain('### Names and Pronouns');
    expect(prompt).toContain('Riley Torres');
  });

  it('carries its rule files as RULE_SET_CALLS[\'arc\'] gives them, after the record and before <DIRECTOR_GUIDANCE>, which stays last', () => {
    // Phase 18 (R2): the arc writer reads the brief, then its own part.
    expect(RULE_SET_CALLS.arc).toEqual(['brief', 'job-weave']);
    const notes = [{ gate: 'arc-selection', kind: 'rejection', round: 1, text: 'Lead with the vote.', at: 't' }];
    const prompt = buildWeavePrompt(weaveState({ directorGateNotes: notes }));
    const { craft } = loadRuleSet('arc');
    expect(count(prompt, craft)).toBe(1);
    expect(prompt.indexOf(craft)).toBeGreaterThan(prompt.indexOf('</RECORD>'));
    expect(prompt.indexOf(craft)).toBeLessThan(prompt.indexOf('<DIRECTOR_GUIDANCE>'));
    expect(prompt.trimEnd().endsWith('</DIRECTOR_GUIDANCE>')).toBe(true);
  });

  it('no removed phrase is in its instruction text', () => {
    const state = weaveState();
    const render = `${weaveSystemPrompt(state.sessionConfig, 'journalist')}\n=====\n${buildWeavePrompt(state)}`;
    expect(findRemovedPhrases(instructionText(render)).map(String)).toEqual([]);
    expect(instructionText(render)).not.toMatch(/[–—]/);
  });
});

describe('the weave checks (the check node)', () => {
  const pass = () => weaveState();
  /** The fixture with a piece of t2's evidence naming a document the record lacks (phase 4b, brief 1B). */
  const failing = () => {
    const state = weaveState();
    state.weave = {
      ...clone(state.weave),
      threads: state.weave.threads.map((t) => (t.id === 't2' ? { ...t, evidence: [{ sources: ['zzz999'], shows: 'A document no record holds.', stance: 'supports' }] } : t))
    };
    return state;
  };

  it('writes validationResults on a pass, stamped for the weave it checked', () => {
    const state = pass();
    const update = validateArcStructure(state, {});
    expect(update.validationResults).toMatchObject({ phase: 'arcs', source: WEAVE_CHECKS_SOURCE, weaveKey: weaveKey(state.weave), passed: true, structuralIssues: [] });
    expect(update._arcValidation).toMatchObject({ weaveKey: weaveKey(state.weave), passed: true, failures: [] });
  });

  it('writes the failing lines on a failure, each the defect and its fix', () => {
    const state = failing();
    const update = validateArcStructure(state, {});
    expect(update.validationResults.passed).toBe(false);
    expect(update.validationResults.weaveKey).toBe(weaveKey(state.weave));
    expect(update.validationResults.structuralIssues).toHaveLength(1);
    expect(update.validationResults.structuralIssues[0]).toMatch(/^The thread "The sale": piece 1 names "zzz999"/);
    expect(update._arcValidation.failures.map((f) => [f.type, f.place])).toEqual([['evidence-not-in-record', 'threads[#t2]']]);
    expect(update).not.toHaveProperty('weave');
  });

  // Fix round, fix 3: the node gives the checks the weave with the director's edits, so the
  // line names the director's thread under an id the writer repeated, whichever comes first.
  it("names the director's thread when the writer repeats its id, so the rework knows which keeps it", () => {
    const { standingAtMeeting } = require('../hand-edit-diff');
    const state = pass();
    const added = { id: 't9', name: 'The guest list', line: 'The guest list was rewritten that morning.' };
    const left = { ...clone(state.weave), threads: [...clone(state.weave).threads, added] };
    const edits = standingAtMeeting(null, clone(state.weave), left);
    const writers = { id: 't9', name: "The writer's ninth", line: 'A thread the writer put under the same id.', evidence: clone(state.weave.threads[0].evidence) };
    [[writers, added], [added, writers]].forEach(([first, second]) => {
      const reworked = { ...clone(left), threads: [...clone(state.weave).threads, clone(first), clone(second)] };
      const failures = validateArcStructure({ ...state, weave: reworked, _weaveHandEdits: edits }, {})._arcValidation.failures;
      expect(failures.map((f) => f.type)).toEqual(['duplicate-id']);
      expect(failures[0].message).toContain('and "The guest list" is the thread the director added. Keep the id on "The guest list", since their edits find it by its id, and give "The writer\'s ninth" an id of its own;');
      expect(failures[0].line).toBe('The writer gave the thread "The writer\'s ninth" the id of your thread "The guest list", so the meeting cannot change them.');
    });
  });

  it("reads the director's notes and corrections for \"from your notes\"", () => {
    const state = weaveState();
    state.weave = { ...clone(state.weave), fromYourNotes: state.inputReviewCorrections[0] };
    expect(validateArcStructure(state, {})._arcValidation.passed).toBe(true);
    state.weave.fromYourNotes = 'words no one wrote';
    expect(validateArcStructure(state, {})._arcValidation.failures.map((f) => f.type)).toEqual(['from-your-notes-not-verbatim']);
  });

  it('counts no roster coverage at this stage: a weave that names one player passes', () => {
    const state = weaveState();
    // Piece 3 (brief 3B): every angle tells the one thread, and no question sits beside another.
    state.weave = {
      ...clone(state.weave),
      angles: state.weave.angles.map((angle) => ({ ...angle, threads: ['t1'] })),
      threads: [state.weave.threads[0]],
      connections: [],
      questions: state.weave.questions.filter((question) => !question.thread)
    };
    expect(validateArcStructure(state, {})._arcValidation.passed).toBe(true);
  });

  it('skips once the meeting is approved, leaving every channel as it was', () => {
    expect(validateArcStructure(weaveState({ meetingApproved: true }), {})).toEqual({});
  });

  // Phase 4b (brief 1B; R5; Review focus 3; piece 3, brief 3B): the node counts the meeting's
  // page once with each angle open, by lib/stop-pages.js wordsShown, on the writer's share of the
  // weave alone, and fails the writer's own words past their allowance on any angle's page (fix
  // round 4, lib/word-count.js pageLengthOf). The director's version is never held to it.
  describe("the meeting's page, counted with each angle open", () => {
    const { wordsShown } = require('../stop-pages');
    const { meetingCheckpointData } = require('../meeting');
    const { standingAtMeeting } = require('../hand-edit-diff');
    const { weaveWritersTextBlank, meetingLengthOf } = require('../weave');
    const pageOf = (state, weave) => wordsShown('arc-selection', meetingCheckpointData({ weave, sessionConfig: state.sessionConfig }, { evidenceIndex: {}, maxRevisions: 0 }));
    const firstLook = (state) => pageOf(state, state.weave);
    /** One angle's length, with that angle open on the writer's weave. */
    const angleLength = (state, id) => {
      const open = { ...clone(state.weave), picked: id };
      return { ...meetingLengthOf(pageOf(state, open), pageOf(state, weaveWritersTextBlank(open))), angle: id };
    };
    /** The weave with one angle's story run long. */
    const longAngle = (weave, id) => ({
      ...clone(weave),
      angles: weave.angles.map((angle) => (angle.id === id ? { ...angle, story: `${angle.story} ${'The room kept arguing about the money. '.repeat(50).trim()}` } : angle))
    });

    it("records the worst angle's count with its id, each angle counted open, the folded evidence left out", () => {
      const state = pass();
      const lengths = state.weave.angles.map((angle) => angleLength(state, angle.id));
      const worst = lengths.reduce((w, l) => (l.writer - l.allowance > w.writer - w.allowance ? l : w));
      expect(validateArcStructure(state, {})._arcValidation.words).toEqual(worst);
      // The page changes with the angle open: its pitch, its threads and the connections between them.
      expect(new Set(lengths.map((l) => l.page)).size).toBeGreaterThan(1);
      lengths.forEach((l) => expect(l.page).toBeLessThan(MEETING_WORD_BOUND));
      expect(lengths[0].page).toBe(firstLook(state));
    });

    it("fails the longest angle's page alone, naming that angle, in one line with no place, so it sits at the top of the meeting", () => {
      const state = pass();
      state.weave = longAngle(state.weave, 'a2');
      const { _arcValidation } = validateArcStructure(state, {});
      const { page, writer, allowance, angle } = _arcValidation.words;
      expect(angle).toBe('a2');
      expect(page).toBeGreaterThan(MEETING_WORD_BOUND);
      expect(writer).toBeGreaterThan(allowance);
      // The page as it first opens, angle 1's, is within the bound: angle 2 prints only its card there.
      expect(firstLook(state)).toBeLessThan(MEETING_WORD_BOUND);
      const open = `With the angle "${state.weave.angles[1].headline}" open, the`;
      expect(_arcValidation.failures).toEqual([{
        type: 'over-length',
        message: expect.stringContaining(`${open} meeting's page runs to ${page} words, ${writer} of them in the lines you write, past the ${allowance} those lines may use`),
        line: `${open} writer's part of the meeting runs to ${writer} words, past the ${allowance} it may use.`
      }]);
    });

    it("never fails a page the director lengthened: their lines are not the writer's to count", () => {
      const state = pass();
      const left = clone(state.weave);
      left.threads[1].line = `${left.threads[1].line} ${'The room kept arguing about the money. '.repeat(40).trim()}`;
      const directors = { ...state, weave: left, _weaveHandEdits: standingAtMeeting(null, clone(state.weave), left) };
      const { _arcValidation } = validateArcStructure(directors, {});
      expect(firstLook(directors)).toBeGreaterThan(MEETING_WORD_BOUND);
      expect(_arcValidation.failures).toEqual([]);
      expect(_arcValidation.words.page).toBeLessThan(MEETING_WORD_BOUND);
    });

    // Fix round 1, finding 2 (R11): a connection's line the director wrote, rewritten or on a
    // connection they added, is theirs. The checks never file a time or a quotation in it as
    // the writer's, so it spends no rework, and the page counts none of its words as the writer's.
    it("never fails a connection's line the director wrote, and counts none of its words as the writer's", () => {
      const state = pass();
      const left = clone(state.weave);
      left.connections[0] = { ...left.connections[0], line: 'Morgan steered the deadlock at 9:58.' };
      left.connections.push({ id: 'c3', joins: ['t1', 't2'], line: 'The 9:58 sale, "the rest", came at the bar.', kind: 'moment' });
      const directors = { ...state, weave: left, _weaveHandEdits: standingAtMeeting(null, clone(state.weave), left) };
      const { _arcValidation, validationResults } = validateArcStructure(directors, {});
      expect(_arcValidation.failures).toEqual([]);
      expect(validationResults).toMatchObject({ passed: true, structuralIssues: [] });
      const writersPage = { ...state, weave: { ...clone(state.weave), connections: state.weave.connections.map((c, i) => (i === 0 ? { ...c, line: '' } : c)) } };
      expect(_arcValidation.words.page).toBe(firstLook(writersPage));
    });
  });

  // Fix round 4, fix 1: one length rule for both stops (lib/word-count.js pageLengthOf). The
  // meeting's writer is held only to the words it wrote, as the map's is: the verdict, the open
  // angle's card line and the verdict thread's lock are code's (piece 3, R5).
  describe("fix round 4: the writer's own words on the meeting's page are held to its allowance", () => {
    const { wordsShown } = require('../stop-pages');
    const { meetingCheckpointData } = require('../meeting');
    const { wordCount } = require('../word-count');
    const { storyLevelState } = require('./fixtures/story-level-weave');
    const pageOf = (state, weave) => wordsShown('arc-selection', meetingCheckpointData({ weave, sessionConfig: state.sessionConfig }, { evidenceIndex: {}, maxRevisions: 0 }));
    /**
     * The words the writer wrote that the meeting prints unfolded with one angle open: every other
     * angle's headline and card line, the open angle's pitch, its threads' names and lines, the
     * names of the threads it leaves out, the lines of the connections between its threads, and the
     * questions. "From your notes" is the director's words (2026-10-11), never the writer's.
     */
    const writersWords = (weave, id) => {
      const angle = weave.angles.find((a) => a.id === id);
      const inStory = new Set(angle.threads);
      const words = (...texts) => texts.reduce((n, text) => n + wordCount(text), 0);
      return weave.angles.filter((a) => a.id !== id).reduce((n, a) => n + words(a.headline, a.gist), 0)
        + words(angle.headline, angle.story, angle.question, angle.lands, angle.ends)
        + weave.threads.reduce((n, t) => n + words(t.name) + (inStory.has(t.id) ? words(t.line) : 0), 0)
        + weave.connections.filter((c) => inStory.has(c.joins[0]) && inStory.has(c.joins[1])).reduce((n, c) => n + words(c.line), 0)
        + weave.questions.reduce((n, q) => n + words(q.about, q.question, q.changes), 0);
    };
    /** A split vote with `n` more options, each "Option <k> 1" on the verdict's vote line. */
    const longVote = (state, n) => {
      state.sessionConfig.accusation.votes.push(...Array.from({ length: n }, (_, k) => ({ option: `Option ${k}`, count: 1 })));
      return state;
    };

    // Piece 3 (R5): the bound 450 and the floor 350. The endings pass (2026-12-03): 500 and 400.
    it('the bound is 500 and the floor 400: the writer may use 400 words of its own, and more only while the whole page stays within 500', () => {
      const { pageLengthOf } = require('../word-count');
      const { meetingLengthOf, MEETING_WORD_FLOOR } = require('../weave');
      expect([MEETING_WORD_BOUND, MEETING_WORD_FLOOR]).toEqual([500, 400]);
      expect(meetingLengthOf(281, 38)).toEqual({ page: 281, writer: 243, allowance: 462 });
      expect(meetingLengthOf(430, 140)).toEqual({ page: 430, writer: 290, allowance: 400 });
      expect(pageLengthOf(281, 38, { bound: 500, floor: 400 })).toEqual(meetingLengthOf(281, 38));
    });

    it("records the worst angle's page, the writer's own words and the allowance on _arcValidation: the verdict, the open card's line and the lock are code's", () => {
      const state = storyLevelState();
      const { _arcValidation } = validateArcStructure(state, {});
      const { page, writer, allowance, angle } = _arcValidation.words;
      // 2026-10-11: the fixture's nine-word "from your notes" counts as the director's, so the
      // writer's words are 259, not 268, and its allowance 467 (500 less 33 the writer did not write).
      expect({ page, writer, allowance, angle }).toEqual({ page: 292, writer: 259, allowance: 467, angle: 'a1' });
      expect(page).toBe(pageOf(state, { ...state.weave, picked: angle }));
      state.weave.angles.forEach((a) => {
        const open = { ...state.weave, picked: a.id };
        expect([a.id, pageOf(state, open) - writersWords(state.weave, a.id)]).toEqual([a.id, page - writer]);
      });
      expect(writer).toBe(writersWords(state.weave, angle));
      expect(_arcValidation.passed).toBe(true);
    });

    it('a long split vote never fails a writer within its floor, though the page runs past 500', () => {
      const state = longVote(storyLevelState(), 70);
      const { _arcValidation } = validateArcStructure(state, {});
      expect(pageOf(state, state.weave)).toBeGreaterThan(MEETING_WORD_BOUND);
      expect(_arcValidation.words.writer).toBeLessThanOrEqual(400);
      expect(_arcValidation.words.allowance).toBe(400);
      expect(_arcValidation.failures).toEqual([]);
    });

    it("the writer's own words past its allowance fail: the director's line names the angle open, and the rework's names the words to cut and its longest lines", () => {
      const state = storyLevelState();
      state.weave.angles[2].story = `${state.weave.angles[2].story} ${'The room kept arguing about the money. '.repeat(50).trim()}`;
      const { _arcValidation } = validateArcStructure(state, {});
      const { page, writer, allowance, angle } = _arcValidation.words;
      expect(angle).toBe('a3');
      expect(writer).toBeGreaterThan(allowance);
      expect(_arcValidation.failures.map((f) => f.type)).toEqual(['over-length']);
      const [failure] = _arcValidation.failures;
      const open = 'With the angle "Memories Sold While the Room Argued" open, the';
      expect(failure.line).toBe(`${open} writer's part of the meeting runs to ${writer} words, past the ${allowance} it may use.`);
      expect(failure).not.toHaveProperty('place');
      const a3 = state.weave.angles[2];
      const card = (i) => wordCount(state.weave.angles[i].headline) + wordCount(state.weave.angles[i].gist);
      const pitch = wordCount(a3.headline) + wordCount(a3.story) + wordCount(a3.question) + wordCount(a3.lands) + wordCount(a3.ends);
      expect(failure.message).toBe(`${open} meeting's page runs to ${page} words, ${writer} of them in the lines you write, past the ${allowance} those lines may use (400, or more while the whole page stays within 500). Cut ${writer - allowance} words or more from your lines on that page, starting with the longest: angle a3's pitch (${pitch} words), angle a1's headline and card line (${card(0)} words) and angle a2's headline and card line (${card(1)} words). Keep each line short, and keep in each angle only the threads its story turns on: the headline and card line of every other angle print beside the open one. The rest of the page (the verdict, the labels beside your lines and "from your notes", the director's own words) is not yours to cut.`);
    });

    // 2026-10-11, the director's ruling after 100926: "from your notes" is the director's own
    // words, so the length check counts it with what code prints, never as the writer's. On
    // 100926 two length reworks cut the director's read from 139 words to 68, then to 15, because
    // the check named it first among "your lines" to cut.
    describe('"from your notes" counts as the director\'s words', () => {
      const READ = Array.from({ length: 14 }, (_, k) => `The director thinks the morning hid deal number ${k + 1} behind the vote.`).join(' ');
      const withLongRead = () => {
        const state = storyLevelState();
        state.directorNotes = { rawProse: `${state.directorNotes.rawProse}\n\n${READ}` };
        state.weave.fromYourNotes = READ;
        return state;
      };

      it('a long read adds nothing to the writer\'s words, and fails nothing on its own', () => {
        const state = withLongRead();
        const { _arcValidation } = validateArcStructure(state, {});
        const base = validateArcStructure(storyLevelState({}), {})._arcValidation.words;
        expect(wordCount(READ)).toBeGreaterThan(130);
        expect(_arcValidation.words.writer).toBe(base.writer);
        expect(_arcValidation.words.page).toBeGreaterThan(base.page + 100);
        expect(_arcValidation.failures).toEqual([]);
      });

      it('an over-length page never names "from your notes" among the lines to cut', () => {
        const state = withLongRead();
        state.weave.angles[2].story = `${state.weave.angles[2].story} ${'The room kept arguing about the money. '.repeat(40).trim()}`;
        const [failure] = validateArcStructure(state, {})._arcValidation.failures;
        expect(failure.type).toBe('over-length');
        expect(failure.message).not.toMatch(/"from your notes" \(\d+ words\)/i);
        expect(failure.message).toMatch(/"from your notes", the director's own words\) is not yours to cut/);
      });
    });

    // Piece 3 (brief 3B; R5): about 325 of the writer's own words with any angle open, 375 since the
    // endings pass of 2026-12-03. Run 2c (the
    // wording doc, part 4): the task says what is counted and what to leave out first; its first
    // sentence and the two that follow stay as they were. The bound and its check are unchanged.
    it("the writer's task says what is counted with any angle open, about 375 words of its own, and what to leave out first", () => {
      const prompt = buildWeavePrompt(weaveState());
      expect(prompt).toContain("Pitch two or three angles for the director to read in a few minutes at the story meeting and pick from. The director opens one angle at a time. With any one angle open, your lines on the page come to about 375 words: that angle's pitch, its threads and its connections, the questions, and the headline and one-line summary of each other angle. The evidence under a line is not counted. A check counts the words and says when a page runs over. Write each line in full, plain words. When the page is too long, leave out a thread or a connection before you clip a sentence. <job-weave> below says what an angle, a thread and a connection are, and how each line is said. The fields hold them:");
      expect(prompt).not.toContain('The page they read comes to at most');
      expect(MEETING_WORD_BOUND).toBe(500);
    });
  });
});

describe('the fact check scores the truth criteria only, for the weave', () => {
  it('its criteria are the truth groups the weave can breach, each structural', () => {
    for (const theme of ['journalist', 'detective']) {
      const criteria = getPhaseCriteria('arcs', theme);
      expect(Object.keys(criteria)).toEqual(['evidenceTruth', 'moneyTruth', 'verdictTruth', 'stagesTruth', 'novaPositionTruth', 'playersTruth', 'wordsTruth']);
      Object.values(criteria).forEach((c) => expect(c).toMatchObject({ type: 'structural', truth: true }));
    }
  });

  // Brief 4.5 (T1): the evidence, the money and the pronouns read the director's answers
  // at the story meeting, as record. Phases 14 and 15, brief F (R9; spec 11): the questions
  // follow the approved rules, as the article's do (article-judge.test.js), and each that says
  // where the director's words come from names the notes at the stops beside the notes and the
  // answers. The clause on character sheets went on 2026-10-10: a sheet is never in the record.
  // Phase 17 (R4; the writing spec, section 5): the T1 clause asks what T1 is for. What the
  // record cannot back is never stated as fact, and an opinion is Nova's by how its line says it,
  // not by a tag, so the meeting's fact check asks the weave's lines for no mark.
  // Phase 18 (the rule-text read's part 4): each question is the article's, reworded from the limit
  // it checks; the verdict's says nothing of theories. Run 2c (the wording doc's part 7): each says
  // "the director's words" without listing them, as the article's do, since the judge's instructions
  // name them once, and the first gains the fixed facts.
  it('each truth question is worded for the weave, pinned', () => {
    const descriptions = Object.fromEntries(Object.entries(getPhaseCriteria('arcs', 'journalist')).map(([key, c]) => [key, c.description]));
    expect(descriptions).toEqual({
      evidenceTruth: "Is every claim in the weave written as its evidence allows (T1): what the record shows stated as fact; what people did and said in the warehouse, as the director's words record it, reported as fact; a reading the director gives of the session written as Nova's own thinking; and what neither shows never stated as fact, appearing only as what Nova suspects, asks or believes, which a line shows by how it says it and needs no label? And is it written with nothing stated as fact about what a sold memory held or whose it was (T3); with a person tied to an account as fact only where the sale was made in front of everyone or the director's notes record that the director saw it, and the person an account is named after otherwise only wondered about, in Nova's question or opinion (T4); and with nobody named as having turned a memory in unless the evidence log gives the name or the director's words say who it was (T6); and does nothing in it go against the fixed facts (T15)?",
      moneyTruth: "Does the money in the weave go from the buyer to the account the seller named, with NeurAI and its board written as Nova's suspicion of who the buyer is and never as fact, and the ledger's money taken as what was paid during the investigation for memories to be erased (T5)? Each figure is as its source gives it: each sale, the first-burial bonus and each transfer as the ledger gives it; a balance the director's words record as said or shown in the warehouse as that moment's figure; and a ledger line they explain as they give it (T1).",
      verdictTruth: "Is the verdict in the weave told as the account the players agreed to give the police, as the director's words record it; does Nova report it, doubt it or give an opinion of it without saying it was right or wrong; and where the players agreed that nobody was to blame, is it told without blaming anyone (T2)?",
      stagesTruth: "In the weave, is nothing from the party told as something a person saw or remembers, but as what a recovered memory shows; is the investigation told as the part about this session allows, at the time of day the session's facts give for it, morning or afternoon, and never called the other; is the rest of Nova's day taken only from the epilogue and from any note at a stop that adds to it; and is every time the weave gives the time the record or the director's words give (T7)? What Nova says NovaNews will keep looking into is Nova's own intention and needs no source.",
      novaPositionTruth: 'In the weave, does Nova take no side: not voting, not joining in accusing anyone, taking no part in the statement and making no memory public; and is what Nova saw, heard and did as the part about this session says (T8)?',
      playersTruth: "Does every character a player played take the pronoun the roster gives in the weave, or, where the roster gives none, the pronoun the director's words give (T9); and is everything the weave says about a person said about the character, with no comment on the player and no player's looks described (T11)?",
      wordsTruth: "Is every line in quotation marks in the weave word for word from the record or the director's words, and given to the person who said it (T12)?"
    });
  });

  // Run 2c (R35): a question that says "the director's words" reads every block of them its judge's
  // prompt holds, and each material a question reads is printed in the judge's prompts.
  it('every material a weave truth criterion reads is printed in the judge\'s prompts', () => {
    const state = weaveState();
    state.weave.questions[0].answer = 'Sarah ran the bar all morning.';
    state.directorGateNotes = [{ gate: 'arc-selection', kind: 'rejection', round: 1, stopRound: 1, text: 'Keep the bartender in the story.' }];
    const { TRUTH_MATERIAL } = evalTesting;
    const criteria = getPhaseCriteria('arcs', 'journalist');
    const prompts = `${buildEvaluationSystemPrompt('arcs', criteria, 'journalist', { sessionConfig: state.sessionConfig })}\n${buildEvaluationUserPrompt('arcs', state)}`;
    const missing = Object.entries(criteria)
      .flatMap(([key, c]) => c.reads.filter((m) => !prompts.includes(TRUTH_MATERIAL[m])).map((m) => `${key} reads ${m}`));
    expect(missing).toEqual([]);
    const WORDS = ['notes', 'corrections', 'verdict', 'answers', 'stopNotes'];
    const saying = Object.entries(criteria).filter(([, c]) => c.description.includes("the director's words")).map(([key]) => key);
    expect(saying).toEqual(['evidenceTruth', 'moneyTruth', 'verdictTruth', 'stagesTruth', 'playersTruth', 'wordsTruth']);
    saying.forEach((key) => expect([key, WORDS.filter((m) => !criteria[key].reads.includes(m))]).toEqual([key, []]));
  });

  it('its system prompt: the identity, the mode block, the world and the truth rules, the truth criteria and the truth-only scoring rules; no weighted criteria, no craft findings', () => {
    const state = weaveState();
    const system = buildEvaluationSystemPrompt('arcs', getPhaseCriteria('arcs', 'journalist'), 'journalist', { sessionConfig: state.sessionConfig });
    expect(system.split('\n')[0]).toMatch(/WEAVE fact check/);
    expect(system).toContain(loadModeBlock('remote'));
    expect(count(system, loadRuleSet('judge-arc').core)).toBe(1);
    expect(system).toContain('THE LIMITS (MUST PASS');
    expect(system).toContain(TRUTH_ONLY_EVALUATION_RULES);
    expect(TRUTH_ONLY_EVALUATION_RULES).toMatch(/overallScore is the lowest/);
    expect(TRUTH_ONLY_EVALUATION_RULES).not.toMatch(/weighted average/);
    ['STRUCTURAL CRITERIA', 'ADVISORY CRITERIA', 'CRAFT FINDINGS', 'rosterCoverage', 'characterPlacements', 'KNOWN NPCs', 'arcSource', 'evidenceIdValidity']
      .forEach((gone) => expect(`${gone}: ${system.includes(gone)}`).toBe(`${gone}: false`));
    // Phase 4b (brief 1B; spec 6.2): a breach names the line it is in and the piece of evidence at fault;
    // piece 3 (brief 3B): an angle's line among them.
    expect(system).toMatch(/names the angle, thread or connection it is in/);
    expect(system).toMatch(/where a piece of evidence is at fault, the piece by its sources/);
  });

  it('reads neither the brief nor a writer\'s part: RULE_SET_CALLS[\'judge-arc\'] is the core alone', () => {
    expect(RULE_SET_CALLS['judge-arc']).toEqual([]);
    expect(loadRuleSet('judge-arc').craft).toBe('');
    const prompt = buildEvaluationUserPrompt('arcs', weaveState());
    expect(prompt).not.toMatch(/<(brief|job-[a-z]+)>/);
  });

  it('its user prompt prints the weave without the mark, then the verdict, the roster, the notes and the record', () => {
    const state = weaveState();
    state.weave = withFactCheckMark(state.weave, { at: 't', ready: true, fixes: 0 });
    const prompt = buildEvaluationUserPrompt('arcs', state);
    expect(prompt).toContain(JSON.stringify(reworkFixtureState('journalist').weave, null, 2));
    expect(prompt).not.toContain('_factCheck');
    expect(prompt).toContain('<DIRECTOR_ACCUSATION>');
    expect(prompt).toContain('Every character of the game, first name and then the full name the article prints.');
    expect(prompt).toContain('<DIRECTOR_NOTES>');
    expect(prompt).toContain(arcNodes.ARC_NOTES_LABEL);
    expect(prompt.match(/^<RECORD>$/gm)).toHaveLength(1);
    expect(prompt).not.toContain('ALL VALID EVIDENCE IDS');
  });

  // Phase 4b (brief 1B; spec 6.2): the fact check reads each line against its evidence, and each
  // piece against the record; the weave it prints carries the evidence under each line.
  it('its user prompt opens by naming the evidence under each line, and prints it with the weave', () => {
    const prompt = buildEvaluationUserPrompt('arcs', weaveState());
    // Piece 3 (brief 3B; spec 9.2): it names the angles and checks every one. Run 2c (the wording
    // doc's part 7): after its first sentence, what a weave is to its judge. Run 2h (part 10): its
    // fourth and fifth sentences reworded.
    expect(prompt.split('\n')[0]).toBe("Check this weave against the record and the director's words. The weave is the writer's notes to the director. Only an angle's headline is printed. A line here is a note, so do not hold it to the manner of printed prose. A line breaks a limit when the article it leads to would state as fact something the record and the director's words do not support. The weave pitches two or three angles, each a story told through the threads it names, and the director may pick any of them, so check every angle. The evidence under a line is the first place to look. The record and the director's words decide. Each thread and each connection carries its evidence: the pieces of the record it rests on, each with its sources, what it shows, and whether it supports the line or cuts against it. Read each line against its evidence, and each piece against the record.");
    const weave = prompt.slice(prompt.indexOf('WEAVE:'), prompt.indexOf('THE ACCUSATION'));
    expect(weave).toContain('"evidence": [');
    expect(weave).toContain('"shows": "Marcus on the sale: \\"Worth it. Finally worth it.\\""');
  });

  it('judges an unjudged weave once and marks it', async () => {
    const state = weaveState();
    const sdk = recordingSdk(BREACH);
    const update = await evaluateArcs(state, { configurable: { sdkClient: sdk } });
    expect(sdk.calls).toHaveLength(1);
    expect(update.weave._factCheck).toMatchObject({ ready: false, fixes: 0 });
    expect(typeof update.weave._factCheck.at).toBe('string');
    expect(update.evaluationHistory).toMatchObject({ phase: 'arcs', ready: false });
    expect(update.validationResults).toMatchObject({ phase: 'arcs', passed: false, weaveKey: weaveKey(state.weave) });
    expect(update.validationResults.structuralIssues[0]).toMatch(/thread t2/);
  });

  it('skips a marked weave: no call, no history entry', async () => {
    const state = weaveState();
    state.weave = withFactCheckMark(state.weave, { at: 't', ready: false, fixes: 1 });
    const sdk = recordingSdk(CLEAN);
    const update = await evaluateArcs(state, { configurable: { sdkClient: sdk } });
    expect(sdk.calls).toHaveLength(0);
    expect(update.evaluationHistory).toBeUndefined();
    expect(update.currentPhase).toBe(PHASES.ARC_EVALUATION);
  });

  it('a clean weave is marked ready', async () => {
    const update = await evaluateArcs(weaveState(), { configurable: { sdkClient: recordingSdk(CLEAN) } });
    expect(update.weave._factCheck).toMatchObject({ ready: true, fixes: 0 });
    expect(update.evaluationHistory.ready).toBe(true);
  });
});

// Fix round 1: the fact check's truth criteria are the whole evaluation, and no notes on
// the writing reach the meeting (spec 4.5). So its output contract offers no criterion
// type and no suggestions: advisoryWarnings holds only a concern about one of the
// director's edits, the channel the fact check after a director's round needs (4.5). Code
// holds the verdict to that contract, so a judge that writes outside it changes neither
// what the meeting shows nor what the fix reads.
//
// Brief 4.7c: both judges are truth-only since 4.7a, so the truth-only contract is the
// judges' one contract. The weighted schema, the weighted OUTPUT FORMAT and the isTruthOnly
// seam that chose between them went, with the tests that compared the two contracts.
describe('the fact check writes to the truth-only contract (fix round 1)', () => {
  const { truthOnlyOutputFormat, TRUTH_ONLY_ADVISORY_WARNINGS, TRUTH_ONLY_EVALUATION_JSON_SCHEMA } = evalTesting;
  // Run 2h (the wording doc's part 10): a criterion's notes end on what is wrong with the text.
  const NOTES = 'the breach: the text at fault, the angle, thread or connection it is in, the piece of evidence where one is at fault, and what is wrong with it';
  const systemFor = (phase, theme = 'journalist') => buildEvaluationSystemPrompt(
    phase, getPhaseCriteria(phase, theme), theme, { sessionConfig: weaveState().sessionConfig }
  );
  const formatOf = (system) => system.slice(system.indexOf('OUTPUT FORMAT (JSON):'));

  it("its OUTPUT FORMAT offers no criterion type, and keeps advisoryWarnings for a concern about one of the director's edits", () => {
    const format = formatOf(systemFor('arcs'));
    expect(format).toBe(truthOnlyOutputFormat(NOTES));
    expect(TRUTH_ONLY_ADVISORY_WARNINGS).toBe("only a concern about one of the director's edits; empty when there is none");
    expect(format).toContain(`  "advisoryWarnings": [ "${TRUTH_ONLY_ADVISORY_WARNINGS}" ],`);
    expect(format).not.toContain('"type"');
    expect(format).not.toMatch(/suggestion|blocker/i);
  });

  it('both judges score the truth criteria alone; the journalist judges carry the truth-only OUTPUT FORMAT, and the parked detective has no judge prompt', () => {
    // Phase 4 (brief 4.6): the outline judge left the graph. Brief 4.13 (R14; R1): a judge's
    // prompt is its theme's, so only a theme with its own rules has one; the parked
    // detective names none.
    for (const theme of ['journalist', 'detective']) {
      for (const phase of ['arcs', 'article']) {
        expect([theme, phase, Object.values(getPhaseCriteria(phase, theme)).every((criterion) => criterion.truth === true)]).toEqual([theme, phase, true]);
        if (theme === 'detective') {
          expect(() => systemFor(phase, theme)).toThrow(/"detective" names no rules folder/);
          continue;
        }
        const format = formatOf(systemFor(phase, theme));
        expect([theme, phase, format.includes(TRUTH_ONLY_ADVISORY_WARNINGS), format.includes('"type"')]).toEqual([theme, phase, true, false]);
      }
    }
  });

  // Brief 4.7c: the weighted contract went (the schema with a criterion type, the OUTPUT
  // FORMAT with a type line and "suggestions, not blockers", and isTruthOnly).
  it('the weighted contract went: no weighted schema, no weighted OUTPUT FORMAT, no seam to choose between them', () => {
    ['EVALUATION_JSON_SCHEMA', 'outputFormat', 'isTruthOnly'].forEach((name) => expect(`${name}: ${name in evalTesting}`).toBe(`${name}: false`));
    for (const phase of ['arcs', 'article']) {
      const system = systemFor(phase);
      expect([phase, /structural or advisory|suggestions, not blockers|"structural" \| "advisory"/.test(system)]).toEqual([phase, false]);
    }
  });

  // Phase 4 (brief 4.6): the article judge, since the outline judge left the graph. Brief
  // 4.7a: the article judge is truth-only too, and is sent the same schema. Brief 4.7c: the
  // schema is pinned whole, as 4.4's fix round built it.
  it('the fact check and the article judge are sent the truth-only schema, pinned whole', async () => {
    const sdk = recordingSdk(CLEAN);
    await evaluateArcs(weaveState(), { configurable: { sdkClient: sdk } });
    const schema = sdk.calls[0].jsonSchema;
    expect(schema).toBe(TRUTH_ONLY_EVALUATION_JSON_SCHEMA);
    expect(schema).toEqual({
      type: 'object',
      properties: {
        ready: { type: 'boolean' },
        overallScore: { type: 'number' },
        structuralPassed: { type: 'boolean' },
        criteriaScores: {
          type: 'object',
          description: 'One entry per criterion, keyed by criterion name.',
          additionalProperties: {
            type: 'object',
            required: ['score'],
            properties: {
              score: { type: 'number' },
              notes: { type: 'string', description: 'Specific explanation naming the characters, IDs or sections at fault' },
              // Run 2h (the wording doc's part 10): what has to change, with no new sentence.
              fix: { type: 'string', description: `Only for a score below ${STRUCTURAL_PASS_SCORE}: what has to change, in a few words, with no new sentence` }
            }
          }
        },
        // Run 2h: each breach as the prompt describes it, and no numbered steps (R49).
        structuralIssues: { type: 'array', items: { type: 'string' }, description: 'Each breach, written as described above' },
        advisoryWarnings: { type: 'array', items: { type: 'string' }, description: TRUTH_ONLY_ADVISORY_WARNINGS },
        confidence: { type: 'string' }
      },
      required: ['ready', 'overallScore', 'structuralPassed']
    });

    const article = recordingSdk({ ...CLEAN, overallScore: 0.9 });
    // At the cap the article judge runs whatever the fact check found.
    await evaluateArticle(weaveState({ contentBundle: {}, articleApproved: false, evaluationHistory: [], articleRevisionCount: REVISION_CAPS.ARTICLE }), { configurable: { sdkClient: article } });
    expect(article.calls[0].jsonSchema).toBe(TRUTH_ONLY_EVALUATION_JSON_SCHEMA);
  });

  it("a note on the writing reaches neither the meeting nor the fix, and a breach's fix stays a fix", async () => {
    const verdict = {
      ...clone(BREACH),
      criteriaScores: {
        ...clone(BREACH.criteriaScores),
        // A truth criterion the judge typed as advisory, and a criterion it was not given.
        wordsTruth: { score: 0.5, type: 'advisory', notes: 'Thread t1 quotes words the notes do not hold.', fix: 'Quote the notes word for word.' },
        pacing: { score: 0.3, type: 'advisory', notes: 'The story starts slowly.', fix: 'Tighten the story.' }
      },
      advisoryWarnings: ['C10: the working headline could be sharper.']
    };
    const state = weaveState();
    const update = await evaluateArcs(state, { configurable: { sdkClient: recordingSdk(verdict) } });
    expect(update.evaluationHistory.advisoryWarnings).toEqual([]);
    expect(update.validationResults.advisoryWarnings).toEqual([]);
    expect(update.validationResults.criteriaScores).toEqual({
      evidenceTruth: BREACH.criteriaScores.evidenceTruth,
      wordsTruth: { ...verdict.criteriaScores.wordsTruth, type: 'structural' }
    });

    // The fix reads the breaches alone. Phase 18, run 2b (brief K): the breach the judge wrote no
    // issue for is the must-fix line the judge's node writes under its codes, read with the
    // limit's name, and no criterion's name or score prints.
    const sdk = recordingSdk(reworkFixtureState('journalist').weave);
    await reviseArcs({ ...state, weave: update.weave, validationResults: update.validationResults, arcRevisionCount: 1 }, { configurable: { sdkClient: sdk } });
    const { prompt } = sdk.calls[0];
    expect(prompt).toContain('  - Quotes are exact: Thread t1 quotes words the notes do not hold. Quote the notes word for word.');
    expect(prompt).not.toMatch(/wordsTruth|0\.50 \[structural\]/);
    expect(prompt).toContain('This rework fixes the must-fix items: the ISSUES TO ADDRESS. Everything else in the previous weave stays word for word.');
    expect(prompt).not.toContain('SHOULD CONSIDER');
    expect(prompt).not.toMatch(/^ {6}suggestion:/m);
    ['pacing', 'Tighten the story.', 'the working headline could be sharper'].forEach((note) => expect(prompt).not.toContain(note));
  });

  it("a concern about one of the director's edits is kept for the meeting and never reaches the fix", async () => {
    // The channel the fact check after a director's round writes to (4.5), under the
    // prefix the guard and the stop read.
    const concern = `${DIRECTOR_EDIT_PREFIX}E1: T1: the story's first sentence says more than the ledger shows.`;
    const update = await evaluateArcs(weaveState(), {
      configurable: { sdkClient: recordingSdk({ ...CLEAN, advisoryWarnings: [concern, 'C4: the convergence could land later.'] }) }
    });
    expect(update.evaluationHistory.advisoryWarnings).toEqual([concern]);
    expect(update.validationResults.advisoryWarnings).toEqual([]);
  });
});

describe('the automatic passes run through reviseArcs with the weave\'s schema', () => {
  const failingCheck = (state) => validateArcStructure({
    ...state,
    weave: {
      ...clone(state.weave),
      threads: state.weave.threads.map((t) => (t.id === 't2' ? { ...t, evidence: [{ sources: ['zzz999'], shows: 'A document no record holds.', stance: 'supports' }] } : t))
    }
  }, {}).validationResults;

  it("a check rework reads the check's lines under their own label, and keeps everything its findings do not name word for word (R23)", async () => {
    const state = weaveState({ arcRevisionCount: 1 });
    state.validationResults = failingCheck(state);
    const sdk = recordingSdk(state.weave);
    await reviseArcs(state, { configurable: { sdkClient: sdk } });
    const { prompt, systemPrompt, jsonSchema, label } = sdk.calls[0];
    expect(jsonSchema).toBe(WEAVE_SCHEMA);
    expect(label).toBe('Arc revision 1');
    expect(prompt.startsWith(buildWeaveSections(state))).toBe(true);
    expect(prompt).toMatch(/WEAVE CHECK FAILURES:\n {2}- [^\n]*"zzz999"/);
    expect(prompt).not.toContain('ISSUES TO ADDRESS:');
    expect(prompt).toContain('This rework fixes the must-fix items: the WEAVE CHECK FAILURES.');
    expect(prompt).toContain('Everything else in the previous weave stays word for word.');
    expect(prompt).toContain('PREVIOUS WEAVE OUTPUT (the version this rework starts from):');
    // The rework's own text: the craft files state their own rules.
    expect(prompt.replace(loadRuleSet('arc').craft, '')).not.toMatch(/interweav|WHAT THIS REWORK RETURNS|narrativeArcs/i);
    expect(systemPrompt).toBe(getArcRevisionSystemPrompt(null, state.sessionConfig, 'journalist'));
    expect(systemPrompt).toMatch(/reworking the weave you wrote after an automatic check or fact check/);
  });

  it('an automatic pass keeps the untouched text: a question the rework dropped comes back, in its place', async () => {
    const state = weaveState({ arcRevisionCount: 1 });
    state.validationResults = failingCheck(state);
    const fixed = clone(state.weave);
    fixed.questions = [];
    const update = await reviseArcs(state, { configurable: { sdkClient: recordingSdk(fixed) } });
    expect(update.weave.questions).toEqual(state.weave.questions);
    expect(update.weave).not.toHaveProperty('_factCheck');
    expect(update._arcFeedback).toBeNull();
  });

  it('the fact check\'s fix keeps the mark, counting the fix', async () => {
    const state = weaveState({ arcRevisionCount: 1 });
    state.weave = withFactCheckMark(state.weave, { at: 't', ready: false, fixes: 0 });
    state.validationResults = { phase: 'arcs', passed: false, structuralIssues: BREACH.structuralIssues, criteriaScores: BREACH.criteriaScores };
    const sdk = recordingSdk(reworkFixtureState('journalist').weave);
    const update = await reviseArcs(state, { configurable: { sdkClient: sdk } });
    expect(update.weave._factCheck).toEqual({ at: 't', ready: false, fixes: 1 });
    expect(sdk.calls[0].prompt).not.toContain('_factCheck');
    // Phase 18, run 2b (brief K): the breach reads the limit's name in place of its code.
    expect(sdk.calls[0].prompt).toContain('ISSUES TO ADDRESS:\n  - Sold memories: "Morgan sold the BizAI memory" in thread t2 states what a buried memory held; the record holds only its sale. Report the sale.');
    expect(sdk.calls[0].prompt).not.toMatch(/ISSUES TO ADDRESS:\n {2}- T3:/);
  });

  it("a director's send back clears the mark: the reworked weave is checked and judged again", async () => {
    const state = weaveState({ _meetingRound: 'send-back', _arcFeedback: 'Make the money thread the main thread.', humanArcRevisionCount: 1 });
    state.weave = withFactCheckMark(state.weave, { at: 't', ready: true, fixes: 0 });
    const update = await reviseArcs(state, { configurable: { sdkClient: recordingSdk(reworkFixtureState('journalist').weave) } });
    expect(update.weave).not.toHaveProperty('_factCheck');
  });

  it('a rework that returns no threads keeps the previous weave (it writes none) and ends in an error', async () => {
    const state = weaveState({ arcRevisionCount: 1 });
    const update = await reviseArcs(state, { configurable: { sdkClient: recordingSdk({ story: 'x' }) } });
    expect(update.currentPhase).toBe(PHASES.ERROR);
    expect(update).not.toHaveProperty('weave');
    expect(update.errors[0].message).toMatch(/no threads/);
  });
});

describe('the timeout bookkeeping has a channel of its own', () => {
  const timeout = () => { throw new Error('SDK timeout after 900.0s idle (limit: 900s) - Arc revision 1'); };

  // Brief 4.5 (ruling 5): the free retry lowers only the counter its pass raised.
  it('an automatic pass that times out keeps the previous weave, records the timeout in _arcReworkTimeout, and gives back its own count', async () => {
    const state = weaveState({ arcRevisionCount: 1, humanArcRevisionCount: 1 });
    const update = await reviseArcs(state, { configurable: { sdkClient: recordingSdk(timeout) } });
    expect(update).not.toHaveProperty('weave');
    expect(update._arcReworkTimeout).toMatchObject({ consecutive: 1, attempt: 1 });
    expect(update._arcReworkTimeout).not.toHaveProperty('round');
    expect(update.arcRevisionCount).toBe(0);
    expect(update).not.toHaveProperty('humanArcRevisionCount');
    expect(update).not.toHaveProperty('_arcAnalysisCache');
    expect(update.currentPhase).not.toBe(PHASES.ERROR);
  });

  it('counts consecutive timeouts, and the third is an error', async () => {
    const second = await reviseArcs(weaveState({ arcRevisionCount: 1, _arcReworkTimeout: { consecutive: 1, attempt: 1 } }), { configurable: { sdkClient: recordingSdk(timeout) } });
    expect(second._arcReworkTimeout.consecutive).toBe(2);
    const third = await reviseArcs(weaveState({ arcRevisionCount: 1, _arcReworkTimeout: { consecutive: 2, attempt: 1 } }), { configurable: { sdkClient: recordingSdk(timeout) } });
    expect(third.currentPhase).toBe(PHASES.ERROR);
    expect(third._arcReworkTimeout).toBeNull();
  });

  it('a rework that completes clears it', async () => {
    const state = weaveState({ arcRevisionCount: 1, _arcReworkTimeout: { consecutive: 1, attempt: 1 } });
    const update = await reviseArcs(state, { configurable: { sdkClient: recordingSdk(state.weave) } });
    expect(update._arcReworkTimeout).toBeNull();
  });

  it('the state carries the channel, defaulting to null, and the weave beside it', () => {
    const defaults = getDefaultState();
    expect(defaults._arcReworkTimeout).toBeNull();
    expect(defaults.weave).toBeNull();
    expect(defaults).not.toHaveProperty('specialistAnalyses');
  });
});

describe('the routing: one check rework and one fact-check fix per round, counted apart (R6)', () => {
  const failed = (state) => ({ ...state, _arcValidation: { weaveKey: weaveKey(state.weave), passed: false, failures: [{ type: 'x', message: 'y' }] } });
  const judged = (state, mark) => ({ ...state, weave: withFactCheckMark(state.weave, mark) });

  it('the budget is one per round', () => {
    expect(REVISION_CAPS.ARCS).toBe(1);
  });

  it('a failed check on an unjudged weave goes back once; the second failure goes on to the fact check', () => {
    const state = weaveState();
    expect(routeArcValidation(failed({ ...state, arcRevisionCount: 0 }))).toBe('revise');
    expect(routeArcValidation(failed({ ...state, arcRevisionCount: 1 }))).toBe('evaluate');
  });

  it('a passing check, a judged weave and an approved meeting go on to the fact check node', () => {
    const state = weaveState();
    expect(routeArcValidation({ ...state, _arcValidation: { weaveKey: weaveKey(state.weave), passed: true, failures: [] } })).toBe('evaluate');
    expect(routeArcValidation(judged(failed(state), { at: 't', ready: false, fixes: 1 }))).toBe('evaluate');
    expect(routeArcValidation(failed({ ...state, meetingApproved: true }))).toBe('evaluate');
  });

  it('a check result stamped for another weave sends nothing back', () => {
    const state = weaveState();
    expect(routeArcValidation({ ...state, _arcValidation: { weaveKey: 'other', passed: false, failures: [] } })).toBe('evaluate');
  });

  it('a failed rework ends the run in an error', () => {
    expect(routeArcValidation({ ...failed(weaveState()), currentPhase: PHASES.ERROR })).toBe('error');
  });

  it('a breach the fact check found gets its one fix; after it, the stop opens', () => {
    const state = weaveState();
    expect(routeArcEvaluation(judged(state, { at: 't', ready: false, fixes: 0 }))).toBe('revise');
    expect(routeArcEvaluation(judged(state, { at: 't', ready: false, fixes: 1 }))).toBe('checkpoint');
    expect(routeArcEvaluation(judged(state, { at: 't', ready: true, fixes: 0 }))).toBe('checkpoint');
    expect(routeArcEvaluation({ ...state, meetingApproved: true, evaluationHistory: [{ phase: 'arcs', ready: true }] })).toBe('checkpoint');
    expect(routeArcEvaluation({ ...state, currentPhase: PHASES.ERROR })).toBe('error');
  });

  it('an automatic pass counts toward the round; a send back opens a new round; neither writes a history stub', async () => {
    const automatic = await incrementArcRevision({ ...weaveState(), arcRevisionCount: 0 });
    expect(automatic).toMatchObject({ arcRevisionCount: 1, humanArcRevisionCount: 0 });
    const round = await incrementArcRevision({ ...weaveState(), arcRevisionCount: 1, humanArcRevisionCount: 0, _meetingRound: 'send-back', _arcFeedback: 'x' });
    expect(round).toMatchObject({ arcRevisionCount: 0, humanArcRevisionCount: 1 });
    [automatic, round].forEach((update) => {
      expect(update).not.toHaveProperty('evaluationHistory');
      expect(update).not.toHaveProperty('narrativeArcs');
      expect(update).not.toHaveProperty('_previousArcs');
    });
  });
});

describe('the interweaving call is gone', () => {
  it('no INTERWEAVING_* constant, no old arc schema and no detective arc copy is exported', () => {
    Object.keys(subagents).forEach((name) => expect(name).not.toMatch(/INTERWEAVING|CORE_ARC|PLAYER_FOCUS|DETECTIVE/));
  });

  it('the arc nodes build no interweaving prompt and make no interweaving call', () => {
    ['enrichWithInterweaving', 'mergeArcsWithInterweaving', 'buildInterweavingPrompt', 'interweavingSystemPrompt', 'createDefaultInterweaving', 'createDefaultInterweavingPlan']
      .forEach((name) => expect(`${name}: ${typeof arcNodes._testing[name]}`).toBe(`${name}: undefined`));
  });

  it('the rule set has no interweaving call', () => {
    expect(Object.keys(RULE_SET_CALLS)).not.toContain('interweaving');
    expect(() => loadRuleSet('interweaving')).toThrow(/Unknown call/);
  });

  // Phase 4 (brief 4.6): it went with the outline judge, its last reader.
  it('hasInterweavingPlan went with the outline judge', () => {
    expect(arcNodes.hasInterweavingPlan).toBeUndefined();
  });
});

describe('the arc rework\'s prompt', () => {
  it('opens on its writer\'s sections and ends with its task, then the standing notes', () => {
    const state = weaveState({ directorGateNotes: [{ gate: 'arc-selection', kind: 'rejection', round: 1, text: 'Lead with the vote.', at: 't' }] });
    const { contextSection, previousOutputSection } = buildRevisionContext({
      phase: 'arcs', outputName: 'weave', revisionCount: 1, validationResults: null, previousOutput: state.weave, humanFeedback: null
    });
    const prompt = buildArcRevisionPrompt(state, contextSection, previousOutputSection);
    expect(prompt.startsWith(buildWeaveSections(state))).toBe(true);
    const task = prompt.slice(prompt.indexOf('## YOUR TASK'), prompt.indexOf('<DIRECTOR_GUIDANCE>'));
    expect(task).toMatch(/Rework the PREVIOUS WEAVE OUTPUT as the revision context above directs/);
    expect(prompt.trimEnd().endsWith('</DIRECTOR_GUIDANCE>')).toBe(true);
    expect(STRUCTURAL_PASS_SCORE).toBe(0.8);
  });

  it('the writer\'s share of the page reaches the rework through the writer\'s task', () => {
    const state = weaveState();
    const prompt = buildArcRevisionPrompt(state, '', '');
    // Phase 4b (brief 1B; R5): the meeting's page within its bound, 450 words since piece 3 and
    // 500 since the endings pass of 2026-12-03.
    // Run 2c (the wording doc, part 4): the task states the writer's share, not the bound.
    expect(prompt).toContain('With any one angle open, your lines on the page come to about 375 words');
    expect(MEETING_WORD_BOUND).toBe(500);
  });
});
