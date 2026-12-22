/**
 * The model each alias runs on, and the director's switches back to the model before it
 * (lib/llm/client.js resolveModelIds; Opus and Sonnet moved to 5.6 on 2026-12-22).
 */
let capturedOptions = null;
jest.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: jest.fn(({ options }) => {
    capturedOptions = options;
    return (async function* () {
      yield { type: 'result', subtype: 'success', result: 'ok', structured_output: { ok: true } };
    })();
  })
}));

const { MODEL_IDS, MODEL_CHOICES, MODEL_SWITCHES, resolveModelIds, buildSdkOptions, sdkQueryImpl } = require('../llm/client');
const { WEAVE_MODELS } = require('../weave-model');

describe('the pinned models', () => {
  test('unset or empty switches run every alias on its pinned id', () => {
    const pinned = { fable: 'claude-fable-5-2', opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-6', haiku: 'claude-haiku-5-5' };
    expect(resolveModelIds({})).toEqual(pinned);
    expect(resolveModelIds({ OPUS_MODEL: '', SONNET_MODEL: '  ' })).toEqual(pinned);
    expect(MODEL_IDS).toEqual(pinned);
  });

  test('each switch puts its own alias back on the model before, and no other', () => {
    expect(resolveModelIds({ OPUS_MODEL: 'claude-opus-5-5' })).toMatchObject({ opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-6' });
    expect(resolveModelIds({ SONNET_MODEL: ' claude-sonnet-5-5 ' })).toMatchObject({ opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-5' });
  });

  test.each([
    ['OPUS_MODEL', 'opus-5.5'], ['OPUS_MODEL', 'claude-sonnet-5-5'], ['OPUS_MODEL', 'claude-opus-4-8'], ['SONNET_MODEL', '5.5']
  ])('%s=%s is refused, naming what it takes', (variable, value) => {
    expect(() => resolveModelIds({ [variable]: value })).toThrow(new RegExp(`Invalid ${variable} "${value.replace('.', '\\.')}": use claude-`));
  });

  test('only Opus and Sonnet have a switch, and every alias the weave may run on is pinned', () => {
    expect(Object.keys(MODEL_SWITCHES)).toEqual(['opus', 'sonnet']);
    Object.entries(MODEL_CHOICES).forEach(([alias, ids]) => ids.forEach((id) => expect(id).toMatch(new RegExp(`^claude-${alias}-\\d-\\d$`))));
    WEAVE_MODELS.forEach((alias) => expect(MODEL_IDS[alias]).toBeDefined());
  });
});

describe('the options builder', () => {
  test('a call sends exactly the options buildSdkOptions builds for it', async () => {
    const call = { model: 'opus', systemPrompt: 'S', disableTools: true, jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } } } };
    await sdkQueryImpl({ ...call, prompt: 'test' });
    const { options, resolvedModel } = buildSdkOptions(call, capturedOptions.abortController);
    expect(resolvedModel).toBe('claude-opus-5-6');
    expect(capturedOptions).toEqual(options);
    // The isolation the startup check and the live probe both rest on.
    expect(options).toMatchObject({ mcpServers: {}, strictMcpConfig: true, settingSources: [], tools: [] });
  });
});
