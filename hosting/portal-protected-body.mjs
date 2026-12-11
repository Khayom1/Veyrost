// Bound decoded static HTML before computing the protected document policy.
export const PROTECTED_HTML_MAX_BYTES = 512 * 1024;
const DEADLINE_MS = 5000;
export async function readProtectedHtml(response, signal, { deadlineMs = DEADLINE_MS } = {}) {
  if (!Number.isInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > DEADLINE_MS) throw new Error('Invalid document deadline');
  const body = response.body;
  let reader, timer, onAbort, finished = false, stopped = false;
  const expiresAt = performance.now() + deadlineMs;
  const check = () => {
    if (stopped || signal?.aborted || performance.now() >= expiresAt) throw new Error('Document unavailable');
  };
  try {
    check();
    if (!body) throw new Error('Missing document');
    reader = body.getReader();
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Document unavailable')), deadlineMs);
    });
    const aborted = new Promise((_, reject) => {
      if (!signal) return;
      onAbort = () => reject(new Error('Document unavailable'));
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    const consume = async () => {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let size = 0, reads = 0, html = '';
      for (;;) {
        check();
        if (++reads % 256 === 0) { await new Promise(resolve => setTimeout(resolve, 0)); check(); }
        const { done, value } = await reader.read();
        check();
        if (done) { finished = true; break; }
        if (!(value instanceof Uint8Array)) throw new Error('Invalid document');
        size += value.byteLength;
        if (size > PROTECTED_HTML_MAX_BYTES) throw new Error('Document exceeds limit');
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
      check();
      if (!html.length) throw new Error('Missing document');
      return html;
    };
    return await Promise.race([consume(), deadline, aborted]);
  } finally {
    stopped = true;
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener('abort', onAbort);
    if (!finished) { try { void (reader ? reader.cancel() : body?.cancel())?.catch(() => {}); } catch {} }
    if (reader) { try { reader.releaseLock(); } catch {} }
  }
}
