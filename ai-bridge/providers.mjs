import { readJson } from './io.mjs';

// Paths belong to the existing authenticated Gateway. Custom provider roots
// and API keys live in Gateway configuration, never in the request body.
const routes = {
  gemini: ['google-ai-studio/v1beta/models', 'google-ai-studio/v1beta/models'],
  groq: ['groq/chat/completions', 'groq/models'],
  openrouter: ['openrouter/chat/completions', 'openrouter/models/user'],
  gonka: ['custom-gonka/chat/completions', 'custom-gonka/models'],
  zai: ['custom-zai/chat/completions', null],
  deepseek: ['deepseek/chat/completions', 'deepseek/models'],
  workers: null
};
export const PROVIDERS = Object.freeze(Object.keys(routes));

function fail(code, status = null) {
  throw Object.assign(new Error(code), { code, status });
}

export function validId(provider, id) {
  if (!PROVIDERS.includes(provider) || typeof id !== 'string' || id.length > 150 || id.includes('..')) return false;
  if (provider === 'gemini') return /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id);
  if (provider === 'workers') return /^@cf\/[a-z0-9_-]+\/[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id);
  if (provider === 'openrouter' && (!id.endsWith(':free') || !id.includes('/'))) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9][a-zA-Z0-9_.-]*)?(?::free)?$/.test(id);
}

function cancellation(signal) {
  fail(signal?.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled');
}

// Workers AI model search lacks a signal argument. Bound the wait for it
// too. Never retry an operation whose outcome is unknown.
async function upstream(signal, operation) {
  if (!signal || signal.aborted) cancellation(signal);
  let abort;
  const stopped = new Promise((_, reject) => {
    abort = () => reject(new Error('aborted'));
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([operation(), stopped]);
  } catch {
    if (signal.aborted) cancellation(signal);
    fail('unreachable');
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

function discard(response) {
  response.body?.cancel().catch(() => {});
}

async function decode(response, signal, maxBytes) {
  if (!(response instanceof Response)) fail('invalid_response');
  const { status } = response;
  if (signal.aborted) {
    discard(response);
    cancellation(signal);
  }
  if (status !== 200 || response.redirected ||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '')) {
    discard(response);
    if (status === 401 || status === 403) fail('authentication_failed', status);
    if (status === 402) fail('cost_mismatch', status);
    if (status === 429) fail('rate_limited', status);
    if (status === 408 || status === 504) fail('timeout', status);
    if (status >= 500) fail('unreachable', status);
    fail('invalid_response', status);
  }
  try {
    const value = await readJson(response, maxBytes, signal);
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        value.error != null || value.success === false || signal.aborted) throw new Error();
    return value;
  } catch {
    if (signal.aborted) cancellation(signal);
    fail('invalid_response', status);
  }
}

async function gateway(env, path, body, signal, fetcher) {
  const account = env.GATEWAY_ACCOUNT_ID;
  const token = env.GATEWAY_RUN_TOKEN;
  if (typeof account !== 'string' || !/^[0-9a-f]{32}$/.test(account) ||
      typeof token !== 'string' || !/^[a-zA-Z0-9._~-]{20,512}$/.test(token)) fail('missing_binding');

  const url = 'https://gateway.ai.cloudflare.com/v1/' + account + '/veyrost-ai-gateway/' + path;
  const response = await upstream(signal, () => fetcher(url, {
    method: body ? 'POST' : 'GET', signal, redirect: 'manual',
    headers: {
      'content-type': 'application/json',
      'cf-aig-authorization': 'Bearer ' + token,
      'cf-aig-byok-alias': 'default',
      'cf-aig-no-wholesale': 'true',
      'cf-aig-collect-log': 'false',
      'cf-aig-skip-cache': 'true'
    },
    body: body ? JSON.stringify(body) : undefined
  }));
  return decode(response, signal, body ? 65536 : 4 * 1024 * 1024);
}

// A bounded catalog page is a list of candidates only. Do not auto-enable
// models, treat an omitted ID as available, or consume provider pagination URLs.
export async function discover(env, provider, signal, fetcher = fetch) {
  if (!PROVIDERS.includes(provider)) fail('unknown_provider');
  let ids;
  if (provider === 'workers') {
    if (typeof env.AI?.models !== 'function') fail('missing_binding');
    const rows = await upstream(signal, () => env.AI.models());
    if (Array.isArray(rows) && rows.length <= 4096) ids = rows.map(row => row?.name);
  } else {
    const path = routes[provider][1];
    if (!path) fail('discovery_unsupported');
    const data = await gateway(env, path, null, signal, fetcher);
    if (provider === 'gemini') {
      if (Array.isArray(data.models)) {
        ids = data.models.filter(row => typeof row?.name === 'string' && row.name.startsWith('models/') &&
          Array.isArray(row.supportedGenerationMethods) && row.supportedGenerationMethods.includes('generateContent'))
          .map(row => row.name.slice('models/'.length));
      }
    } else if (Array.isArray(data.data)) ids = data.data.map(row => row?.id);
  }
  if (!ids || ids.length > 4096) fail('invalid_response', 200);
  return [...new Set(ids.filter(id => validId(provider, id) && (!env.GATEWAY_RUN_TOKEN || !id.includes(env.GATEWAY_RUN_TOKEN))))];
}

function usage(input, output, total) {
  for (const value of [input, output, total]) {
    if (value != null && (!Number.isSafeInteger(value) || value < 0)) fail('invalid_response', 200);
  }
  // Reasoning and cached tokens may make total larger than visible usage.
  if (total != null && total < (input ?? 0) + (output ?? 0)) fail('invalid_response', 200);
  return { input: input ?? null, output: output ?? null, total: total ?? null };
}

function chatPayload(model, messages, limit) {
  const body = { model: model.id, messages, stream: false };
  if (model.provider === 'groq') body.max_completion_tokens = limit;
  else body.max_tokens = limit;
  if (model.provider === 'openrouter') {
    if (typeof model.upstream !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(model.upstream))
      fail('invalid_model');
    body.provider = {
      only: [model.upstream], allow_fallbacks: false, require_parameters: true,
      data_collection: 'deny', zdr: true,
      max_price: { prompt: '0', completion: '0', request: '0' }
    };
  }
  return body;
}

// Called only after the server-side registry has authorized this exact model,
// workload and dispatch and the shared ledger has reserved capacity.
export async function dispatch(env, model, prompt, maxTokens, signal, fetcher = fetch) {
  const { provider, id } = model;
  if (!PROVIDERS.includes(provider)) fail('unknown_provider');
  if (!validId(provider, id)) fail('invalid_model');
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 16384 ||
      !Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 4096) fail('invalid_input');

  const messages = [{ role: 'user', content: prompt }];
  let text, tokens;
  if (provider === 'gemini') {
    const data = await gateway(env, routes.gemini[0] + '/' + id + ':generateContent', {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: maxTokens, candidateCount: 1 }
    }, signal, fetcher);
    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts;
    if (data.modelVersion !== id || !Array.isArray(data.candidates) || data.candidates.length !== 1 ||
        candidate?.finishReason !== 'STOP' || candidate.content?.role !== 'model' ||
        !Array.isArray(parts) || parts.some(part => typeof part?.text !== 'string' || part.functionCall))
      fail('invalid_response', 200);
    text = parts.filter(part => !part.thought).map(part => part.text).join('');
    const u = data.usageMetadata;
    tokens = usage(u?.promptTokenCount, u?.candidatesTokenCount, u?.totalTokenCount);
  } else {
    let data;
    if (provider === 'workers') {
      if (typeof env.AI?.run !== 'function') fail('missing_binding');
      const response = await upstream(signal, () => env.AI.run(id,
        { messages, stream: false, max_tokens: maxTokens }, { signal, returnRawResponse: true }));
      data = await decode(response, signal, 65536);
      if (data.tool_calls || (data.model != null && data.model !== id)) fail('invalid_response', 200);
      text = data.response;
    } else {
      data = await gateway(env, routes[provider][0], chatPayload(model, messages, maxTokens), signal, fetcher);
      if ((provider === 'openrouter' || data.usage?.cost != null) && data.usage?.cost !== 0)
        fail('cost_mismatch', 200);
      const choice = data.choices?.[0];
      const message = choice?.message;
      if (data.model !== id || !Array.isArray(data.choices) || data.choices.length !== 1 ||
          choice?.finish_reason !== 'stop' || message?.role !== 'assistant' ||
          message.tool_calls || message.function_call || message.refusal) fail('invalid_response', 200);
      text = message.content;
    }
    tokens = usage(data.usage?.prompt_tokens, data.usage?.completion_tokens, data.usage?.total_tokens);
  }
  if (typeof text !== 'string' || !text.trim() || tokens.output > maxTokens ||
      (env.GATEWAY_RUN_TOKEN && text.includes(env.GATEWAY_RUN_TOKEN))) fail('invalid_response', 200);
  return { text, usage: tokens, status: 200 };
}
