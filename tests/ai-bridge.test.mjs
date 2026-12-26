import test from 'node:test'
import assert from 'node:assert/strict'
import worker, { createBridge } from '../ai-bridge/worker.mjs'
import { quotaClass } from '../ai-bridge/quota.mjs'
import { bindingPin } from '../ai-bridge/policy.mjs'
import { digest } from '../ai-bridge/io.mjs'
import { createBridgeClient } from '../ai-bridge/client.mjs'

const token = 'a'.repeat(64)
const hash = await digest(token)
const secret = 'synthetic-gateway-credential'
const origin = 'https://bridge.invalid'
const payload = { profile: 'fast', mode: 'smoke' }
const answer = (content = 'VEYROST_OK') => Response.json({
  model: 'test-model', choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage: { prompt_tokens: 8, completion_tokens: 4, total_tokens: 12 }
})
const now = Date.now()
const policy = {
  provider: 'groq', id: 'test-model', enabled: true, available: true,
  price: 'zero', accountVerified: true, hardStop: true, noPaidFallback: true,
  privacy: 'synthetic', verifiedAt: now - 1000, expiresAt: now + 60000,
  requests: 5, tokens: 5000, rpm: 3, inputBound: 512, outputBound: 32,
  inputLimit: 1024, outputLimit: 64, context: 2048, capabilities: ['text'], gatewayVerified: true
}
const deployment = { GATEWAY_ACCOUNT_ID: 'b'.repeat(32), GATEWAY_RUN_TOKEN: secret, AI_POLICY_REVISION: 'isolated' }
policy.bindingPin = await bindingPin(deployment, policy)
policy.templateOverhead = 32
const grant = {
  aud: 'veyrost-ai', tenant: 'alpha', sub: 'service', exp: now + 60000,
  revoked: false, digest: hash, daily: 3, providers: ['groq'],
  scopes: ['read', 'usage', 'diagnostics', 'infer']
}

function setup({ models = [policy], upstream = () => answer(), timeout, history = [] } = {}) {
  let rows = history
  const calls = []
  const env = {
    BRIDGE_ENABLED: 'yes', BRIDGE_GRANT: JSON.stringify(grant), BRIDGE_TOKEN_SHA256: hash,
    ...deployment,
    ENABLED_PROFILES: 'fast,auto,paid,analysis,openrouter'
  }
  const storage = {
    kv: {
      get: k => { assert.equal(k, 'attempts'); return structuredClone(rows) },
      put: (k, v) => { assert.equal(k, 'attempts'); rows = structuredClone(v) }
    },
    transactionSync: fn => fn()
  }
  const ObjectClass = quotaClass(models)
  const object = new ObjectClass({ storage }, env)
  env.QUOTA = {
    idFromName: name => { assert.equal(name, 'global-v1'); return name },
    get: () => ({ fetch: (...args) => object.fetch(new Request(...args)) })
  }
  const handle = createBridge(models, (...args) => {
    calls.push(args)
    return upstream(...args)
  }, timeout)
  const run = (path, body, headers = {}, signal) => handle(new Request(origin + '/v1/' + path, {
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json',
      'idempotency-key': crypto.randomUUID(), ...headers }, method: body ? 'POST' : 'GET',
    body: !body ? undefined : typeof body === 'string' ? body : JSON.stringify(body), signal
  }), env)
  const post = (...args) => run('advice', ...args)
  return { env, calls, run, post, rows: () => rows, handle }
}

test('service, audience, expiry, revocation, scopes and fail-closed bindings', async () => {
  const { run, post, env, calls } = setup()
  for (const authorization of ['', 'Bearer ' + 'b'.repeat(64), 'Bearer bad']) {
    assert.equal((await run('status', null, { authorization })).status, 401)
  }
  for (const patch of [{ exp: now - 1 }, { revoked: true }, { aud: 'other' }, { digest: 'x' }, { delegated: 'true' }]) {
    env.BRIDGE_GRANT = JSON.stringify({ ...grant, ...patch })
    assert.equal((await post(payload)).status, 401)
  }
  env.BRIDGE_GRANT = JSON.stringify({ ...grant, scopes: ['read'] })
  assert.equal((await run('status')).status, 200)
  assert.equal((await run('usage')).status, 403)
  assert.equal((await post(payload)).status, 403)
  env.BRIDGE_GRANT = JSON.stringify(grant)
  delete env.GATEWAY_RUN_TOKEN
  assert.equal((await post(payload)).status, 403)
  delete env.BRIDGE_TOKEN_SHA256
  assert.equal((await post(payload)).status, 503)
  assert.equal(calls.length, 0)
})

test('no paid or arbitrary route, client override, malformed or excessive input', async () => {
  const { run, post, calls } = setup()
  assert.equal((await post({ ...payload, profile: 'paid' })).status, 403)
  for (const patch of [{ profile: 'unknown' }, { model: 'paid' }, { model: 'unknown' },
    { stream: true }, { tools: [] }, { url: 'https://invalid.test' }, { profile: ['fast'] },
    { mode: 'advice', task: 'private data', classification: 'public_or_synthetic' }]) {
    assert.equal((await post({ ...payload, ...patch })).status, 400)
  }
  for (const name of ['cf-aig-authorization', 'origin', 'cookie', 'x-tenant', 'x-model',
    'x-provider', 'idempotency-key', 'content-encoding']) {
    assert.equal((await post(payload, { [name]: 'invalid' })).status, 400)
  }
  assert.equal((await post('{')).status, 400)
  assert.equal((await post('a'.repeat(4097))).status, 413)
  assert.equal((await run('advice?model=other', payload)).status, 404)
  assert.equal((await post(payload, { 'content-length': '10', 'transfer-encoding': 'chunked' })).status, 400)
  assert.equal(calls.length, 0)
})

test('unverified pricing, missing limits, disabled, expired and exhausted entries deny before dispatch', async () => {
  for (const patch of [{ price: 'paid' }, { price: undefined }, { accountVerified: false },
    { verifiedAt: now + 10000 }, { expiresAt: now }, { hardStop: false }, { requests: null },
    { tokens: 1 }, { rpm: 0 }, { available: false }, { enabled: false }, { privacy: 'unknown' },
    { inputBound: 33 }, { bindingPin: 'other' }, { context: 512 }, { capabilities: [] }, { id: 'auto' }, { noPaidFallback: false }]) {
    const { post, calls } = setup({ models: [{ ...policy, ...patch }] })
    assert.ok([403, 429].includes((await post(payload)).status))
    assert.equal(calls.length, 0)
  }
})

test('default registry cannot dispatch and diagnostic endpoints do not probe', async () => {
  const { run, env, calls } = setup({ models: [] })
  for (const route of ['status', 'quota', 'usage', 'providers', 'models', 'capabilities']) {
    const res = await run(route)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.equal(res.headers.has('access-control-allow-origin'), false)
  }
  const client = createBridgeClient({ VEYROST_BRIDGE_ORIGIN: origin, VEYROST_BRIDGE_ACCESS: token },
    { fetch: (...args) => worker.fetch(new Request(...args), env) })
  assert.equal((await client.advice(payload)).status, 403)
  assert.equal(calls.length, 0)
})

test('end-to-end client, smoke gate, normalized usage and replay protection', async () => {
  const { handle, env, calls, post, rows } = setup()
  const client = createBridgeClient({ VEYROST_BRIDGE_ORIGIN: origin, VEYROST_BRIDGE_ACCESS: token },
    { fetch: (...args) => handle(new Request(...args), env) })
  const advice = { profile: 'fast', mode: 'advice', classification: 'public_or_synthetic',
    task: 'Explain stable sorting using three integers.' }
  assert.equal((await client.advice(advice)).status, 403)
  const key = { 'idempotency-key': crypto.randomUUID() }
  const r = await post(payload, key)
  assert.equal(r.status, 200)
  assert.equal((await post(advice, key)).status, 409)
  assert.equal((await post({ mode: 'smoke', profile: 'fast' })).status, 409)
  assert.equal((await post(payload)).status, 409)
  assert.equal((await client.advice(advice)).untrusted, true)
  const { usage } = await client.usage()
  assert.equal(usage[0].id, r.headers.get('x-request-id'))
  assert.deepEqual(usage[0].usage, { input: 8, output: 4, total: 12 })
  assert.equal((await client.quota()).dailyUsed, 2)
  assert.equal(calls.length, 2)
  for (const value of [token, secret, advice.task, 'VEYROST_OK']) {
    assert.ok(!JSON.stringify(rows()).includes(value))
  }
  assert.ok(!JSON.stringify(calls).includes(token))
})

test('concurrency, durable exhaustion and legacy history cannot route to paid backups', async () => {
  const { calls, post } = setup({ models: [{ ...policy, requests: 1 }, { ...policy, id: 'other', price: 'paid' }] })
  const responses = await Promise.all(Array.from({ length: 16 }, (_, i) =>
    post({ ...payload, profile: i % 2 ? 'auto' : 'fast' })))
  assert.equal(responses.filter(r => r.ok).length, 1)
  assert.equal(calls.length, 1)
  const old = setup({ history: Array.from({ length: 12 }, () => ({ ts: now, profile: 'analysis', state: 'ok' })) })
  assert.equal((await old.post(payload)).status, 429)
  assert.equal(old.calls.length, 0)
})

test('delegation requires a verified tenant, live session and matching scope. Quotas follow subject', async () => {
  const { post, run, calls, env } = setup()
  env.BRIDGE_GRANT = JSON.stringify({ ...grant, daily: 1, delegated: true })
  const headers = { 'x-veyrost-assertion': 'synthetic-session-identifier' }
  const verified = { ...grant, active: true, sub: 'first', service: grant.sub }
  let identity = verified
  env.IDENTITY = { fetch: () => Response.json(identity) }
  assert.equal((await post(payload)).status, 403)
  for (const patch of [{ active: false }, { tenant: 'beta' }, { exp: now - 1 }, { scopes: [] }]) {
    identity = { ...verified, ...patch }
    assert.equal((await post(payload, headers)).status, 403)
  }
  identity = verified
  assert.equal((await post(payload, headers)).status, 200)
  assert.equal((await post({ ...payload, profile: 'auto' }, headers)).status, 429)
  identity = { ...verified, sub: 'second' }
  assert.deepEqual((await (await run('usage', undefined, headers)).json()).usage, [])
  assert.equal((await (await run('quota', undefined, headers)).json()).dailyUsed, 0)
  assert.equal((await post(payload, headers)).status, 200)
  assert.equal(calls.length, 2)
  assert.ok(!JSON.stringify(calls).includes(headers['x-veyrost-assertion']))
})

for (const [http, status, category] of [[401, 502, 'authentication_failed'], [403, 502, 'authentication_failed'],
  [429, 429, 'rate_limited'], [500, 502, 'unreachable'], [402, 502, 'cost_mismatch']]) {
  test('classify upstream ' + http + ' without retries or leakage', async () => {
    const { calls, post, rows } = setup({ upstream: () => new Response(secret, { status: http }) })
    const r = await post(payload)
    assert.equal(r.status, status)
    assert.equal((await r.json()).error, category)
    assert.equal(rows()[0].upstream, http)
    assert.equal(rows()[0].state, 'failure')
    assert.ok(!JSON.stringify(rows()).includes(secret))
    if (http !== 500) assert.ok(!(await post({ ...payload, profile: 'auto' })).ok)
    assert.equal(calls.length, 1)
  })
}

test('timeout cancels incomplete response, retains reservation, never retries', async () => {
  let cancelled = false
  const { post, rows, calls } = setup({ timeout: 30, upstream: () => new Response(
    new ReadableStream({ cancel() { cancelled = true } }), { headers: { 'content-type': 'application/json' } }
  ) })
  const keepAlive = setTimeout(() => {}, 2000)
  try {
    assert.equal((await post(payload)).status, 504)
    assert.equal(cancelled, true)
    assert.equal(rows()[0].reserved, 544)
    assert.equal(rows()[0].usage.total, null)
    assert.equal((await post(payload)).status, 409)
    assert.equal(calls.length, 1)
  } finally {
    clearTimeout(keepAlive)
  }
})

test('passive breaker, retry after cooldown and redaction', async () => {
  const history = Array.from({ length: 3 }, () => ({
    provider: 'groq', ts: now - 120000, state: 'failure', reserved: 500
  }))
  const blocked = setup({ history })
  assert.equal((await blocked.post(payload)).status, 403)
  assert.equal(blocked.calls.length, 0)
  const recovered = setup({ history: history.map(row => ({ ...row, ts: now - 3601000 })) })
  assert.equal((await recovered.post(payload)).status, 200)
  for (const content of [secret, token, hash, 'Bearer ' + secret]) {
    const { post, rows } = setup({ upstream: () => answer(content) })
    const response = await post(payload)
    assert.equal(response.status, 502)
    assert.ok(!(await response.text()).includes(content))
    assert.ok(!JSON.stringify(rows()).includes(content))
  }
})
