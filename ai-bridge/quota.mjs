import { APPROVED, bindingPin, DAILY, DAY, eligibility, PROFILES } from './policy.mjs'
import { PROVIDERS } from './providers.mjs'

const MONTH = 30 * DAY
const HOUR = 3600000
const time = (rows, now, window) => rows.filter(r => r.ts > now - window)
const mine = (rows, owner) => rows.filter(r => r.owner === owner)
const used = rows => rows.reduce((n, r) => n + r.reserved, 0)

// Keep legacy global-v1 attempts in the same rolling windows after a version change.
function stateFor(rows, model, env, now) {
  const matching = rows.filter(r => (r.provider || PROFILES[r.profile]) === model.provider)
  const day = time(matching, now, DAY)
  const last = matching.at(-1)
  const recent = time(matching, now, HOUR).slice(-3)
  let health = eligibility(model, env, now)
  if (health === 'available') {
    if (day.length >= Math.min(DAILY[model.provider], model.requests) ||
        day.some(r => !Number.isSafeInteger(r.reserved)) ||
        used(day) + model.inputBound + model.outputBound > model.tokens) health = 'quota_exhausted'
    else if (last?.error === 'authentication_failed' || last?.error === 'cost_mismatch') {
      health = last.error === 'cost_mismatch' ? 'cost_unverified' : last.error
    } else if (time(day, now, 60000).length >= model.rpm ||
        (last?.error === 'rate_limited' && last.ts > now - HOUR)) health = 'rate_limited'
    else if (recent.length === 3 && recent.every(r => r.state !== 'ok')) health = 'unreachable'
    else if (recent.at(-1)?.state === 'failure') health = 'degraded'
  }
  return { health, latency: last?.latency ?? Infinity, remaining: model.requests - day.length }
}

function inspect(rows, models, env, x, now) {
  const personal = mine(rows, x.owner)
  if (x.view === 'usage') return { usage: personal.map(({ owner, fp, key, ...record }) => record) }
  if (x.view === 'quota') return {
    dailyLimit: x.daily, dailyUsed: time(personal, now, DAY).length,
    rollingDays: 30, attempts: personal.length, reservedTokens: used(personal)
  }
  const catalog = models.filter(m => x.providers.includes(m.provider)).map(m => ({
    provider: m.provider, id: m.id, enabled: m.enabled, available: m.available,
    price: m.price, capabilities: m.capabilities, inputLimit: m.inputLimit,
    outputLimit: m.outputLimit, context: m.context, verifiedAt: m.verifiedAt,
    expiresAt: m.expiresAt, health: stateFor(rows, m, env, now).health
  }))
  if (x.view === 'models') return { models: catalog }
  return { providers: PROVIDERS.filter(p => x.providers.includes(p)).map(provider => ({
    provider, models: catalog.filter(m => m.provider === provider).map(m => m.health),
    configured: catalog.some(m => m.provider === provider && m.enabled === true)
  })) }
}

function reserve(rows, models, env, x, now) {
  if (rows.some(r => r.key === x.key || (r.fp === x.fp && r.ts > now - 600000))) {
    return { error: 'duplicate', status: 409 }
  }
  const day = time(rows, now, DAY)
  if (rows.length >= 120 || day.length >= 12 || mine(day, x.owner).length >= x.daily ||
      time(rows, now, 60000).length >= 3 || rows.some(r => r.state === 'pending' && r.ts > now - 90000)) {
    return { error: 'admission_denied', status: 429 }
  }
  const pinned = PROFILES[x.profile]
  const routes = models.map((m, index) => ({ m, index, ...stateFor(rows, m, env, now) }))
    .filter(({ m }) => x.inputBytes + m.templateOverhead <= m.inputBound &&
      x.providers.includes(m.provider) && (!pinned || pinned === m.provider))
  const candidates = routes.filter(r => ['available', 'degraded'].includes(r.health))
    .sort((a, b) => Number(a.health === 'degraded') - Number(b.health === 'degraded') ||
      a.latency - b.latency || b.remaining - a.remaining)
  const selected = candidates.find(({ m }) => x.mode === 'smoke' ||
    time(rows, now, 7 * DAY).filter(r => r.mode === 'smoke' && r.provider === m.provider &&
      r.model === m.id && r.ts >= m.verifiedAt).at(-1)?.state === 'ok')
  if (!selected) {
    const limited = routes.some(r => ['quota_exhausted', 'rate_limited'].includes(r.health))
    return { status: limited ? 429 : 403, error: limited ? 'admission_denied' :
      candidates.length ? 'smoke_required' : 'no_verified_route' }
  }
  const { m, index } = selected
  const maxTokens = Math.min(m.outputBound, x.mode === 'smoke' ? 16 : 256)
  rows.push({
    ts: now, id: x.id, owner: x.owner, profile: x.profile, mode: x.mode,
    fp: x.fp, key: x.key, state: 'pending', model: m.id, provider: m.provider,
    reserved: m.inputBound + m.outputBound, costPolicy: 'verified_zero_only',
    usage: { input: null, output: null, total: null }
  })
  return { index, id: x.id, maxTokens, model: m.id, provider: m.provider }
}

// Only the Worker service binding can reach this object. No prompts or tokens enter storage.
export function quotaClass(models) {
  return class {
    constructor(ctx, env) {
      this.storage = ctx.storage
      this.env = env
    }
    async fetch(request) {
      const x = await request.json()
      const registry = await Promise.all(models.map(async m => {
        const pin = await bindingPin(this.env, m)
        return pin && pin === m.bindingPin ? m : { ...m, enabled: false }
      }))
      const result = this.storage.transactionSync(() => {
        const now = Date.now()
        const history = this.storage.kv.get('attempts') ?? []
        if (history.some(r => !Number.isSafeInteger(r.ts) || r.ts > now)) throw Error('ledger')
        const rows = time(history, now, MONTH)
        if (x.view) return inspect(rows, registry, this.env, x, now)
        let out
        if (x.finish) {
          const row = rows.find(r => r.id === x.id && r.state === 'pending')
          if (!row) throw Error('reservation')
          row.state = x.status === 200 ? 'ok' : 'failure'
          row.status = x.status
          row.upstream = x.upstream
          row.latency = x.latency
          row.error = x.error
          if (x.usage) row.usage = x.usage
          out = { saved: true }
        } else {
          out = reserve(rows, registry, this.env, x, now)
        }
        if (!out.error) this.storage.kv.put('attempts', rows)
        return out
      })
      return Response.json(result)
    }
  }
}

export class Quota extends quotaClass(APPROVED) {}
