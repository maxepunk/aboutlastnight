/**
 * reviseArcs timeout recovery test
 *
 * A rework that times out keeps the weave it started from instead of losing it. Phase 4
 * (brief 4.4): the weave stays in its channel (the rework writes none), and the timeout
 * bookkeeping has a channel of its own, `_arcReworkTimeout`. Brief 4.5 (rulings 5 and 6):
 * the retry gives back only the count its pass raised; an automatic pass is retried free,
 * and the director's round does not run, so the meeting reopens with the director's
 * version and the record names the round and its note.
 */

// Mock LLM module
jest.mock('../llm', () => ({
  sdkQuery: jest.fn(),
  createProgressLogger: () => jest.fn()
}));

// Mock observability
jest.mock('../observability', () => ({
  traceNode: (fn) => fn,
  progressEmitter: { emit: jest.fn() }
}));

const { reviseArcs } = require('../workflow/nodes/arc-specialist-nodes');
const { SdkRefusalError } = require('../llm/refusal');

/** The weave, pitched as angles (phase 4b, piece 3). */
const WEAVE = require('../../__tests__/mocks/llm-client.mock').getDefaultWeave();

function makeState(overrides = {}) {
  return {
    weave: JSON.parse(JSON.stringify(WEAVE)),
    arcRevisionCount: 1,
    humanArcRevisionCount: 1,
    _arcFeedback: 'fix burial mechanics',
    _arcReworkTimeout: null,
    validationResults: {},
    playerFocus: { accusation: { accused: ['Test'], charge: 'test' } },
    sessionConfig: { roster: ['Alex'] },
    evidenceBundle: {
      exposed: { tokens: [], paperEvidence: [] },
      buried: { transactions: [], relationships: [] }
    },
    theme: 'journalist',
    ...overrides
  };
}

describe('reviseArcs timeout recovery', () => {
  beforeAll(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterAll(() => jest.restoreAllMocks());

  // 2026-12-15: an outage is retried as a timeout is; the Fable limit is not, since the next call
  // meets it too; and whatever stops the director's round, the meeting reopens with their note.
  const limit = () => Object.assign(new Error("SDK result error (rate_limit, HTTP 429) - Arc revision 1: You've hit your Fable limit"), { sdkSubtype: 'rate_limit', apiErrorStatus: 429 });

  const outage = () => Object.assign(new Error('SDK result error (overloaded, HTTP 529) - Arc revision 1'), { sdkSubtype: 'overloaded', apiErrorStatus: 529 });
  const failing = (error) => ({ configurable: { sdkClient: jest.fn().mockRejectedValueOnce(error) } });

  test('an automatic pass an outage stops is retried free', async () => {
    const result = await reviseArcs(makeState({ _arcFeedback: null }), failing(outage()));
    expect(result).toMatchObject({ arcRevisionCount: 0, _arcReworkTimeout: { consecutive: 1 } });
  });

  test('an automatic pass the Fable limit stops ends the run at once, with the weave kept, saying how to go on', async () => {
    const result = await reviseArcs(makeState({ _arcFeedback: null }), failing(limit()));
    expect(result.currentPhase).toBe('error');
    expect(result.errors[0].message).toMatch(/Fable limit.*take WEAVE_MODEL=fable out/);
    expect(result).not.toHaveProperty('weave');
  });

  test.each([
    ['the Fable limit', limit, "your plan's Fable limit is used up"],
    ['an outage', outage, 'Claude could not be reached'],
    ['a declined request', () => new SdkRefusalError({ category: 'cyber', label: 'Arc revision 0' }), 'Claude declined the request'],
    ['an answer that fails its schema', () => new Error('Structured output failed schema validation'), 'the writer failed'],
    ['a timeout after two failed rounds', () => new Error('SDK timeout after 900.0s idle (limit: 900s) - Arc revision 0'), undefined]
  ])("the director's round stopped by %s reopens the meeting with their note", async (_what, error, reason) => {
    const state = makeState({ _meetingRound: 'reweave', arcRevisionCount: 0, _arcReworkTimeout: { consecutive: 2 } });
    const result = await reviseArcs(state, failing(error()));
    expect(result.currentPhase).not.toBe('error');
    expect(result).not.toHaveProperty('weave');
    expect(result).not.toHaveProperty('errors');
    expect(result.humanArcRevisionCount).toBe(0);
    expect(result._arcReworkTimeout).toMatchObject({ round: 'reweave', note: 'fix burial mechanics' });
    expect(result._arcReworkTimeout.reason).toBe(reason);
  });

  test('a failure the model did serve still ends the run: a schema mismatch is not retried', async () => {
    const result = await reviseArcs(makeState({ _arcFeedback: null }), { configurable: { sdkClient: jest.fn().mockRejectedValueOnce(new Error('Structured output failed schema validation')) } });
    expect(result.currentPhase).toBe('error');
  });

  test('keeps the previous weave on timeout instead of losing it: an automatic pass gives back its own count', async () => {
    const mockSdk = jest.fn().mockRejectedValueOnce(
      new Error('SDK timeout after 300.0s (limit: 300s) - Arc revision 1')
    );
    const state = makeState({ _arcFeedback: null });

    const result = await reviseArcs(state, { configurable: { sdkClient: mockSdk } });

    // The weave stays as it was: the rework writes none
    expect(result).not.toHaveProperty('weave');
    // A free retry: the automatic count goes back down, the director's rounds stay
    expect(result.arcRevisionCount).toBeLessThan(state.arcRevisionCount);
    expect(result).not.toHaveProperty('humanArcRevisionCount');
    // The timeout is recorded in its own channel, with the consecutive count
    expect(result._arcReworkTimeout).toMatchObject({ consecutive: 1, attempt: 1 });
    expect(result._arcReworkTimeout).not.toHaveProperty('round');
    // Should NOT be in error state
    expect(result.currentPhase).not.toBe('error');
  });

  test("the director's round that times out does not run: the round's count goes back, and the record names the round and its note", async () => {
    const mockSdk = jest.fn().mockRejectedValueOnce(
      new Error('SDK timeout after 300.0s (limit: 300s) - Arc revision 0')
    );
    const state = makeState({ _meetingRound: 'send-back', arcRevisionCount: 0 });

    const result = await reviseArcs(state, { configurable: { sdkClient: mockSdk } });

    expect(result).not.toHaveProperty('weave');
    expect(result.humanArcRevisionCount).toBe(0);
    expect(result).not.toHaveProperty('arcRevisionCount');
    expect(result._arcReworkTimeout).toMatchObject({ consecutive: 1, round: 'send-back', note: 'fix burial mechanics' });
    expect(result).toMatchObject({ _meetingRound: null, _arcFeedback: null });
    expect(result.currentPhase).not.toBe('error');
  });

  test('non-timeout errors keep the weave and end in an error state', async () => {
    const mockSdk = jest.fn().mockRejectedValueOnce(
      new Error('Connection refused')
    );

    const result = await reviseArcs(makeState({ humanArcRevisionCount: 0, _arcFeedback: null }), { configurable: { sdkClient: mockSdk } });

    expect(result).not.toHaveProperty('weave');
    expect(result.currentPhase).toBe('error');
    expect(result._arcReworkTimeout).toBeNull();
  });

  test('a free timeout retry keeps the fact check\'s mark with the weave it keeps', async () => {
    const mockSdk = jest.fn().mockRejectedValueOnce(new Error('SDK timeout after 300.0s (limit: 300s) - Arc revision 1'));
    const marked = { ...JSON.parse(JSON.stringify(WEAVE)), _factCheck: { at: 't', ready: false, fixes: 0 } };

    const result = await reviseArcs(makeState({ weave: marked, _arcFeedback: null }), { configurable: { sdkClient: mockSdk } });

    // Nothing is written to the weave, so its mark stands and the fix is retried.
    expect(result).not.toHaveProperty('weave');
    expect(result._arcReworkTimeout.consecutive).toBe(1);
  });
});
