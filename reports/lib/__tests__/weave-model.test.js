/**
 * Which model writes the weave (lib/weave-model.js; the director's call, 2026-12-15): Fable,
 * or Opus by the director's switch, and what a failure Fable's own limit causes says.
 */
const { weaveModel, isFableLimit, unservedReason, WEAVE_MODELS, FABLE_LIMIT_ADVICE } = require('../weave-model');
const { MODEL_IDS } = require('../llm/client');

describe('the switch', () => {
  test.each([[undefined, 'fable'], ['', 'fable'], ['  ', 'fable'], ['fable', 'fable'], ['opus', 'opus'], [' Opus ', 'opus']])(
    'WEAVE_MODEL %j runs %s', (value, model) => { expect(weaveModel({ WEAVE_MODEL: value })).toBe(model); });

  test.each(['sonnet', 'claude-opus-5-5', 'opsu'])('%s is refused, not read as the default', (value) => {
    expect(() => weaveModel({ WEAVE_MODEL: value })).toThrow(/use fable or opus/);
  });

  test('both names are aliases the wrapper pins', () => {
    WEAVE_MODELS.forEach((name) => expect(MODEL_IDS[name]).toMatch(new RegExp(`^claude-${name}-`)));
  });
});

describe('why a call was not served', () => {
  const limited = (text) => Object.assign(new Error(`SDK result error (rate_limit, HTTP 429) - The weave: ${text}`), { sdkSubtype: 'rate_limit', apiErrorStatus: 429 });

  test("the plan's Fable limit, and Fable asking for usage credits, name the switch", () => {
    [limited("You've hit your Fable limit"), new Error('SDK result error (billing_error) - The weave: Fable 5.2 now uses usage credits')].forEach((error) => {
      expect(isFableLimit(error)).toBe(true);
      expect(unservedReason(error)).toEqual({ reason: "your plan's Fable limit is used up", advice: FABLE_LIMIT_ADVICE });
    });
  });

  test("the plan's other limits hold Opus too, so they name no switch", () => {
    const error = limited("You've hit your session limit");
    expect(isFableLimit(error)).toBe(false);
    expect(unservedReason(error)).toEqual({ reason: 'Claude turned the call away for a usage limit' });
  });

  test('an outage says so, and a timeout keeps the words the page has for it', () => {
    expect(unservedReason(Object.assign(new Error('SDK result error (overloaded, HTTP 529)'), { apiErrorStatus: 529 }))).toEqual({ reason: 'Claude could not be reached' });
    expect(unservedReason(new Error('SDK timeout after 900.0s idle 900.0s with no streamed activity (idle limit: 900s) - The weave'))).toBeNull();
  });
});
