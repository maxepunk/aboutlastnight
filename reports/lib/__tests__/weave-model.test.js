/**
 * Which model writes the weave (lib/weave-model.js; the director's call, 2026-12-15): Fable,
 * or Opus by the director's switch, and what a failure Fable's own limit causes says.
 */
const { weaveModel, isFableLimit, roundStoppedBy, WEAVE_MODELS, FABLE_LIMIT_ADVICE } = require('../weave-model');
const { MODEL_IDS } = require('../llm/client');

describe('the switch', () => {
  // Opus is the default since 2026-12-22; Fable is the director's switch.
  test.each([[undefined, 'opus'], ['', 'opus'], ['  ', 'opus'], ['opus', 'opus'], ['fable', 'fable'], [' Fable ', 'fable']])(
    'WEAVE_MODEL %j runs %s', (value, model) => { expect(weaveModel({ WEAVE_MODEL: value })).toBe(model); });

  test.each(['sonnet', 'claude-opus-5-5', 'opsu'])('%s is refused, not read as the default', (value) => {
    expect(() => weaveModel({ WEAVE_MODEL: value })).toThrow(/use opus or fable, or leave it out for opus/);
  });

  test('both names are aliases the wrapper pins', () => {
    WEAVE_MODELS.forEach((name) => expect(MODEL_IDS[name]).toMatch(new RegExp(`^claude-${name}-`)));
  });
});

describe('what stopped a round', () => {
  const limited = (text) => Object.assign(new Error(`SDK result error (rate_limit, HTTP 429) - The weave: ${text}`), { sdkSubtype: 'rate_limit', apiErrorStatus: 429 });

  test("the plan's Fable limit, and Fable asking for usage credits, name the switch", () => {
    [limited("You've hit your Fable limit"), new Error('SDK result error (billing_error) - The weave: Fable 5.2 now uses usage credits')].forEach((error) => {
      expect(isFableLimit(error)).toBe(true);
      expect(roundStoppedBy(error)).toEqual({ reason: "your plan's Fable limit is used up", advice: FABLE_LIMIT_ADVICE });
    });
  });

  test("the plan's other limits hold Opus too, so they name no switch", () => {
    const error = limited("You've hit your session limit");
    expect(isFableLimit(error)).toBe(false);
    expect(roundStoppedBy(error, { transient: true })).toEqual({ reason: 'Claude turned the call away for a usage limit' });
  });

  test('an outage, a declined request and any other failure each say so, and a timeout keeps the words the page has for it', () => {
    expect(roundStoppedBy(Object.assign(new Error('SDK result error (overloaded, HTTP 529)'), { apiErrorStatus: 529 }), { transient: true })).toEqual({ reason: 'Claude could not be reached' });
    // A declined request's own explanation can hold any words: the refusal is read first.
    expect(roundStoppedBy(new Error('SDK refusal (category: cyber): SDK timeout, Fable limit'), { refused: true })).toEqual({ reason: 'Claude declined the request' });
    expect(roundStoppedBy(new Error('Structured output failed schema validation'))).toEqual({ reason: 'the writer failed' });
    expect(roundStoppedBy(new Error('SDK schema stop (schema_enforcement_failed): claude-opus-5-6 ended without output that matches the schema'), { transient: true })).toEqual({ reason: "the writer's answer did not fit its form" });
    expect(roundStoppedBy(new Error('SDK timeout after 900.0s idle 900.0s with no streamed activity (idle limit: 900s) - The weave'))).toBeNull();
  });
});
