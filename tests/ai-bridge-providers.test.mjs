import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, dispatch, discover } from '../ai-bridge/providers.mjs';

// Contract fixtures only. No binding, network, private model or live credential.
const env = { GATEWAY_ACCOUNT_ID: 'a'.repeat(32), GATEWAY_RUN_TOKEN: 'test-only-'.repeat(3) };
const base = 'https://gateway.ai.cloudflare.com/v1/' + env.GATEWAY_ACCOUNT_ID + '/veyrost-ai-gateway/';
const signal = new AbortController().signal;
const models = {
  gemini: ['google-ai-studio/v1beta/models/test:generateContent', 'google-ai-studio/v1beta/models'],
  groq: ['groq/chat/completions', 'groq/models'],
  openrouter: ['openrouter/chat/completions', 'openrouter/models/user'],
  gonka: ['custom-gonka/chat/completions', 'custom-gonka/models'],
  zai: ['custom-zai/chat/completions', null],
  deepseek: ['deepseek/chat/completions', 'deepseek/models']
};
const groq = { provider: 'groq', id: 'test' };
const router = { provider: 'openrouter', id: 'lab/test:free', upstream: 'example' };
const workers = { provider: 'workers', id: '@cf/lab/test' };
const usage = { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 };
const expected = { text: 'OK', status: 200, usage: { input: 2, output: 1, total: 3 } };
const chat = (model = groq) => ({
  model: model.id, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'OK' } }],
  usage: { ...usage, cost: 0 }
});
const run = (fetcher, model = groq, runtime = env) => dispatch(runtime, model, 'ping', 4, signal, fetcher);

for (const [provider, [completion, catalog]] of Object.entries(models)) {
  test(provider + ' uses pinned Gateway route, normalized text and usage', async () => {
    const model = provider === 'openrouter' ? router : { provider, id: 'test' };
    const result = await run((url, options) => {
      assert.equal(url, base + completion);
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.signal, signal);
      assert.deepEqual(options.headers, {
        'content-type': 'application/json',
        'cf-aig-authorization': 'Bearer ' + env.GATEWAY_RUN_TOKEN,
        'cf-aig-byok-alias': 'default',
        'cf-aig-no-wholesale': 'true',
        'cf-aig-collect-log': 'false',
        'cf-aig-skip-cache': 'true'
      });
      const body = JSON.parse(options.body);
      if (provider === 'gemini') {
        assert.deepEqual(body, {
          contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
          generationConfig: { maxOutputTokens: 4, candidateCount: 1 }
        });
        return Response.json({
          modelVersion: model.id, candidates: [{ finishReason: 'STOP', content: {
            role: 'model', parts: [{ thought: true, text: 'private' }, { text: 'O' }, { text: 'K' }]
          } }],
          usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 1, totalTokenCount: 3 }
        });
      }
      const expectedBody = {
        model: model.id, messages: [{ role: 'user', content: 'ping' }], stream: false,
        [provider === 'groq' ? 'max_completion_tokens' : 'max_tokens']: 4
      };
      if (provider === 'openrouter') expectedBody.provider = {
        only: ['example'], allow_fallbacks: false, require_parameters: true,
        data_collection: 'deny', zdr: true, max_price: { prompt: '0', completion: '0', request: '0' }
      };
      assert.deepEqual(body, expectedBody);
      return Response.json(chat(model));
    }, model);
    assert.deepEqual(result, expected);
  });

  test(provider + ' returns bounded catalog IDs only, or explicitly refuses unsupported discovery', async () => {
    let calls = 0;
    const result = discover(env, provider, signal, (url, options) => {
      calls++;
      assert.equal(url, base + catalog);
      assert.equal(options.method, 'GET');
      assert.equal(options.body, undefined);
      assert.equal(options.redirect, 'manual');
      if (provider === 'gemini') return Response.json({
        models: [{ name: 'models/test', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }],
        nextPageToken: 'untrusted'
      });
      const id = provider === 'openrouter' ? router.id : 'test';
      return Response.json({ data: [{ id }, { id: '../bad' }, { id },
        { id: env.GATEWAY_RUN_TOKEN }], next: 'untrusted' });
    });
    if (catalog) assert.deepEqual(await result, [provider === 'openrouter' ? router.id : 'test']);
    else await assert.rejects(result, { code: 'discovery_unsupported' });
    assert.equal(calls, catalog ? 1 : 0);
  });
}

test('Workers uses only the native binding for search and inference', async () => {
  assert.deepEqual(PROVIDERS, [...Object.keys(models), 'workers']);
  const runtime = { AI: {
    models: () => [{ name: workers.id }, { name: 'untrusted' }],
    run(id, body, options) {
      assert.equal(id, workers.id);
      assert.deepEqual(body, { messages: [{ role: 'user', content: 'ping' }], max_tokens: 4, stream: false });
      assert.equal(options.signal, signal);
      assert.equal(options.returnRawResponse, true);
      return Response.json({ response: 'OK', usage });
    }
  } };
  assert.deepEqual(await discover(runtime, 'workers', signal, assert.fail), [workers.id]);
  assert.deepEqual(await run(assert.fail, workers, runtime), expected);
  await assert.rejects(run(assert.fail, workers), { code: 'missing_binding' });
});

test('no dispatch on malformed path, missing provider pin or bad binding', async () => {
  let calls = 0;
  const upstream = () => { calls++; };
  for (const id of ['https://other.invalid', '../a', 'a%2Fb', 'test?a=b', 'test#suffix', 'test\r\nbad']) {
    await assert.rejects(run(upstream, { provider: 'gemini', id }), { code: 'invalid_model' });
  }
  for (const model of [{ ...router, upstream: null }, { ...router, id: 'lab/paid' }]) {
    await assert.rejects(run(upstream, model), { code: 'invalid_model' });
  }
  for (const runtime of [{}, { ...env, GATEWAY_RUN_TOKEN: 'bad\n' }, { ...env, GATEWAY_ACCOUNT_ID: 'other' }]) {
    await assert.rejects(run(upstream, groq, runtime), { code: 'missing_binding' });
  }
  await assert.rejects(run(upstream, { provider: 'constructor', id: 'test' }), { code: 'unknown_provider' });
  assert.equal(calls, 0);
});

test('HTTP failures, redirects and transport errors are sanitized and not retried', async () => {
  let calls = 0;
  const statuses = { 302: 'invalid_response', 401: 'authentication_failed', 402: 'cost_mismatch',
    403: 'authentication_failed', 429: 'rate_limited', 500: 'unreachable', 504: 'timeout' };
  for (const [value, code] of Object.entries(statuses)) {
    const status = Number(value);
    await assert.rejects(run(() => {
      calls++;
      return new Response(env.GATEWAY_RUN_TOKEN, { status, headers: { location: 'https://other.invalid' } });
    }), { status, code, message: code });
  }
  assert.equal(calls, Object.keys(statuses).length);
  await assert.rejects(run(() => { throw Error(env.GATEWAY_RUN_TOKEN); }), { message: 'unreachable' });
});

test('missing usage is unknown, malformed model output, mismatched cost and tool calls fail closed', async () => {
  const result = await run(() => Response.json({ ...chat(), usage: undefined }));
  assert.deepEqual(result.usage, { input: null, output: null, total: null });
  for (const data of [{ ...chat(), model: 'wrong' }, { ...chat(), usage: { prompt_tokens: -1 } },
    { ...chat(), usage: { completion_tokens: 5 } }, { ...chat(), error: { message: 'unsafe' } },
    { ...chat(), choices: [{ ...chat().choices[0], message: { role: 'assistant', tool_calls: [], content: 'X' } }] },
    { ...chat(), choices: [{ ...chat().choices[0], message: { role: 'assistant', content: env.GATEWAY_RUN_TOKEN } }] },
    { ...chat(), padding: 'x'.repeat(65536) }]) {
    await assert.rejects(run(() => Response.json(data)), { code: 'invalid_response', status: 200 });
  }
  for (const cost of [undefined, '0', 0.1]) {
    await assert.rejects(run(() => Response.json({ ...chat(router), usage: { cost } }), router),
      { code: 'cost_mismatch', status: 200 });
  }
});

test('abort before dispatch, timeout while receiving and unexpected streams release resources', async () => {
  let discarded = 0;
  const stream = () => new ReadableStream({ cancel() { discarded++; } });
  await assert.rejects(run(() => new Response(stream(), { headers: { 'content-type': 'text/event-stream' } })),
    { code: 'invalid_response' });
  const controller = new AbortController();
  const result = dispatch(env, groq, 'ping', 4, controller.signal,
    () => new Response(stream(), { headers: { 'content-type': 'application/json' } }));
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new DOMException('expired', 'TimeoutError'));
  await assert.rejects(result, { code: 'timeout' });
  assert.equal(discarded, 2);
  let calls = 0;
  await assert.rejects(dispatch(env, groq, 'ping', 4, AbortSignal.abort(), () => calls++), { code: 'cancelled' });
  assert.equal(calls, 0);
});
