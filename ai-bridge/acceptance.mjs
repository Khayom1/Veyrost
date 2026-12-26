// Run from the repository root with Miniflare 4 installed next to this file.
import { Miniflare } from 'miniflare'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const token = randomBytes(32).toString('hex')
const digest = createHash('sha256').update(token).digest('hex')
const grant = { aud: 'veyrost-ai', sub: 'fixture', tenant: 'test', digest,
  exp: Date.now() + 60000, revoked: false, providers: ['groq'], daily: 1,
  scopes: ['read', 'usage', 'infer', 'diagnostics'] }
let upstream = 0
const runtime = new Miniflare({
  modules: true,
  scriptPath: 'ai-bridge/worker.mjs',
  compatibilityDate: '2026-06-01',
  durableObjects: { QUOTA: { className: 'Quota', useSQLite: true } },
  bindings: { BRIDGE_TOKEN_SHA256: digest, BRIDGE_ENABLED: 'yes',
    ENABLED_PROFILES: 'fast,paid', BRIDGE_GRANT: JSON.stringify(grant) },
  outboundService: () => { upstream++; return new Response(null, { status: 503 }) }
})
try {
  const endpoint = 'https://bridge.invalid/v1/'
  const headers = { authorization: 'Bearer ' + token }
  const get = path => runtime.dispatchFetch(endpoint + path, { headers })
  assert.equal((await runtime.dispatchFetch(endpoint + 'status')).status, 401)
  assert.equal((await get('status')).status, 200)
  for (const [profile, error] of [['paid', 'profile_disabled'], ['fast', 'no_verified_route']]) {
    const response = await runtime.dispatchFetch(endpoint + 'advice', {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json',
        'idempotency-key': randomUUID() }, body: JSON.stringify({ mode: 'smoke', profile })
    })
    assert.equal(response.status, 403)
    assert.equal((await response.json()).error, error)
  }
  assert.equal((await (await get('quota')).json()).dailyUsed, 0)
  assert.deepEqual((await (await get('usage')).json()).usage, [])
  assert.equal(upstream, 0)
  console.log('Isolated Worker and SQLite quota object passed. Zero outbound requests.')
} finally {
  await runtime.dispose()
}

// Exercise the write path with a private synthetic registry in a separate
// runtime. The service intercepts every outbound fetch, including mistakes.
const gate = { GATEWAY_ACCOUNT_ID: 'e'.repeat(32), AI_POLICY_REVISION: 'isolated',
  GATEWAY_RUN_TOKEN: randomBytes(16).toString('hex') }
const model = {
  provider: 'groq', id: 'isolated-test', enabled: true, available: true,
  price: 'zero', accountVerified: true, hardStop: true, noPaidFallback: true,
  privacy: 'synthetic', verifiedAt: Date.now() - 1000, expiresAt: Date.now() + 60000,
  requests: 1, tokens: 200, rpm: 1, inputBound: 128, outputBound: 16, templateOverhead: 32,
  inputLimit: 128, outputLimit: 16, context: 256, capabilities: ['text'], gatewayVerified: true
}
const { bindingPin } = await import(process.cwd() + '/ai-bridge/policy.mjs')
model.bindingPin = await bindingPin(gate, model)
const fixture = new Miniflare({
  modules: true, compatibilityDate: '2026-06-01', scriptPath: 'ai-bridge/fixture.mjs',
  script: `import { createBridge } from './worker.mjs'
    import { quotaClass } from './quota.mjs'
    const models = [${JSON.stringify(model)}]
    export class Quota extends quotaClass(models) {}
    export default { fetch: createBridge(models) }`,
  durableObjects: { QUOTA: { className: 'Quota', useSQLite: true } },
  bindings: { ...gate, BRIDGE_TOKEN_SHA256: digest, BRIDGE_ENABLED: 'yes',
    ENABLED_PROFILES: 'fast', BRIDGE_GRANT: JSON.stringify(grant) },
  outboundService: () => {
    upstream++
    return Response.json({ model: model.id, choices: [{ finish_reason: 'stop',
      message: { role: 'assistant', content: 'VEYROST_OK' } }] })
  }
})
try {
  const endpoint = 'https://bridge.invalid/v1/'
  const headers = { authorization: 'Bearer ' + token }
  const submit = () => fixture.dispatchFetch(endpoint + 'advice', { method: 'POST',
    headers: { ...headers, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({ mode: 'smoke', profile: 'fast' }) })
  const responses = await Promise.all([submit(), submit(), submit()])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409, 409])
  const usage = await (await fixture.dispatchFetch(endpoint + 'usage', { headers })).json()
  assert.equal(usage.usage[0].state, 'ok')
  assert.equal(usage.usage[0].usage.total, null)
  assert.equal(upstream, 1)
  console.log('SQLite concurrent reservation and settlement passed with one intercepted mock dispatch.')
} finally {
  await fixture.dispose()
}
