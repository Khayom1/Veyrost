import { digest, encoder, equal, hex, readJson } from './io.mjs'
import { APPROVED, bindingPin, eligibility, parseTask, safeOutput } from './policy.mjs'
import { dispatch, PROVIDERS } from './providers.mjs'
export { Quota } from './quota.mjs'

const scopes = new Map([
  ['status', 'read'], ['capabilities', 'read'], ['models', 'diagnostics'],
  ['providers', 'diagnostics'], ['usage', 'usage'], ['quota', 'usage'], ['advice', 'infer']
])
const errors = new Map([
  ['timeout', 504], ['cancelled', 408], ['rate_limited', 429],
  ['authentication_failed', 502], ['cost_mismatch', 502], ['invalid_response', 502],
  ['missing_binding', 503], ['unreachable', 502]
])
const subject = value => typeof value === 'string' && /^[\w.-]{1,80}$/.test(value)
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

// A service grant is bound to one credential and one tenant. No client identity headers.
// The optional private identity service must verify revocation on every request.
async function authorize(env, token, scope, assertion) {
  if (!/^Bearer [a-f0-9]{64}$/.test(token) ||
      !equal(await digest(token.slice(7)), env.BRIDGE_TOKEN_SHA256)) return { status: 401 }
  const grant = JSON.parse(env.BRIDGE_GRANT)
  if (!grant || (grant.delegated !== undefined && typeof grant.delegated !== 'boolean') ||
      grant.aud !== 'veyrost-ai' || grant.revoked !== false ||
      !subject(grant.tenant) || !subject(grant.sub) ||
      !Number.isSafeInteger(grant.exp) || grant.exp <= Date.now() ||
      grant.digest !== env.BRIDGE_TOKEN_SHA256) return { status: 401 }
  if (!Array.isArray(grant.scopes) || !grant.scopes.includes(scope) ||
      !Array.isArray(grant.providers) || !grant.providers.every(p => PROVIDERS.includes(p)) ||
      !Number.isInteger(grant.daily) || grant.daily < 1 || grant.daily > 12) return { status: 403 }
  const owner = [grant.tenant, grant.sub]
  if (grant.delegated === true || assertion !== null) {
    if (grant.delegated !== true || !env.IDENTITY || !assertion ||
        !/^[a-zA-Z0-9_.-]{20,2048}$/.test(assertion)) return { status: 403 }
    const signal = AbortSignal.timeout(2000)
    const response = await env.IDENTITY.fetch('https://identity.invalid/verify', {
      method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ assertion, audience: 'veyrost-ai', scope, service: grant.sub })
    })
    if (!response.ok) {
      void response.body?.cancel().catch(() => {})
      return { status: 403 }
    }
    const user = await readJson(response, 4096, signal)
    if (user.active !== true || user.aud !== grant.aud || user.tenant !== grant.tenant ||
        user.service !== grant.sub || !subject(user.sub) || !Number.isSafeInteger(user.exp) ||
        user.exp <= Date.now() || !Array.isArray(user.scopes) || !user.scopes.includes(scope)) {
      return { status: 403 }
    }
    grant.exp = Math.min(grant.exp, user.exp)
    owner.push(user.sub)
  }
  return { owner: await digest(JSON.stringify(owner)), providers: grant.providers,
    daily: grant.daily, exp: grant.exp }
}

async function ledger(env, data) {
  const object = env.QUOTA.get(env.QUOTA.idFromName('global-v1'))
  const r = await object.fetch('https://quota.invalid/v3', {
    method: 'POST', body: JSON.stringify(data), signal: AbortSignal.timeout(3000)
  })
  if (!r.ok) throw Error('ledger')
  return await r.json()
}

async function infer(request, env, grant, models, fetcher, id, send, fail, timeout) {
  const idem = request.headers.get('idempotency-key') || ''
  if (!uuid.test(idem)) return fail(400, 'invalid_key')
  let input
  try {
    input = await readJson(request, 4096, AbortSignal.any([request.signal, AbortSignal.timeout(4000)]))
  } catch (e) {
    return fail(e.message === 'size' ? 413 : e.name === 'TimeoutError' ? 408 : 400, 'invalid_body')
  }
  if (input?.profile === 'paid') return fail(403, 'profile_disabled')
  const task = parseTask(input)
  if (!task) return fail(400, 'rejected_task')
  if (!env.ENABLED_PROFILES?.split(',').includes(task.profile)) return fail(403, 'profile_disabled')
  if (request.signal.aborted || grant.exp <= Date.now()) return fail(403, 'expired')
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.BRIDGE_TOKEN_SHA256),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const fp = hex(await crypto.subtle.sign('HMAC', key, encoder.encode(JSON.stringify([grant.owner, task]))))
  const { profile, mode } = task
  const q = await ledger(env, { ...grant, id, profile, mode, fp, inputBytes: encoder.encode(task.prompt).length, key: await digest(grant.owner + idem) })
  if (q.error) return fail(q.status, q.error)
  const m = models[q.index]
  const pin = m && await bindingPin(env, m)
  const start = Date.now()
  if (!pin || m.bindingPin !== pin || q.id !== id || !m || m.id !== q.model || m.provider !== q.provider ||
      eligibility(m, env, start) !== 'available' || start >= grant.exp ||
      !Number.isSafeInteger(q.maxTokens) || q.maxTokens < 1 ||
      q.maxTokens > Math.min(m.outputBound, mode === 'smoke' ? 16 : 256)) return fail(503, 'disabled')
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(Math.min(timeout, grant.exp - start, m.expiresAt - start))])
  let result, error, upstream
  try {
    result = await dispatch(env, m, task.prompt, q.maxTokens, signal, fetcher)
    upstream = result.status
    if (!safeOutput(result.text, mode, [env.GATEWAY_RUN_TOKEN, env.BRIDGE_TOKEN_SHA256,
      request.headers.get('authorization').slice(7), request.headers.get('x-veyrost-assertion')])) error = 'invalid_response'
    if (result.usage.input > m.inputBound || result.usage.total > m.inputBound + m.outputBound) error = 'cost_mismatch'
  } catch (e) {
    error = errors.has(e?.code) ? e.code : 'unreachable'
    upstream = Number.isInteger(e?.status) ? e.status : null
  }
  const status = error ? errors.get(error) : 200
  const saved = await ledger(env, { finish: true, id, error, status, upstream,
    latency: Date.now() - start, usage: result?.usage })
  if (!saved.saved) return fail(503, 'quota_unavailable')
  if (error) return fail(status, error)
  return send(200, { ok: true, profile, model: m.id, provider: m.provider,
    advice: result.text.trim(), untrusted: true, usage: result.usage, tokens: result.usage.total })
}

export function createBridge(models, fetcher = fetch, timeout = 15000) {
  return async function handle(request, env) {
    const id = crypto.randomUUID()
    const send = (status, body) => Response.json({ ...body, requestId: id }, { status,
      headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer', 'x-request-id': id } })
    const fail = (status, error) => send(status, { ok: false, error })
    try {
      const url = new URL(request.url)
      const view = /^\/v1\/([a-z]+)$/.exec(url.pathname)?.[1]
      if (!scopes.has(view) || url.search || url.hash) return fail(404, 'not_found')
      if (env.BRIDGE_ENABLED !== 'yes' || !env.QUOTA || !env.BRIDGE_GRANT ||
          !/^[a-f0-9]{64}$/.test(env.BRIDGE_TOKEN_SHA256)) return fail(503, 'disabled')
      const grant = await authorize(env, request.headers.get('authorization') || '',
        scopes.get(view), request.headers.get('x-veyrost-assertion'))
      if (grant.status) return fail(grant.status, grant.status === 401 ? 'unauthorized' : 'forbidden')
      if (request.method !== (view === 'advice' ? 'POST' : 'GET')) return fail(405, 'method')
      for (const name of request.headers.keys()) {
        if (/^(origin$|cookie$|cf-aig-|x-(model|provider|tenant|user|profile)|content-encoding$)/i.test(name)) {
          return fail(400, 'unsupported_header')
        }
      }
      if (view === 'status') return send(200, { ok: true, version: '3.0.0', policy: 'zero_only' })
      if (view === 'capabilities') return send(200, { ok: true, syntheticOnly: true,
        streaming: false, tools: false, structuredOutput: false, inputBytes: 4096 })
      if (view === 'advice') return await infer(request, env, grant, models, fetcher, id, send, fail, timeout)
      return send(200, { ok: true, ...await ledger(env, { ...grant, view }) })
    } catch {
      return fail(503, 'unavailable')
    }
  }
}

export default { fetch: createBridge(APPROVED) }
