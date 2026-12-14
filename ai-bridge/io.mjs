// Bound both total bytes and iterations, including empty chunks.
export async function readJson(message, limit, signal) {
  const body = message.body
  const length = message.headers.get('content-length')
  const type = message.headers.get('content-type') || ''
  const reader = body?.getReader()
  let complete = false
  const cancel = () => { void reader?.cancel().catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    signal.throwIfAborted()
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(type) ||
        message.headers.has('transfer-encoding') && length !== null) throw Error('format')
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) throw Error('size')
    if (!reader) throw Error('empty')
    const bytes = new Uint8Array(limit)
    let size = 0
    for (let i = 0; i < 4096; i++) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) {
        complete = true
        if (length !== null && !message.headers.has('content-encoding') && Number(length) !== size) throw Error('length')
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
      }
      if (size + value.byteLength > limit) throw Error('size')
      bytes.set(value, size)
      size += value.byteLength
    }
    throw Error('size')
  } finally {
    signal.removeEventListener('abort', cancel)
    if (!complete) cancel()
    reader?.releaseLock()
  }
}

export const encoder = new TextEncoder()
export const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
export const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
export function equal(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
