const { createProgressFromTrace, _resetDeltaBuffers } = require('../progress-bridge');
const { progressEmitter } = require('../progress-emitter');
const { SSE_EVENT_TYPES } = require('../constants');

describe('progress-bridge llm_delta coalescing', () => {
  let originalSdkProgress;
  let emitted;
  let unsubscribe;
  const SESSION = 'test-delta-session';

  beforeAll(() => {
    originalSdkProgress = process.env.SDK_PROGRESS;
    process.env.SDK_PROGRESS = 'true';
  });
  afterAll(() => {
    if (originalSdkProgress === undefined) delete process.env.SDK_PROGRESS;
    else process.env.SDK_PROGRESS = originalSdkProgress;
  });

  beforeEach(() => {
    jest.useFakeTimers();
    emitted = [];
    _resetDeltaBuffers();
    unsubscribe = progressEmitter.subscribe(SESSION, (d) => emitted.push(d));
  });
  afterEach(() => {
    unsubscribe();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  const deltas = () => emitted.filter((e) => e.type === SSE_EVENT_TYPES.LLM_DELTA);

  test('coalesces sub-threshold deltas into one flushed event after <=250ms', () => {
    const logger = createProgressFromTrace('genOutline', SESSION);
    logger({ type: 'llm_delta', phase: 'writing', deltaText: 'Hel', tokenCount: 1, ttftMs: 120, elapsed: 0.3 });
    logger({ type: 'llm_delta', phase: 'writing', deltaText: 'lo ', tokenCount: 2, ttftMs: 120, elapsed: 0.4 });
    expect(deltas().length).toBe(0);            // nothing flushed yet (sub-threshold)
    jest.advanceTimersByTime(250);
    expect(deltas().length).toBe(1);
    const d = deltas()[0];
    expect(d.phase).toBe('writing');
    expect(d.deltaText).toBe('Hello ');         // accumulated text since last flush
    expect(d.tokenCount).toBe(2);               // latest cumulative token count
    expect(d.ttftMs).toBe(120);
    expect(d.context).toBe('genOutline');
  });

  test('flushes immediately when >=50 tokens accumulate since last flush', () => {
    const logger = createProgressFromTrace('genArticle', SESSION);
    for (let i = 1; i <= 50; i++) {
      logger({ type: 'llm_delta', phase: 'thinking', deltaText: 'x', tokenCount: i, ttftMs: 90, elapsed: i / 100 });
    }
    expect(deltas().length).toBe(1);            // 50-token threshold tripped a synchronous flush
    expect(deltas()[0].tokenCount).toBe(50);
    expect(deltas()[0].deltaText.length).toBe(50);
  });

  test('keeps coalescing PAST 50 tokens — threshold is since-last-flush, not cumulative', () => {
    const logger = createProgressFromTrace('genArticle', SESSION);
    for (let i = 1; i <= 120; i++) {
      logger({ type: 'llm_delta', phase: 'writing', deltaText: 'x', tokenCount: i, ttftMs: 90, elapsed: i / 100 });
    }
    expect(deltas().length).toBe(2);            // synchronous flushes at cumulative 50 and 100 ONLY
    expect(deltas()[0].tokenCount).toBe(50);
    expect(deltas()[1].tokenCount).toBe(100);
    jest.advanceTimersByTime(250);
    expect(deltas().length).toBe(3);            // trailing 101..120 drained by the timer, not per-token
    expect(deltas()[2].tokenCount).toBe(120);
  });

  test('a phase change flushes the prior phase buffer immediately', () => {
    const logger = createProgressFromTrace('genArticle', SESSION);
    logger({ type: 'llm_delta', phase: 'thinking', deltaText: 'mm', tokenCount: 1, ttftMs: 80, elapsed: 0.2 });
    logger({ type: 'llm_delta', phase: 'writing', deltaText: 'go', tokenCount: 2, ttftMs: 80, elapsed: 0.3 });
    const d = deltas();
    expect(d.length).toBe(1);                   // the thinking buffer flushed on phase switch
    expect(d[0].phase).toBe('thinking');
    expect(d[0].deltaText).toBe('mm');
  });

  // 2026-12-22, found in review: Opus 5.6 and Sonnet 5.6 think for minutes with empty deltas.
  // Dropped, they left the console on Preparing, and the panel's note could never show.
  describe('a think with no text reaches the console', () => {
    const Console = require('../../../console/llm-stream-logic.js');
    /** The console's llmActivity after the frames the bridge emitted, as app.js's reducer builds it. */
    const consoleAfter = () => deltas().reduce(
      (activity, d) => Console.applyLlmDelta(activity, d),
      Console.applyLlmStart(null, { label: 'The map', model: 'opus', startTime: 0 })
    );
    const quiet = (tokenCount) => ({ type: 'llm_delta', phase: 'thinking', deltaText: '', tokenCount, ttftMs: null, elapsed: 1 });

    test('the phase is sent once with empty text, and the note shows', () => {
      const logger = createProgressFromTrace('generateOutline', SESSION);
      logger({ type: 'llm_delta', phase: 'preparing', deltaText: '', tokenCount: 0, ttftMs: null, elapsed: 0 });
      jest.advanceTimersByTime(250);
      expect(deltas()).toHaveLength(0);             // the console starts on preparing: nothing to tell it
      for (let i = 0; i < 30; i++) { logger(quiet(0)); jest.advanceTimersByTime(1000); }
      expect(deltas()).toHaveLength(1);             // the phase, once: thirty keepalives are not thirty frames
      expect(deltas()[0]).toMatchObject({ phase: 'thinking', deltaText: '', tokenCount: 0 });
      const activity = consoleAfter();
      expect(activity.phase).toBe('thinking');
      expect(Console.quietThinkingNote(activity, 30000)).toMatch(/^No thinking text yet/);
    });

    test('a count that moves with no text moves the console\'s count, and the note stays until text arrives', () => {
      const logger = createProgressFromTrace('generateOutline', SESSION);
      [40, 900, 2100].forEach((n) => { logger(quiet(n)); jest.advanceTimersByTime(1000); });
      expect(deltas().map((d) => d.tokenCount)).toEqual([40, 900, 2100]);
      expect(consoleAfter().tokenCount).toBe(2100);
      expect(Console.quietThinkingNote(consoleAfter(), 60000)).not.toBe('');
      logger({ type: 'llm_delta', phase: 'thinking', deltaText: 'The vote was staged.', tokenCount: 2105, ttftMs: 61000, elapsed: 61 });
      jest.advanceTimersByTime(250);
      expect(Console.quietThinkingNote(consoleAfter(), 62000)).toBe('');
    });

    test('a terminal flush sends no empty frame', () => {
      const logger = createProgressFromTrace('generateOutline', SESSION);
      logger(quiet(0));
      logger({ type: 'llm_complete', elapsed: 2, result: { ok: true } });
      expect(deltas()).toHaveLength(0);
    });
  });

  test('llm_complete flushes any pending delta buffer before completing', () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const logger = createProgressFromTrace('genOutline', SESSION);
    logger({ type: 'llm_delta', phase: 'writing', deltaText: 'tail', tokenCount: 3, ttftMs: 100, elapsed: 0.5 });
    logger({ type: 'llm_complete', elapsed: 1.0, result: { ok: true } });
    const d = deltas();
    expect(d.length).toBe(1);
    expect(d[0].deltaText).toBe('tail');
    logSpy.mockRestore();
  });
});
