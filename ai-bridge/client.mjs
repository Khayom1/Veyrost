// Server only. Construct once from trusted deployment configuration, never from a request.
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { readJson } from './io.mjs'
import { parseTask, safeOutput } from './policy.mjs'

const reads = ['status', 'providers', 'models', 'usage', 'quota', 'capabilities']
const errors = new Map([
  [400, 'invalid_request'], [401, 'unauthorized'], [403, 'forbidden'],
  [409, 'conflict'], [413, 'too_large'], [429, 'rate_limited'], [504, 'timeout']
])
const failure = (error, status = null, requestId = null) => ({ ok: false, error, status, requestId })

function encodeAdvice(input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype) return
  const { profile, mode, classification, task } = input
  if (typeof task === 'string' && task.length > 4096) return
  const fields = Object.keys(input).sort().join(',')
  const payload = mode === 'smoke' ? { profile, mode } : { profile, mode, classification, task }
  if (fields === Object.keys(payload).sort().join(',') && parseTask(payload)) return JSON.stringify(payload)
}

function validAdvice(data, { profile, mode }) {
  return data.untrusted === true && safeOutput(data.advice, mode, []) &&
    data.profile === profile && typeof data.model === 'string' && data.model &&
    ['input', 'output', 'total'].every(key => {
      const n = data.usage?.[key]
      return n === null || (Number.isSafeInteger(n) && n >= 0)
    })
}

export function createBridgeClient(env, { fetch = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const origin = env?.VEYROST_BRIDGE_ORIGIN
  const token = env?.VEYROST_BRIDGE_ACCESS
  if (typeof origin !== 'string' || origin.length > 261 ||
      !/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(origin) ||
      typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token) ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) {
    throw Error('invalid_bridge_configuration')
  }

  async function request(route, body, caller) {
    if (caller?.aborted) return failure('cancelled')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let signal = controller.signal
    try {
      if (caller) signal = AbortSignal.any([signal, caller])
      const headers = { authorization: 'Bearer ' + token, accept: 'application/json' }
      if (body) {
        headers['idempotency-key'] = randomUUID()
        headers['content-type'] = 'application/json'
      }
      const response = await fetch(origin + '/v1/' + route, {
        method: body ? 'POST' : 'GET', body, headers, signal,
        redirect: 'error', cache: 'no-store', credentials: 'omit'
      })
      if (response.redirected || (response.status >= 300 && response.status < 400)) {
        void response.body?.cancel().catch(() => {})
        return failure('invalid_response')
      }
      const { status } = response
      const data = await readJson(response, 65536, signal)
      if (JSON.stringify(data).includes(token)) return failure('invalid_response', status)
      // The existing status endpoint predates request IDs.
      const requestId = data?.requestId ?? null
      if (!(route === 'status' && requestId === null) &&
          !(typeof requestId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(requestId))) {
        return failure('invalid_response', status)
      }
      if (status !== 200 || data?.ok !== true) {
        return failure(errors.get(status) || 'bridge_error', status, requestId)
      }
      if (body && !validAdvice(data, JSON.parse(body))) return failure('invalid_response', status)
      return { ...data, status, requestId }
    } catch {
      if (signal.aborted) return failure(caller?.aborted ? 'cancelled' : 'timeout')
      return failure('bridge_error')
    } finally {
      clearTimeout(timer)
    }
  }

  return Object.freeze({
    ...Object.fromEntries(reads.map(route => [route, options => request(route, undefined, options?.signal)])),
    async advice(input, options) {
      const body = encodeAdvice(input)
      if (!body || body.includes(token)) return failure('invalid_request')
      return request('advice', body, options?.signal)
    }
  })
}

// This entry point never submits inference or logs the response body.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await createBridgeClient(process.env).status()
    const version = result.ok && typeof result.version === 'string' &&
      /^[a-zA-Z0-9._-]{1,48}$/.test(result.version) ? result.version : null
    console.log(JSON.stringify({ status: result.status, version }))
    if (!result.ok) process.exitCode = 1
  } catch {
    console.log(JSON.stringify({ status: null, version: null }))
    process.exitCode = 1
  }
}
