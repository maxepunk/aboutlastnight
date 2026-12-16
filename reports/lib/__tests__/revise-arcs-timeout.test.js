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

  // 2026-12-15: a usage limit or an outage keeps the weave as a timeout does.
  const limit = () => Object.assign(new Error("SDK result error (rate_limit, HTTP 429) - Arc revision 1: You've hit your Fable limit"), { sdkSubtype: 'rate_limit', apiErrorStatus: 429 });

  test('an automatic pass a limit stops is retried free, and the third in a row ends the run saying how to go on', async () => {
    const state = makeState({ _arcFeedback: null });
    const first = await reviseArcs(state, { configurable: { sdkClient: jest.fn().mockRejectedValueOnce(limit()) } });
    expect(first).toMatchObject({ arcRevisionCount: 0, _arcReworkTimeout: { consecutive: 1 } });
    const third = await reviseArcs({ ...state, _arcReworkTimeout: { consecutive: 2 } }, { configurable: { sdkClient: jest.fn().mockRejectedValueOnce(limit()) } });
    expect(third.currentPhase).toBe('error');
    expect(third.errors[0].message).toMatch(/Fable limit.*WEAVE_MODEL=opus/);
    expect(third).not.toHaveProperty('weave');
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
