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
