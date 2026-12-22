const { StructuredOutputExtractionError } = require('../structured-output-extractor');
const { setMockQuery, clearMockQuery } = require('@anthropic-ai/claude-agent-sdk');
const { sdkQueryImpl } = require('../client');

const SIMPLE_SCHEMA = {
  type: 'object',
  required: ['ok'],
  properties: { ok: { type: 'boolean' } }
};

function makeAsyncIterable(messages) {
  return (async function* () {
    for (const m of messages) yield m;
  })();
}

describe('sdkQueryImpl contract', () => {
  afterEach(() => {
    clearMockQuery();
  });

  test('returns structured_output when present and schema-valid', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'result', subtype: 'success', result: '{"ok":true}', structured_output: { ok: true } }
    ]));

    const result = await sdkQueryImpl({
      prompt: 'test',
      jsonSchema: SIMPLE_SCHEMA,
      model: 'haiku'
    });

    expect(result).toEqual({ ok: true });
  });

  test('falls back to text extraction when structured_output missing on success', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'result', subtype: 'success', result: '```json\n{"ok":true}\n```' }
    ]));

    const result = await sdkQueryImpl({
      prompt: 'test',
      jsonSchema: SIMPLE_SCHEMA,
      model: 'haiku'
    });

    expect(result).toEqual({ ok: true });
  });

  test('throws StructuredOutputExtractionError when both paths fail', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'result', subtype: 'success', result: 'no json here' }
    ]));

    await expect(sdkQueryImpl({
      prompt: 'test',
      jsonSchema: SIMPLE_SCHEMA,
      model: 'haiku',
      label: 'contract-test'
    })).rejects.toThrow(StructuredOutputExtractionError);
  });

  test('passes through non-schema text result unchanged', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'result', subtype: 'success', result: 'plain text response' }
    ]));

    const result = await sdkQueryImpl({
      prompt: 'test',
      model: 'haiku'
    });

    expect(result).toBe('plain text response');
  });

  test('settingSources: [] is set when loadProjectSettings is false', async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([
        { type: 'result', subtype: 'success', result: 'ok' }
      ]);
    });

    await sdkQueryImpl({
      prompt: 'test',
      model: 'haiku',
      loadProjectSettings: false
    });

    expect(capturedOptions.settingSources).toEqual([]);
  });

  test("settingSources is ['project'] when loadProjectSettings is true (project-only scope)", async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([
        { type: 'result', subtype: 'success', result: 'ok' }
      ]);
    });

    await sdkQueryImpl({
      prompt: 'test',
      model: 'haiku',
      loadProjectSettings: true
    });

    expect(capturedOptions.settingSources).toEqual(['project']);
  });

  // H22: the default used to be ['project'], which loaded reports/CLAUDE.md
  // (~9.4K tokens), .claude/settings.json enabledPlugins (including
  // superpowers' "invoke a skill before ANY response"), skill frontmatter and
  // nine agent descriptions into the five largest generation calls -- roughly
  // 15.5K tokens per call, ~75K per session, none of it read by the pipeline
  // (ThemeLoader reads prompt files with fs). The nine utility calls were the
  // ones opting out. The polarity is now the other way round.
  test('settingSources is [] when loadProjectSettings is omitted (default)', async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([
        { type: 'result', subtype: 'success', result: 'ok' }
      ]);
    });

    await sdkQueryImpl({ prompt: 'test', model: 'haiku' });
    expect(capturedOptions.settingSources).toEqual([]);
  });

  // H21: `allowedTools` is an auto-ALLOW list in this SDK, not a restriction
  // (installed sdk.d.ts: "to restrict which tools are available, use the `tools`
  // option"). Under permissionMode: 'bypassPermissions', a call that passes only
  // allowedTools runs with the full tool set -- Bash, Write, Edit -- and can
  // write into reports/ and data/<other-session>/ with no prompt.
  describe('tool gating (H21)', () => {
    function captureOptions() {
      const captured = {};
      setMockQuery(({ options }) => {
        captured.options = options;
        return makeAsyncIterable([
          { type: 'result', subtype: 'success', result: 'ok' }
        ]);
      });
      return captured;
    }

    test('tools: [...] restricts the tool set', async () => {
      const captured = captureOptions();
      await sdkQueryImpl({ prompt: 'test', model: 'haiku', tools: ['Read'] });
      expect(captured.options.tools).toEqual(['Read']);
    });

    test('disableTools: true sets an empty tool set', async () => {
      const captured = captureOptions();
      await sdkQueryImpl({ prompt: 'test', model: 'haiku', disableTools: true });
      expect(captured.options.tools).toEqual([]);
    });

    test('disableTools wins over tools when both are passed', async () => {
      const captured = captureOptions();
      await sdkQueryImpl({ prompt: 'test', model: 'haiku', disableTools: true, tools: ['Read'] });
      expect(captured.options.tools).toEqual([]);
    });

    test('tools is left unset when neither option is passed', async () => {
      const captured = captureOptions();
      await sdkQueryImpl({ prompt: 'test', model: 'haiku' });
      expect(captured.options.tools).toBeUndefined();
    });

    test('allowedTools is still forwarded (permission auto-allow, not a restriction)', async () => {
      const captured = captureOptions();
      await sdkQueryImpl({ prompt: 'test', model: 'haiku', tools: ['Read'], allowedTools: ['Read'] });
      expect(captured.options.allowedTools).toEqual(['Read']);
      expect(captured.options.tools).toEqual(['Read']);
    });

    // Brief 2.0: the server-start health call was the one ungated call left, and the
    // SDK's default tool set changed across the 0.3 line.
    test('the server-start health call runs with no tools', async () => {
      const { isClaudeAvailable } = require('../client');
      const captured = captureOptions();
      await expect(isClaudeAvailable(sdkQueryImpl)).resolves.toBe(true);
      expect(captured.options.tools).toEqual([]);
      expect(captured.options.model).toBe('claude-haiku-5-5');
      expect(captured.options.effort).toBe('low');
    });
  });

  test('idle timer resets on each streamed message (long-but-active call does not abort)', async () => {
    jest.useFakeTimers();
    // A generator that yields an intermediate assistant message after a long gap,
    // then the success result after another long gap. Each gap is < the idle window
    // only because the timer is reset per message.
    setMockQuery(() => (async function* () {
      // advance 14 min, then emit activity (resets idle)
      jest.advanceTimersByTime(14 * 60 * 1000);
      yield { type: 'assistant', message: { content: [{ type: 'text', text: 'working' }] } };
      // advance another 14 min, then the result (idle never hit 15 min between events)
      jest.advanceTimersByTime(14 * 60 * 1000);
      yield { type: 'result', subtype: 'success', result: 'done' };
    })());

    const p = sdkQueryImpl({ prompt: 'test', model: 'sonnet' });
    await expect(p).resolves.toBe('done');
    jest.useRealTimers();
  });

  test('abort message reports idle stall, not total limit', async () => {
    // Force an abort by aborting from inside the loop before a result arrives.
    setMockQuery(({ options }) => (async function* () {
      options.abortController.abort();
      yield { type: 'assistant', message: { content: [] } };
    })());

    await expect(
      sdkQueryImpl({ prompt: 'test', model: 'haiku', label: 'idle-test' })
    ).rejects.toThrow(/idle .* with no streamed activity/);
  });

  test('passes includePartialMessages: true to the SDK', async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([{ type: 'result', subtype: 'success', result: 'ok' }]);
    });
    await sdkQueryImpl({ prompt: 'test', model: 'haiku' });
    expect(capturedOptions.includePartialMessages).toBe(true);
  });

  test('emits llm_delta with phase=writing for a text_delta stream_event', async () => {
    const events = [];
    setMockQuery(() => makeAsyncIterable([
      { type: 'stream_event', event: { type: 'message_start' } },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello' } } },
      { type: 'result', subtype: 'success', result: 'Hello world' }
    ]));

    await sdkQueryImpl({
      prompt: 'test', model: 'sonnet',
      onProgress: (m) => { if (m.type === 'llm_delta') events.push(m); }
    });

    expect(events).toHaveLength(2);
    expect(events[0].phase).toBe('preparing');
    expect(events[0].ttftMs).toBeNull();  // message_start carries no non-empty delta yet
    expect(events[1].phase).toBe('writing');
    expect(events[1].deltaText).toBe('Hello');
    expect(events[1].tokenCount).toBeGreaterThan(0);
    expect(typeof events[1].ttftMs).toBe('number');
  });

  test('emits llm_delta with phase=thinking for a thinking_delta stream_event', async () => {
    const events = [];
    setMockQuery(() => makeAsyncIterable([
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'reasoning...' } } },
      { type: 'result', subtype: 'success', result: 'done' }
    ]));

    await sdkQueryImpl({
      prompt: 'test', model: 'opus',
      onProgress: (m) => { if (m.type === 'llm_delta') events.push(m); }
    });

    expect(events).toHaveLength(1);
    expect(events[0].phase).toBe('thinking');
    expect(events[0].deltaText).toBe('reasoning...');
  });

  test('ttftMs is set by the first non-empty delta of any kind (thinking) and held across later deltas', async () => {
    const events = [];
    setMockQuery(() => makeAsyncIterable([
      { type: 'stream_event', event: { type: 'message_start' } },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'reason' } } },
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } } },
      { type: 'result', subtype: 'success', result: 'Hi' }
    ]));

    await sdkQueryImpl({
      prompt: 'test', model: 'opus',
      onProgress: (m) => { if (m.type === 'llm_delta') events.push(m); }
    });

    expect(events).toHaveLength(3);
    // preparing: no non-empty delta yet
    expect(events[0].phase).toBe('preparing');
    expect(events[0].ttftMs).toBeNull();
    // thinking: first non-empty delta sets TTFT (before any text)
    expect(events[1].phase).toBe('thinking');
    expect(typeof events[1].ttftMs).toBe('number');
    // writing: TTFT is held, not reset by the later text delta
    expect(events[2].phase).toBe('writing');
    expect(events[2].ttftMs).toBe(events[1].ttftMs);
  });

  test('passes a per-model maxBudgetUsd to the SDK', async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([{ type: 'result', subtype: 'success', result: 'ok' }]);
    });
    await sdkQueryImpl({ prompt: 'test', model: 'opus' });
    expect(typeof capturedOptions.maxBudgetUsd).toBe('number');
    expect(capturedOptions.maxBudgetUsd).toBeGreaterThan(0);
  });

  test('explicit maxBudgetUsd option overrides the model default', async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([{ type: 'result', subtype: 'success', result: 'ok' }]);
    });
    await sdkQueryImpl({ prompt: 'test', model: 'haiku', maxBudgetUsd: 0.42 });
    expect(capturedOptions.maxBudgetUsd).toBe(0.42);
  });

  test('error_max_budget_usd result throws a labeled, non-transient error', async () => {
    const { isTransientError } = require('../retry');
    setMockQuery(() => makeAsyncIterable([
      { type: 'result', subtype: 'error_max_budget_usd', total_cost_usd: 5.01, errors: ['budget exceeded'] }
    ]));

    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'budget-test' });
    } catch (e) { thrown = e; }

    expect(thrown).toBeDefined();
    expect(thrown.message).toMatch(/budget/i);
    expect(thrown.sdkSubtype).toBe('error_max_budget_usd');
    expect(isTransientError(thrown)).toBe(false);
  });

  test('a budget error racing the idle abort is preserved, not reclassified as a transient timeout', async () => {
    const { isTransientError } = require('../retry');
    // Simulate the race: the idle timer fires (abortController.signal.aborted === true)
    // in the SAME tick the buffered budget result arrives from the stream loop. The
    // budget branch throws budgetErr; the catch sees signal.aborted true and would —
    // without Fix 1 — rewrite it as "SDK timeout after ..." (transient).
    setMockQuery(({ options }) => (async function* () {
      options.abortController.abort();
      yield { type: 'result', subtype: 'error_max_budget_usd', total_cost_usd: 5.01, errors: ['budget exceeded'] };
    })());

    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'budget-race' });
    } catch (e) { thrown = e; }

    expect(thrown).toBeDefined();
    expect(thrown.sdkSubtype).toBe('error_max_budget_usd');
    expect(thrown.message).not.toMatch(/SDK timeout after/);
    expect(isTransientError(thrown)).toBe(false);
  });

  it('passes a format-free, $id-free schema to the SDK outputFormat', async () => {
    let capturedOptions = null;
    setMockQuery(({ options }) => {
      capturedOptions = options;
      return makeAsyncIterable([
        { type: 'result', subtype: 'success', result: '{"ok":true}', structured_output: { ok: true } }
      ]);
    });

    const schema = {
      $id: 'cap',
      type: 'object',
      properties: { ts: { type: 'string', format: 'date-time' } }
    };

    await sdkQueryImpl({
      prompt: 'test',
      model: 'haiku',
      jsonSchema: schema
    });

    expect(capturedOptions.outputFormat).toBeDefined();
    expect(JSON.stringify(capturedOptions.outputFormat.schema)).not.toContain('"format"');
    expect(capturedOptions.outputFormat.schema.$id).toBeUndefined();
  });
});

describe('sdkQueryImpl is_error result handling (terminal API failure wrapped as success)', () => {
  const { isTransientError } = require('../retry');
  afterEach(() => clearMockQuery());

  // Live-verified shape (2026-07-22, expired-OAuth probe): the CLI exhausts its internal
  // api_retry attempts, emits an assistant msg with error:'authentication_failed', then a
  // result with subtype:'success' BUT is_error:true + api_error_status:401 whose .result
  // text is the 401 error string — NOT model output.
  const AUTH_FAIL_TEXT = 'Failed to authenticate. API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"OAuth access token has expired. Re-authenticate to continue."},"request_id":null}';
  const authFailureStream = () => makeAsyncIterable([
    { type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: AUTH_FAIL_TEXT }] } },
    { type: 'result', subtype: 'success', is_error: true, api_error_status: 401, result: AUTH_FAIL_TEXT, stop_reason: 'stop_sequence', duration_api_ms: 0, usage: { output_tokens: 0 } }
  ]);

  test('schema call: throws enriched auth error with re-login hint, NOT a schema-extraction error', async () => {
    setMockQuery(authFailureStream);

    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', jsonSchema: SIMPLE_SCHEMA, model: 'haiku', label: 'auth-test' });
    } catch (e) { thrown = e; }

    expect(thrown).toBeDefined();
    expect(thrown).not.toBeInstanceOf(StructuredOutputExtractionError);
    expect(thrown.message).toMatch(/authentication_failed/);
    expect(thrown.message).toMatch(/HTTP 401/);
    expect(thrown.message).toMatch(/claude \/login/);
    expect(thrown.apiErrorStatus).toBe(401);
    expect(isTransientError(thrown)).toBe(false);
  });

  test('text call (no schema): throws instead of returning the error text as content', async () => {
    setMockQuery(authFailureStream);
    await expect(
      sdkQueryImpl({ prompt: 'test', model: 'haiku', label: 'auth-text-test' })
    ).rejects.toThrow(/authentication_failed/);
  });

  test('emits llm_error (not llm_complete) with the diagnostics envelope', async () => {
    setMockQuery(authFailureStream);
    const events = [];

    try {
      await sdkQueryImpl({ prompt: 'test', jsonSchema: SIMPLE_SCHEMA, model: 'haiku', label: 'auth-envelope-test', onProgress: (m) => events.push(m) });
    } catch { /* expected */ }

    expect(events.filter(e => e.type === 'llm_complete')).toHaveLength(0);
    const errEvents = events.filter(e => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].error).toMatch(/authentication_failed/);
    expect(errEvents[0].apiErrorStatus).toBe(401);          // sdkDiagnostics envelope present
    expect(errEvents[0].structuredOutputPresent).toBe(false);
  });

  test('a transient-status is_error result (HTTP 529) stays auto-retryable', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'result', subtype: 'success', is_error: true, api_error_status: 529, result: 'API Error: 529 overloaded' }
    ]));

    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', model: 'haiku', label: 'overload-test' });
    } catch (e) { thrown = e; }

    expect(thrown).toBeDefined();
    expect(thrown.apiErrorStatus).toBe(529);
    expect(thrown.message).not.toMatch(/claude \/login/);   // hint is auth-specific
    expect(isTransientError(thrown)).toBe(true);
  });

  // CLAUDE_CODE_NO_MODEL_FALLBACK leaves the CLI no other model for an overload: after
  // its own retries it ends the turn with the assistant error `server_error` and the
  // text below (bundled CLI 2.1.282). The status rides on the result when the CLI can
  // read it from the underlying error; both shapes must reach the node retry policy as
  // transient, so the call is retried on the same model.
  const REPEATED_529 = 'API Error: Repeated 529 Overloaded errors. The API is at capacity — this is usually temporary. Try again in a moment.';
  test.each([
    ['with the status', { api_error_status: 529 }],
    ['without a status', {}]
  ])('an overload the CLI could not route elsewhere is thrown transient (%s)', async (_name, status) => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'assistant', error: 'server_error', message: { content: [{ type: 'text', text: REPEATED_529 }] } },
      { type: 'result', subtype: 'success', is_error: true, result: REPEATED_529, stop_reason: 'stop_sequence', ...status }
    ]));

    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', jsonSchema: SIMPLE_SCHEMA, model: 'opus', label: 'no-fallback-overload' });
    } catch (e) { thrown = e; }

    expect(thrown).toBeDefined();
    expect(thrown).not.toBeInstanceOf(StructuredOutputExtractionError);
    expect(thrown.sdkSubtype).toBe('server_error');
    expect(thrown.message).toMatch(/Repeated 529 Overloaded errors/);
    expect(isTransientError(thrown)).toBe(true);
  });

  // Round 3: the assistant error is read from the latest assistant frame only. An earlier
  // frame's `server_error` must not name (and make transient) an is_error result whose
  // own frame carried no error.
  test('an earlier frame\'s assistant error does not name a later is_error result', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'assistant', error: 'server_error', message: { content: [{ type: 'text', text: REPEATED_529 }] } },
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Resuming.' }] } },
      { type: 'result', subtype: 'success', is_error: true, result: 'API Error: something else', stop_reason: 'stop_sequence' }
    ]));

    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'stale-assistant-error' });
    } catch (e) { thrown = e; }

    expect(thrown).toBeDefined();
    expect(thrown.sdkSubtype).toBe('api_error_result');
    expect(thrown.message).toMatch(/SDK result error \(api_error_result\)/);
    expect(thrown.message).not.toMatch(/server_error/);
    expect(isTransientError(thrown)).toBe(false);
  });

  test('the error on the frame right before the is_error result still names it', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Working.' }] } },
      { type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: 'Failed to authenticate.' }] } },
      { type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate.', stop_reason: 'stop_sequence' }
    ]));

    await expect(sdkQueryImpl({ prompt: 'test', model: 'haiku', label: 'latest-assistant-error' }))
      .rejects.toMatchObject({ sdkSubtype: 'authentication_failed' });
  });
});

// Opus 5.6 and Sonnet 5.6 (2026-12-22): a schema call can end with a 200 whose stop reason
// says the output never matched the schema. Nothing in it is the answer.
describe('sdkQueryImpl schema stop (schema_enforcement_failed)', () => {
  afterEach(() => clearMockQuery());
  const stopped = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'schema_enforcement_failed', result: '{"ok":tr', ...extra });
  async function run(messages, opts = {}) {
    const events = [];
    setMockQuery(() => makeAsyncIterable(messages));
    let thrown; let value;
    try {
      value = await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'schema-stop', jsonSchema: SIMPLE_SCHEMA, onProgress: (m) => events.push(m), ...opts });
    } catch (e) { thrown = e; }
    return { events, thrown, value };
  }

  test('throws a named, transient error, extracts nothing, and closes the record once', async () => {
    const { isTransientError } = require('../retry');
    // Even output that happens to parse and fit is not used: the model said it did not finish.
    const { thrown, events } = await run([stopped({ result: '{"ok":true}', structured_output: { ok: true } })]);
    expect(thrown.message).toMatch(/^SDK schema stop \(schema_enforcement_failed\): claude-opus-5-6 ended without output that matches the schema - schema-stop/);
    expect(thrown.sdkSubtype).toBe('schema_enforcement_failed');
    expect(thrown).not.toBeInstanceOf(StructuredOutputExtractionError);
    expect(isTransientError(thrown)).toBe(true);
    const errors = events.filter((e) => e.type === 'llm_error');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ stopReason: 'schema_enforcement_failed', error: thrown.message });
    expect(events.some((e) => e.type === 'llm_complete')).toBe(false);
  });

  test('a declined request that also carries the stop is still a declined request, and permanent', async () => {
    const { isTransientError } = require('../retry');
    const { thrown } = await run([
      { type: 'system', subtype: 'model_refusal_no_fallback', api_refusal_category: 'bio', api_refusal_explanation: null },
      stopped()
    ]);
    expect(thrown.name).toBe('SdkRefusalError');
    expect(isTransientError(thrown)).toBe(false);
  });

  // Found in review: read on any result, a stale stop reason turned a budget stop, the CLI's
  // own retry limit and an expired login into transient schema stops.
  test.each([
    ['a budget stop', { subtype: 'error_max_budget_usd', total_cost_usd: 100.5, errors: ['budget exceeded'] }, 'error_max_budget_usd'],
    ["the CLI's own retry limit", { subtype: 'error_max_structured_output_retries', errors: ['no valid output'] }, 'error_max_structured_output_retries'],
    ['an expired login', { is_error: true, api_error_status: 401, result: 'API Error: 401' }, 'api_error_result']
  ])('%s that carries the stop reason keeps its own name and stays permanent', async (_what, extra, subtype) => {
    const { isTransientError, isSchemaStop } = require('../retry');
    const { thrown } = await run([stopped(extra)]);
    expect(thrown.sdkSubtype).toBe(subtype);
    expect(isSchemaStop(thrown)).toBe(false);
    expect(isTransientError(thrown)).toBe(false);
  });

  test('a call with no schema is not read for it', async () => {
    const { thrown, value } = await run([stopped({ result: 'ok' })], { jsonSchema: undefined });
    expect(thrown).toBeUndefined();
    expect(value).toBe('ok');
  });
});

describe('sdkQueryImpl declined requests (refusal, brief 2.0)', () => {
  const { isTransientError } = require('../retry');
  const { SdkRefusalError, refusalOf } = require('../refusal');
  afterEach(() => clearMockQuery());

  // Shapes from the 0.3.282 types (no live refusal captured yet): the assistant frame
  // carries message.stop_reason 'refusal' + message.stop_details; the turn's stop
  // reason arrives on the result.
  const refusedFrame = (category = 'bio', explanation = 'This request may relate to biological harm.') => ({
    type: 'assistant',
    parent_tool_use_id: null,
    message: { content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category, explanation } }
  });
  const refusedResult = (extra = {}) => ({
    type: 'result', subtype: 'success', is_error: false, stop_reason: 'refusal',
    result: 'I cannot help with that.', duration_api_ms: 900, usage: { output_tokens: 12 }, ...extra
  });

  async function run(messages, opts = {}) {
    const events = [];
    setMockQuery(() => makeAsyncIterable(messages));
    let thrown;
    let value;
    try {
      value = await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'refusal-test', onProgress: (m) => events.push(m), ...opts });
    } catch (e) { thrown = e; }
    return { events, thrown, value };
  }

  test('schema call: throws a named refusal with its category, not a schema mismatch', async () => {
    const { thrown, events } = await run([refusedFrame('bio'), refusedResult()], { jsonSchema: SIMPLE_SCHEMA });

    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown).not.toBeInstanceOf(StructuredOutputExtractionError);
    expect(thrown.message).toMatch(/declined the request/);
    expect(thrown.message).toMatch(/category: bio/);
    expect(thrown.message).toMatch(/claude-opus-5-6/);
    expect(thrown.message).toMatch(/refusal-test/);
    expect(thrown.refusalCategory).toBe('bio');
    expect(thrown.sdkSubtype).toBe('refusal');
    expect(isTransientError(thrown)).toBe(false);

    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].errorName).toBe('SdkRefusalError');
    expect(errEvents[0].refusal).toEqual({ category: 'bio', explanation: 'This request may relate to biological harm.' });
    expect(errEvents[0].stopReason).toBe('refusal');   // the result's envelope rides along
    expect(events.filter((e) => e.type === 'llm_complete')).toHaveLength(0);
  });

  test('text call: throws instead of returning the refusal text as content', async () => {
    const { thrown, value } = await run([refusedFrame('cyber'), refusedResult()]);
    expect(value).toBeUndefined();
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.message).toMatch(/category: cyber/);
  });

  test('the result stop_reason alone is enough (no assistant frame)', async () => {
    const { thrown } = await run([refusedResult()]);
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.message).toMatch(/category: none given/);
    expect(thrown.refusalCategory).toBeNull();
  });

  test('a message_delta refusal is read without onProgress (stream events are not skipped)', async () => {
    setMockQuery(() => makeAsyncIterable([
      { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_delta', delta: { stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'reasoning_extraction', explanation: null } } } },
      { type: 'result', subtype: 'success', is_error: false, stop_reason: null, result: '' }
    ]));
    await expect(sdkQueryImpl({ prompt: 'test', model: 'opus', jsonSchema: SIMPLE_SCHEMA }))
      .rejects.toThrow(/category: reasoning_extraction/);
  });

  test('the CLI no-fallback notice names the category even when the result does not', async () => {
    const { thrown } = await run([
      { type: 'system', subtype: 'model_refusal_no_fallback', original_model: 'claude-opus-5-6', api_refusal_category: 'cyber', api_refusal_explanation: 'Declined.', content: 'declined' },
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'Claude Code is unable to respond to this request.' }
    ]);
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.message).toMatch(/category: cyber/);
  });

  test('a refusal wrapped as an is_error result is named as the refusal', async () => {
    const { thrown } = await run([
      { ...refusedFrame('bio'), error: 'unknown' },
      { type: 'result', subtype: 'success', is_error: true, api_error_status: 400, stop_reason: null, result: 'API Error' }
    ]);
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.message).not.toMatch(/SDK result error/);
    expect(isTransientError(thrown)).toBe(false);
  });

  test('a refusal followed by an error-subtype result is named as the refusal', async () => {
    const { thrown } = await run([
      refusedFrame('bio'),
      { type: 'result', subtype: 'error_max_structured_output_retries', errors: ['StructuredOutput was not called'] }
    ], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.message).toMatch(/category: bio/);
  });

  test('an unsuperseded refusal signal names a schema failure on a clean finish, with the schema failure as its cause', async () => {
    const { thrown, events } = await run([
      refusedFrame('bio'),
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'no json here' }
    ], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.cause).toBeInstanceOf(StructuredOutputExtractionError);
    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].errorName).toBe('SdkRefusalError');
  });

  // Round 2 item 4: the declined llm_error keeps the extraction failure's schemaErrors,
  // as the plain extraction-failure llm_error does.
  test('a refusal that names an extraction failure carries its schemaErrors on the llm_error', async () => {
    const { thrown, events } = await run([
      refusedFrame('bio'),
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: '{"ok":"yes"}' }
    ], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeInstanceOf(SdkRefusalError);
    expect(thrown.cause).toBeInstanceOf(StructuredOutputExtractionError);
    expect(thrown.cause.schemaErrors.length).toBeGreaterThan(0);

    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].schemaErrors).toEqual(thrown.cause.schemaErrors);
    expect(errEvents[0].schemaErrors.some((e) => e.instancePath === '/ok')).toBe(true);
  });

  test('a refusal with no extraction failure carries schemaErrors as null', async () => {
    const { events } = await run([refusedFrame('bio'), refusedResult()], { jsonSchema: SIMPLE_SCHEMA });
    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].schemaErrors).toBeNull();
  });

  test('a refusal signal followed by a clean, schema-valid finish returns the result and records refusalSignal', async () => {
    const { thrown, value, events } = await run([
      refusedFrame('bio'),
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: '{"ok":true}', structured_output: { ok: true } }
    ], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeUndefined();
    expect(value).toEqual({ ok: true });
    const complete = events.find((e) => e.type === 'llm_complete');
    expect(complete.refusalSignal).toEqual({ category: 'bio', explanation: 'This request may relate to biological harm.' });
    expect(complete.refusalFallback).toBeNull();
    expect(events.filter((e) => e.type === 'llm_error')).toHaveLength(0);
  });

  // Round 2: a clean finish after a refusal signal is returned only when the model the
  // call resolved to wrote the answer. A frame of the answer written by another model
  // finished the declined request (a fallback the CLI never announced), so the call is
  // declined. (Since 2026-09-26 the answer's frames decide, not the result's modelUsage.)
  describe('another model finishing after a refusal signal is a declined request', () => {
    const cleanFinish = (modelUsage, extra = {}) => ({
      type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn',
      result: '{"ok":true}', structured_output: { ok: true }, modelUsage, ...extra
    });
    const answerFrame = (model) => ({
      type: 'assistant', parent_tool_use_id: null,
      message: { model, content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' }
    });

    test('a schema-valid finish written by another model throws, naming that model', async () => {
      const { thrown, value, events } = await run([
        refusedFrame('bio'),
        answerFrame('claude-opus-5'),
        cleanFinish({ 'claude-opus-5-6': { canonicalModel: 'claude-opus-5-6' }, 'claude-opus-5': { canonicalModel: 'claude-opus-5' } })
      ], { jsonSchema: SIMPLE_SCHEMA });

      expect(value).toBeUndefined();
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.message).toMatch(/category: bio/);
      expect(thrown.message).toMatch(/claude-opus-5-6 declined the request/);
      expect(thrown.message).toMatch(/retried it on claude-opus-5;/);
      expect(thrown.refusalFallbackModel).toBe('claude-opus-5');
      expect(thrown.cause).toBeUndefined();
      expect(isTransientError(thrown)).toBe(false);

      const errEvents = events.filter((e) => e.type === 'llm_error');
      expect(errEvents).toHaveLength(1);
      expect(errEvents[0].errorName).toBe('SdkRefusalError');
      expect(errEvents[0].servedModels).toEqual(['claude-opus-5-6', 'claude-opus-5']);
      expect(errEvents[0].refusal).toEqual({ category: 'bio', explanation: 'This request may relate to biological harm.' });
      expect(events.filter((e) => e.type === 'llm_complete')).toHaveLength(0);
    });

    test('a text call finished by another model throws too', async () => {
      const { thrown, value } = await run([
        refusedFrame('cyber'),
        answerFrame('claude-opus-4-8'),
        cleanFinish({ 'claude-opus-4-8': {} }, { structured_output: undefined, result: 'here is the answer' })
      ]);
      expect(value).toBeUndefined();
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.refusalFallbackModel).toBe('claude-opus-4-8');
    });

    test('a schema failure written by another model keeps the schema failure as the cause and names the model', async () => {
      const { thrown } = await run([
        refusedFrame('bio'),
        answerFrame('claude-opus-5'),
        cleanFinish({ 'claude-opus-5': {} }, { structured_output: undefined, result: 'no json here' })
      ], { jsonSchema: SIMPLE_SCHEMA });
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.cause).toBeInstanceOf(StructuredOutputExtractionError);
      expect(thrown.refusalFallbackModel).toBe('claude-opus-5');
    });

    test('the pinned model under a [1m] or dated suffix is the same model, so the result returns', async () => {
      for (const model of ['claude-opus-5-6', 'claude-opus-5-6[1m]', 'claude-opus-5-6-20260901']) {
        const { thrown, value, events } = await run([refusedFrame('bio'), answerFrame(model), cleanFinish({ [model]: {} })], { jsonSchema: SIMPLE_SCHEMA });
        expect(thrown).toBeUndefined();
        expect(value).toEqual({ ok: true });
        expect(events.find((e) => e.type === 'llm_complete').refusalSignal).toEqual({ category: 'bio', explanation: 'This request may relate to biological harm.' });
      }
    });

    test('a helper model in modelUsage beside a pinned-model answer is not a fallback, so the result returns', async () => {
      const { thrown, value } = await run([
        refusedFrame('bio'),
        answerFrame('claude-opus-5-6'),
        cleanFinish({ 'claude-opus-5-6': {}, 'claude-haiku-4-5': {} })
      ], { jsonSchema: SIMPLE_SCHEMA });
      expect(thrown).toBeUndefined();
      expect(value).toEqual({ ok: true });
    });

    // Without a refusal signal the same result is a model substitution, not a declined
    // request: 'sdkQueryImpl model substitution' below.
    test('with no refusal signal, an answer written by another model is a model substitution, not a refusal', async () => {
      const { thrown, value } = await run([answerFrame('claude-opus-4-8'), cleanFinish({ 'claude-opus-4-8': {} })], { jsonSchema: SIMPLE_SCHEMA });
      expect(value).toBeUndefined();
      expect(thrown).not.toBeInstanceOf(SdkRefusalError);
      expect(thrown.name).toBe('SdkModelSubstitutionError');
    });
  });

  // Integrator ruling 2026-09-25: a declined request is never answered by another model.
  // The CLI's own fallback routes are off (CLAUDE_CODE_DISABLE_REFUSAL_FALLBACK); one that
  // runs anyway on the main thread is a declined request.
  describe('a CLI fallback on the main thread is a declined request', () => {
    async function runStream(gen, opts = {}) {
      const events = [];
      setMockQuery(gen);
      let thrown;
      let value;
      try {
        value = await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'refusal-test', onProgress: (m) => events.push(m), ...opts });
      } catch (e) { thrown = e; }
      return { events, thrown, value };
    }
    const notice = (extra = {}) => ({
      type: 'system', subtype: 'model_refusal_fallback', trigger: 'refusal', direction: 'retry', scope: 'session',
      original_model: 'claude-opus-5-6', fallback_model: 'claude-opus-5', api_refusal_category: 'bio', content: 'retried', ...extra
    });
    const fallbackFrame = (model = 'claude-opus-5') => ({
      type: 'assistant', parent_tool_use_id: null, supersedes: ['u-refused'],
      message: { model, content: [{ type: 'text', text: 'ok' }], stop_reason: null }
    });

    test('the fallback notice throws at once, naming the category and the fallback model', async () => {
      let readPastNotice = false;
      const { thrown, value, events } = await runStream(() => (async function* () {
        yield refusedFrame('bio');
        yield notice();
        readPastNotice = true;
        yield fallbackFrame();
        yield { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok' };
      })());

      expect(value).toBeUndefined();
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.message).toMatch(/category: bio/);
      expect(thrown.message).toMatch(/claude-opus-5-6 declined the request/);
      expect(thrown.message).toMatch(/retried it on claude-opus-5;/);
      expect(thrown.refusalCategory).toBe('bio');
      expect(thrown.refusalFallbackModel).toBe('claude-opus-5');
      expect(isTransientError(thrown)).toBe(false);
      expect(readPastNotice).toBe(false);   // nothing of the fallback's output is read

      const errEvents = events.filter((e) => e.type === 'llm_error');
      expect(errEvents).toHaveLength(1);
      expect(errEvents[0].errorName).toBe('SdkRefusalError');
      expect(errEvents[0].refusal).toEqual({ category: 'bio', explanation: 'This request may relate to biological harm.' });
      expect(errEvents[0].refusalFallback).toEqual({ originalModel: 'claude-opus-5-6', fallbackModel: 'claude-opus-5', category: 'bio', scope: 'session' });
      expect(events.filter((e) => e.type === 'llm_complete')).toHaveLength(0);
    });

    test('a notice with no scope (an older CLI; the types say to read it as session) is declined too', async () => {
      const { thrown } = await runStream(() => makeAsyncIterable([
        refusedFrame('cyber'),
        notice({ scope: undefined, fallback_model: 'claude-opus-4-8', api_refusal_category: 'cyber' }),
        { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok' }
      ]));
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.refusalFallbackModel).toBe('claude-opus-4-8');
      expect(thrown.message).toMatch(/category: cyber/);
    });

    test('a frame that supersedes the refused frames is the fallback leg, declined before its notice arrives', async () => {
      const { thrown, events } = await runStream(() => makeAsyncIterable([
        refusedFrame('cyber'),
        fallbackFrame('claude-opus-4-8'),
        notice({ fallback_model: 'claude-opus-4-8', api_refusal_category: 'cyber' }),
        { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok' }
      ]));
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.refusalCategory).toBe('cyber');
      expect(thrown.refusalFallbackModel).toBe('claude-opus-4-8');
      const err = events.find((e) => e.type === 'llm_error');
      expect(err.refusalFallback).toEqual({ originalModel: 'claude-opus-5-6', fallbackModel: 'claude-opus-4-8', category: 'cyber', scope: null });
    });

    test('a frame that supersedes an unreadable tool call, on the same model with no refusal, is the answer: the call returns it (SDK 0.3.323)', async () => {
      const { thrown, value, events } = await runStream(() => makeAsyncIterable([
        { type: 'assistant', uuid: 'u-unreadable', parent_tool_use_id: null, message: { model: 'claude-opus-5-6', content: [], stop_reason: 'tool_use' } },
        { type: 'assistant', parent_tool_use_id: null, supersedes: ['u-unreadable'], message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' } },
        { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok' }
      ]));
      expect(thrown).toBeUndefined();
      expect(value).toBe('ok');
      expect(events.some((e) => e.type === 'llm_error')).toBe(false);
    });

    test('a local fallback (a subagent\'s) is recorded, and the call returns', async () => {
      const { thrown, value, events } = await runStream(() => makeAsyncIterable([
        notice({ scope: 'local', api_refusal_category: 'cyber', fallback_model: 'claude-opus-4-8' }),
        { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok' }
      ]));
      expect(thrown).toBeUndefined();
      expect(value).toBe('ok');
      expect(events.find((e) => e.type === 'llm_complete').refusalFallback)
        .toEqual({ originalModel: 'claude-opus-5-6', fallbackModel: 'claude-opus-4-8', category: 'cyber', scope: 'local' });
    });

    // A local fallback runs inside a subagent: its frames carry a parent_tool_use_id and are
    // not the call's answer, so its model in modelUsage is recorded, not judged (pipeline
    // calls run no subagents). A local fallback frame without a parent id would be the
    // call's own, and is judged: the next test.
    test('a local fallback whose model shows only in modelUsage is recorded, and the call returns', async () => {
      const { thrown, value, events } = await runStream(() => makeAsyncIterable([
        notice({ scope: 'local', api_refusal_category: 'cyber', fallback_model: 'claude-opus-4-8' }),
        { type: 'assistant', parent_tool_use_id: 'toolu_sub', message: { model: 'claude-opus-4-8', content: [], stop_reason: 'end_turn' } },
        { type: 'assistant', parent_tool_use_id: null, message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' } },
        { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok', modelUsage: { 'claude-opus-5-6': {}, 'claude-opus-4-8': {} } }
      ]));
      expect(thrown).toBeUndefined();
      expect(value).toBe('ok');
      const complete = events.find((e) => e.type === 'llm_complete');
      expect(complete.servedModels).toEqual(['claude-opus-5-6', 'claude-opus-4-8']);
      expect(complete.refusalFallback).toEqual({ originalModel: 'claude-opus-5-6', fallbackModel: 'claude-opus-4-8', category: 'cyber', scope: 'local' });
    });

    test('a fallback model on the call\'s own frame fails the call as a model substitution', async () => {
      const { thrown, value, events } = await runStream(() => makeAsyncIterable([
        notice({ scope: 'local', api_refusal_category: 'cyber', fallback_model: 'claude-opus-4-8' }),
        { type: 'assistant', parent_tool_use_id: null, message: { model: 'claude-opus-4-8', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' } },
        { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', result: 'ok', modelUsage: { 'claude-opus-5-6': {}, 'claude-opus-4-8': {} } }
      ]));
      expect(value).toBeUndefined();
      expect(thrown.name).toBe('SdkModelSubstitutionError');
      expect(thrown.substituteModels).toEqual(['claude-opus-4-8']);
      const err = events.find((e) => e.type === 'llm_error');
      expect(err.refusalFallback).toEqual({ originalModel: 'claude-opus-5-6', fallbackModel: 'claude-opus-4-8', category: 'cyber', scope: 'local' });
    });
  });

  test('an ordinary call carries refusalFallback and refusalSignal as null on llm_complete', async () => {
    const { events } = await run([{ type: 'result', subtype: 'success', stop_reason: 'end_turn', result: 'ok' }]);
    const complete = events.find((e) => e.type === 'llm_complete');
    expect(complete.refusalFallback).toBeNull();
    expect(complete.refusalSignal).toBeNull();
  });

  // A failure that reaches the catch after a refusal signal is named as the refusal,
  // with the failure kept as its cause.
  describe('the catch names a failure that follows a refusal signal', () => {
    const { isSdkTimeoutError } = require('../client');

    async function runStream(gen, opts = {}) {
      const events = [];
      setMockQuery(gen);
      let thrown;
      try {
        await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'refusal-test', onProgress: (m) => events.push(m), ...opts });
      } catch (e) { thrown = e; }
      return { events, thrown };
    }

    test('an iterator throw after a refusal signal is the refusal, with the throw as its cause', async () => {
      const reset = new Error('read ECONNRESET');
      reset.code = 'ECONNRESET';
      expect(isTransientError(reset)).toBe(true);   // on its own, retried

      const { thrown, events } = await runStream(() => (async function* () {
        yield refusedFrame('bio');
        throw reset;
      })());

      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.message).toMatch(/category: bio/);
      expect(thrown.cause).toBe(reset);
      expect(isTransientError(thrown)).toBe(false);
      const errEvents = events.filter((e) => e.type === 'llm_error');
      expect(errEvents).toHaveLength(1);
      expect(errEvents[0].errorName).toBe('SdkRefusalError');
      expect(errEvents[0].error).toBe(thrown.message);
      expect(errEvents[0].refusal).toEqual({ category: 'bio', explanation: 'This request may relate to biological harm.' });
    });

    test('an idle abort after a refusal signal is the refusal, not a transient SDK timeout', async () => {
      const { thrown, events } = await runStream(({ options }) => (async function* () {
        yield refusedFrame('cyber');
        await new Promise((resolve) => options.abortController.signal.addEventListener('abort', resolve, { once: true }));
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      })(), { timeoutMs: 20 });

      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.message).toMatch(/category: cyber/);
      expect(isSdkTimeoutError(thrown)).toBe(false);
      expect(isTransientError(thrown)).toBe(false);
      expect(thrown.cause.message).toMatch(/^SDK timeout after .* with no streamed activity/);
      const errEvents = events.filter((e) => e.type === 'llm_error');
      expect(errEvents).toHaveLength(1);
      expect(errEvents[0].errorName).toBe('SdkRefusalError');
    });

    test('a stream that ends after a refusal signal with no result is the refusal', async () => {
      const { thrown } = await runStream(() => makeAsyncIterable([refusedFrame('bio')]));
      expect(thrown).toBeInstanceOf(SdkRefusalError);
      expect(thrown.cause.message).toMatch(/No result received/);
    });

    test('with no refusal signal the same failures keep their old errors', async () => {
      const { thrown } = await runStream(() => makeAsyncIterable([{ type: 'assistant', parent_tool_use_id: null, message: { content: [], stop_reason: null } }]));
      expect(thrown).not.toBeInstanceOf(SdkRefusalError);
      expect(thrown.message).toMatch(/No result received/);
    });
  });

  test('the catch keeps the refusal (sdkSubtype preserved) and does not emit a second llm_error', async () => {
    const { thrown, events } = await run([refusedResult()]);
    expect(refusalOf(thrown)).toEqual({ category: null, explanation: null });
    expect(events.filter((e) => e.type === 'llm_error')).toHaveLength(1);
  });
});

// Round 3 ruling (integrator, 2026-09-25), corrected 2026-09-26: a model that wrote part of
// the answer (the call's own assistant frames) and is not the one the call resolved to
// fails the call, refusal signal or not. The first version judged the result's modelUsage,
// which also lists the CLI's own helper requests, and threw away a correct Sonnet answer
// on a live session; modelUsage is now recorded (servedModels), not judged.
describe('sdkQueryImpl model substitution (round 3 ruling, judged on the answer\'s frames)', () => {
  const { isTransientError } = require('../retry');
  const { SdkModelSubstitutionError } = require('../model-substitution');
  const { SdkRefusalError } = require('../refusal');
  afterEach(() => clearMockQuery());

  const finish = (modelUsage, extra = {}) => ({
    type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn',
    result: '{"ok":true}', structured_output: { ok: true }, duration_api_ms: 1200, ...(modelUsage && { modelUsage }), ...extra
  });
  const frame = (model, extra = {}) => ({
    type: 'assistant', parent_tool_use_id: null,
    message: { model, content: [{ type: 'text', text: 'ok' }], stop_reason: 'tool_use' }, ...extra
  });

  async function run(messages, opts = {}) {
    const events = [];
    setMockQuery(() => makeAsyncIterable(messages));
    let thrown;
    let value;
    try {
      value = await sdkQueryImpl({ prompt: 'test', model: 'opus', label: 'substitution-test', onProgress: (m) => events.push(m), ...opts });
    } catch (e) { thrown = e; }
    return { events, thrown, value };
  }

  // The likeliest substitute since 2026-12-22: the model before the pinned one.
  test('Opus 5.5 answering a call pinned to Opus 5.6 is a substitution', async () => {
    const { thrown } = await run([frame('claude-opus-5-5'), finish({ 'claude-opus-5-5': {} })], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeInstanceOf(SdkModelSubstitutionError);
    expect(thrown.message).toMatch(/requested claude-opus-5-6, served by claude-opus-5-5/);
    expect(isTransientError(thrown)).toBe(false);
  });

  // The live case, 2026-09-26 (session 092626, the session-report parse): every frame of the
  // answer was Sonnet's; the CLI's own Haiku helper showed only in modelUsage.
  test('a helper model in modelUsage beside a pinned-model answer returns the answer and records both', async () => {
    const { thrown, value, events } = await run([
      frame('claude-sonnet-5-6'),
      frame('claude-sonnet-5-6', { message: { model: 'claude-sonnet-5-6', content: [{ type: 'text', text: 'done' }], stop_reason: 'end_turn' } }),
      finish({ 'claude-haiku-4-5': {}, 'claude-sonnet-5-6': {} })
    ], { model: 'sonnet', jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeUndefined();
    expect(value).toEqual({ ok: true });
    const complete = events.find((e) => e.type === 'llm_complete');
    expect(complete.servedModels).toEqual(['claude-haiku-4-5', 'claude-sonnet-5-6']);
    expect(events.filter((e) => e.type === 'llm_error')).toHaveLength(0);
  });

  test('a schema-valid answer written by another model throws, naming the requested and the writing model', async () => {
    const { thrown, value, events } = await run([frame('claude-opus-4-8'), finish({ 'claude-opus-4-8': {} })], { jsonSchema: SIMPLE_SCHEMA });

    expect(value).toBeUndefined();
    expect(thrown).toBeInstanceOf(SdkModelSubstitutionError);
    expect(thrown).not.toBeInstanceOf(SdkRefusalError);
    expect(thrown.message).toBe('SDK model substitution: requested claude-opus-5-6, served by claude-opus-4-8 - substitution-test; the result is not used');
    expect(thrown.requestedModel).toBe('claude-opus-5-6');
    expect(thrown.servedModels).toEqual(['claude-opus-4-8']);
    expect(thrown.substituteModels).toEqual(['claude-opus-4-8']);
    expect(thrown.sdkSubtype).toBe('model_substitution');
    expect(thrown.cause).toBeUndefined();
    expect(isTransientError(thrown)).toBe(false);

    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].errorName).toBe('SdkModelSubstitutionError');
    expect(errEvents[0].error).toBe(thrown.message);
    expect(errEvents[0].servedModels).toEqual(['claude-opus-4-8']);   // the result's modelUsage, recorded
    expect(errEvents[0].answerModels).toEqual(['claude-opus-4-8']);   // the frames that were judged
    expect(errEvents[0].durationApiMs).toBe(1200);   // the result's envelope rides along
    expect(errEvents[0].schemaErrors).toBeNull();
    expect(errEvents[0].refusal).toBeUndefined();
    expect(events.filter((e) => e.type === 'llm_complete')).toHaveLength(0);
  });

  test('a text call written by another model throws too', async () => {
    const { thrown, value } = await run([frame('claude-sonnet-5-6'), finish({ 'claude-sonnet-5-6': {} }, { structured_output: undefined, result: 'plain text' })], { model: 'haiku' });
    expect(value).toBeUndefined();
    expect(thrown).toBeInstanceOf(SdkModelSubstitutionError);
    expect(thrown.message).toMatch(/requested claude-haiku-5-5, served by claude-sonnet-5-6/);
  });

  test('an answer whose frames name the pinned model and another: both are named, the substitute singled out', async () => {
    const { thrown, events } = await run([
      frame('claude-opus-5-6'),
      frame('claude-haiku-4-5'),
      finish({ 'claude-opus-5-6[1m]': { canonicalModel: 'claude-opus-5-6' }, 'claude-haiku-4-5': {} })
    ], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeInstanceOf(SdkModelSubstitutionError);
    expect(thrown.message).toMatch(/requested claude-opus-5-6, served by claude-opus-5-6, claude-haiku-4-5/);
    expect(thrown.substituteModels).toEqual(['claude-haiku-4-5']);
    expect(events.find((e) => e.type === 'llm_error').answerModels).toEqual(['claude-opus-5-6', 'claude-haiku-4-5']);
  });

  test('a subagent frame (parent_tool_use_id set) is not the call\'s answer and is not judged', async () => {
    const { thrown, value } = await run([
      frame('claude-haiku-4-5', { parent_tool_use_id: 'toolu_sub' }),
      frame('claude-opus-5-6'),
      finish({ 'claude-opus-5-6': {}, 'claude-haiku-4-5': {} })
    ], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeUndefined();
    expect(value).toEqual({ ok: true });
  });

  test('a schema failure written by another model is the substitution, with the schema failure as its cause', async () => {
    const { thrown, events } = await run([frame('claude-opus-4-8'), finish({ 'claude-opus-4-8': {} }, { structured_output: undefined, result: '{"ok":"yes"}' })], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeInstanceOf(SdkModelSubstitutionError);
    expect(thrown.cause).toBeInstanceOf(StructuredOutputExtractionError);
    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].schemaErrors).toEqual(thrown.cause.schemaErrors);
  });

  test('the pinned model under a [1m] or dated suffix is the same model, so the result returns', async () => {
    for (const model of ['claude-opus-5-6', 'claude-opus-5-6[1m]', 'claude-opus-5-6-20260901']) {
      const { thrown, value } = await run([frame(model), finish({ [model]: {} })], { jsonSchema: SIMPLE_SCHEMA });
      expect(thrown).toBeUndefined();
      expect(value).toEqual({ ok: true });
    }
  });

  test('a call with no frame naming a model has nothing to judge, so it returns (round 2 ruling)', async () => {
    const { thrown, value, events } = await run([finish(undefined)], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeUndefined();
    expect(value).toEqual({ ok: true });
    expect(events.find((e) => e.type === 'llm_complete').servedModels).toBeNull();
  });

  test('modelUsage alone never fails a call: another model there with no frame of the answer is recorded', async () => {
    const { thrown, value, events } = await run([finish({ 'claude-opus-4-8': {} })], { jsonSchema: SIMPLE_SCHEMA });
    expect(thrown).toBeUndefined();
    expect(value).toEqual({ ok: true });
    expect(events.find((e) => e.type === 'llm_complete').servedModels).toEqual(['claude-opus-4-8']);
  });

  test('without onProgress the call still throws the substitution', async () => {
    setMockQuery(() => makeAsyncIterable([frame('claude-opus-4-8'), finish({ 'claude-opus-4-8': {} })]));
    await expect(sdkQueryImpl({ prompt: 'test', model: 'opus', jsonSchema: SIMPLE_SCHEMA }))
      .rejects.toBeInstanceOf(SdkModelSubstitutionError);
  });
});

describe('sanitizeSchemaForSdk (#277 channel-skip guardrail)', () => {
  const { sanitizeSchemaForSdk } = require('../client');

  it('strips ONLY format, recursively, and keeps safe keywords', () => {
    const original = {
      $id: 'x', $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object', additionalProperties: false,
      properties: {
        ts: { type: 'string', format: 'date-time', minLength: 1 },
        nested: { type: 'array', minItems: 1, items: { type: 'string', format: 'email', maxLength: 99 } },
        choice: { oneOf: [{ type: 'string' }, { type: 'number' }] }
      }
    };
    const out = sanitizeSchemaForSdk(original);
    expect(out.properties.ts.format).toBeUndefined();
    expect(out.properties.nested.items.format).toBeUndefined();
    expect(out.properties.ts.minLength).toBe(1);
    expect(out.properties.nested.minItems).toBe(1);
    expect(out.properties.nested.items.maxLength).toBe(99);
    expect(out.properties.choice.oneOf).toHaveLength(2);
    expect(out.additionalProperties).toBe(false);
    expect(out.$id).toBeUndefined();
    expect(out.$schema).toBeUndefined();
    expect(original.properties.ts.format).toBe('date-time'); // original not mutated
    expect(original.$id).toBe('x');
  });

  it('memoizes: same original -> same sanitized object (stable identity)', () => {
    const original = { $id: 'memo', type: 'object', properties: { ts: { type: 'string', format: 'date-time' } } };
    expect(sanitizeSchemaForSdk(original)).toBe(sanitizeSchemaForSdk(original));
  });

  it('preserves a DATA property named "format" while stripping the format keyword', () => {
    const original = { type: 'object', properties: { format: { type: 'string', format: 'date-time' } } };
    const out = sanitizeSchemaForSdk(original);
    expect(out.properties.format).toBeDefined();          // data property survives
    expect(out.properties.format.type).toBe('string');
    expect(out.properties.format.format).toBeUndefined();  // inner format KEYWORD stripped
  });
});

describe('sdkQueryImpl callId (spec 2026-09-19 §3.1)', () => {
  afterEach(() => clearMockQuery());

  async function capture() {
    const events = [];
    setMockQuery(() => makeAsyncIterable([
      { type: 'system', subtype: 'init', model: 'claude-haiku-4-5', tools: [] },
      { type: 'result', subtype: 'success', result: 'ok' }
    ]));
    await sdkQueryImpl({ prompt: 'x', model: 'haiku', onProgress: (e) => events.push(e) });
    return events;
  }

  test('every progress message of one call carries the same non-empty callId', async () => {
    const events = await capture();
    const types = events.map((e) => e.type);
    expect(types).toEqual(expect.arrayContaining(['llm_start', 'system', 'llm_complete']));
    const ids = new Set(events.map((e) => e.callId));
    expect(ids.size).toBe(1);
    expect([...ids][0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  test('two calls get different callIds', async () => {
    const first = (await capture())[0].callId;
    const second = (await capture())[0].callId;
    expect(first).not.toBe(second);
  });
});

describe('sdkQueryImpl closes the record on every failure path (fix round 1)', () => {
  afterEach(() => clearMockQuery());

  /**
   * Every throw out of sdkQueryImpl must be preceded by exactly one llm_error, so the
   * per-call log's prompt-only file gets an outcome and its in-flight entry (which
   * holds the full prompt) is freed. Only two sites emitted one before this fix.
   */
  async function runAndCollect(mockImpl, opts = {}) {
    const events = [];
    setMockQuery(mockImpl);
    let thrown;
    try {
      await sdkQueryImpl({ prompt: 'test', model: 'haiku', label: 'err-test', onProgress: (m) => events.push(m), ...opts });
    } catch (e) { thrown = e; }
    expect(thrown).toBeDefined();
    const errEvents = events.filter((e) => e.type === 'llm_error');
    expect(events.filter((e) => e.type === 'llm_complete')).toHaveLength(0);
    return { events, errEvents, thrown };
  }

  test('an idle/stall abort emits one llm_error carrying the thrown timeout message', async () => {
    const { events, errEvents, thrown } = await runAndCollect(
      ({ options }) => (async function* () {
        await new Promise((resolve) => options.abortController.signal.addEventListener('abort', resolve, { once: true }));
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      })(),
      { timeoutMs: 20 }
    );

    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].error).toBe(thrown.message);
    expect(errEvents[0].error).toMatch(/^SDK timeout after/);
    expect(typeof errEvents[0].elapsed).toBe('number');
    expect(errEvents[0].callId).toBe(events[0].callId);   // pairs with the llm_start file
  });

  test('error_max_budget_usd emits one llm_error', async () => {
    const { errEvents, thrown } = await runAndCollect(() => makeAsyncIterable([
      { type: 'result', subtype: 'error_max_budget_usd', total_cost_usd: 5.5, errors: [] }
    ]));

    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].error).toBe(thrown.message);
    expect(errEvents[0].error).toMatch(/error_max_budget_usd/);
    expect(errEvents[0].errorName).toBe('Error');
  });

  test('a generic error result emits one llm_error', async () => {
    const { errEvents, thrown } = await runAndCollect(() => makeAsyncIterable([
      { type: 'result', subtype: 'error_during_execution', errors: ['overloaded_error'] }
    ]));

    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].error).toBe(thrown.message);
    expect(errEvents[0].error).toMatch(/overloaded_error/);
  });

  test('a stream that ends with no result emits one llm_error', async () => {
    const { errEvents, thrown } = await runAndCollect(() => makeAsyncIterable([
      { type: 'system', subtype: 'init', model: 'claude-haiku-4-5', tools: [] }
    ]));

    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].error).toBe(thrown.message);
    expect(errEvents[0].error).toMatch(/No result received/);
  });

  test('an iterator that throws emits one llm_error naming the error', async () => {
    const { errEvents, thrown } = await runAndCollect(() => (async function* () {
      throw new TypeError('socket exploded');
    })());

    expect(errEvents).toHaveLength(1);
    expect(errEvents[0].error).toBe(thrown.message);
    expect(errEvents[0].errorName).toBe('TypeError');
  });

  test('the two in-loop emitters are not double-counted by the catch', async () => {
    const isError = await runAndCollect(() => makeAsyncIterable([
      { type: 'result', subtype: 'success', is_error: true, api_error_status: 529, result: 'API Error: 529 overloaded' }
    ]));
    expect(isError.errEvents).toHaveLength(1);
    expect(isError.errEvents[0].apiErrorStatus).toBe(529);   // still the in-loop envelope, not the catch's

    const extraction = await runAndCollect(
      () => makeAsyncIterable([{ type: 'result', subtype: 'success', result: 'no json here' }]),
      { jsonSchema: SIMPLE_SCHEMA }
    );
    expect(extraction.thrown).toBeInstanceOf(StructuredOutputExtractionError);
    expect(extraction.errEvents).toHaveLength(1);
    expect(extraction.errEvents[0].structuredOutputPresent).toBe(false);
  });
});
