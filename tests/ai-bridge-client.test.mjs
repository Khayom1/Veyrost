import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createBridgeClient } from '../ai-bridge/client.mjs'

const origin = 'https://bridge.example.test'
const token = randomBytes(32).toString('hex')
const config = { VEYROST_BRIDGE_ORIGIN: origin, VEYROST_BRIDGE_ACCESS: token }
const requestId = randomUUID()
const ok = { ok: true, requestId }
const smoke = { mode: 'smoke', profile: 'fast' }
const advice = { ...ok, profile: 'fast', model: 'synthetic', untrusted: true,
  advice: 'VEYROST_OK', usage: { input: 1, output: 2, total: 3 } }

test('server client requires a canonical deployment origin and a well-formed binding', () => {
  for (const bad of [undefined, 'http://example.test', origin + '/', origin + '?q=1', origin + '#',
    origin + ':443', origin + '@other.test', origin + '\\other', origin + '/path', 'https://127.0.0.1']) {
    assert.throws(() => createBridgeClient({ ...config, VEYROST_BRIDGE_ORIGIN: bad }), /invalid_bridge_configuration/)
  }
  for (const bad of [null, '', token + '\r\n', token.slice(1), 'A'.repeat(64)]) {
    assert.throws(() => createBridgeClient({ ...config, VEYROST_BRIDGE_ACCESS: bad }), /invalid_bridge_configuration/)
  }
})

test('fixed metadata routes include the legacy authenticated status endpoint', async () => {
  const calls = []
  const client = createBridgeClient(config, { fetch: async (url, init) => {
    calls.push([url, init])
    return Response.json(url.endsWith('/status') ? { ok: true, version: 'v1' } : ok)
  } })
  for (const route of ['status', 'providers', 'models', 'usage', 'quota', 'capabilities']) {
    const result = await client[route]({ origin: 'https://other.test', headers: { authorization: '' } })
    assert.equal(result.ok, true)
    assert.equal(result.requestId, route === 'status' ? null : requestId)
    const [url, init] = calls.at(-1)
    assert.equal(url, origin + '/v1/' + route)
    assert.equal(init.method, 'GET')
    assert.equal(init.headers.authorization === 'Bearer ' + token, true)
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.credentials, 'omit')
  }
})

test('advice accepts only the two explicit modes and makes one request with a fresh ID', async () => {
  const calls = []
  const client = createBridgeClient(config, { fetch: async (url, init) => {
    calls.push([url, init])
    return Response.json(advice)
  } })
  const task = { mode: 'advice', profile: 'fast', task: 'Explain stable sorting using three integers.', classification: 'public_or_synthetic' }
  for (const invalid of [null, {}, { ...smoke, profile: 'paid' }, { ...task, task: 'unapproved' }, { ...smoke, model: 'override' }, { ...smoke, stream: true },
    { ...task, classification: 'customer' }, { ...task, task: token }, { ...task, task: 'x'.repeat(4097) }]) {
    assert.equal((await client.advice(invalid)).error, 'invalid_request')
  }
  assert.equal(calls.length, 0)
  const ids = new Set()
  for (const input of [smoke, task]) {
    assert.deepEqual(await client.advice(input), { ...advice, status: 200 })
    const [url, init] = calls.at(-1)
    assert.equal(url, origin + '/v1/advice')
    assert.equal(init.method, 'POST')
    assert.deepEqual(JSON.parse(init.body), input)
    assert.match(init.headers['idempotency-key'], /^[a-f0-9-]{36}$/)
    ids.add(init.headers['idempotency-key'])
  }
  assert.equal(ids.size, 2)
  assert.equal(calls.length, 2)
})

test('client rejects redirects, unsafe replies, oversized replies and untrusted errors without retry', async () => {
  for (const respond of [
    () => Response.redirect('https://other.test'),
    () => Response.json({ ...advice, untrusted: false }),
    () => Response.json({ ...advice, advice: 'wrong smoke response' }),
    () => Response.json({ ...advice, profile: 'other' }),
    () => Response.json({ ...advice, usage: {} }),
    () => Response.json({ ...advice, advice: token }),
    () => Response.json({ ...advice, advice: 'x'.repeat(65537) }),
    () => Response.json({ ok: false, requestId, error: token }, { status: 429 }),
    () => { throw Error(token) }
  ]) {
    let calls = 0
    const client = createBridgeClient(config, { fetch: async () => { calls++; return respond() } })
    const result = await client.advice(smoke)
    assert.equal(calls, 1)
    assert.equal(result.ok, false)
    assert.equal(JSON.stringify(result).includes(token), false)
  }
})

test('pre-cancellation prevents dispatch and timeout cancels a hanging response body', async () => {
  let calls = 0
  let cancelled = false
  const client = createBridgeClient(config, { timeoutMs: 20, fetch: async () => {
    calls++
    const stream = new ReadableStream({ cancel() { cancelled = true } })
    return new Response(stream, { headers: { 'content-type': 'application/json' } })
  } })
  assert.equal((await client.advice(smoke, { signal: AbortSignal.abort() })).error, 'cancelled')
  assert.equal(calls, 0)
  assert.equal((await client.advice(smoke)).error, 'timeout')
  assert.equal(calls, 1)
  assert.equal(cancelled, true)
})

test('status command outputs only status and bounded version using an isolated transport', () => {
  const stub = `globalThis.fetch = async (url, options) => {
    if (url !== 'https://bridge.example.test/v1/status' || options.method !== 'GET') throw Error()
    return Response.json({ok: true, version: 'v2', ignored: 'internal'})
  }`
  const child = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(stub),
    fileURLToPath(new URL('../ai-bridge/client.mjs', import.meta.url))
  ], { env: config, encoding: 'utf8', timeout: 5000 })
  assert.equal(child.status, 0)
  assert.equal(child.stderr, '')
  assert.deepEqual(JSON.parse(child.stdout), { status: 200, version: 'v2' })
})

test('client and Worker agree on service authorization and denial before inference', async () => {
  const { digest } = await import('../ai-bridge/io.mjs')
  const { createBridge } = await import('../ai-bridge/worker.mjs')
  const hash = await digest(token)
  const grant = { aud: 'veyrost-ai', tenant: 'fixture', sub: 'client', digest: hash,
    revoked: false, exp: Date.now() + 60000, daily: 1, scopes: ['read'], providers: [] }
  const env = { BRIDGE_ENABLED: 'yes', BRIDGE_GRANT: JSON.stringify(grant),
    BRIDGE_TOKEN_SHA256: hash, QUOTA: {} }
  let dispatched = 0
  const worker = createBridge([], () => { dispatched++; throw Error() })
  const client = createBridgeClient(config, { fetch: (url, init) => worker(new Request(url, init), env) })
  const status = await client.status()
  assert.equal(status.ok, true)
  assert.ok(status.requestId)
  assert.equal((await client.capabilities()).streaming, false)
  assert.equal((await client.advice(smoke)).error, 'forbidden')
  env.BRIDGE_GRANT = JSON.stringify({ ...grant, revoked: true })
  assert.equal((await client.status()).error, 'unauthorized')
  assert.equal(dispatched, 0)
})
