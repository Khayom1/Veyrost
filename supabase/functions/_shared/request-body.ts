export type BoundedBodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "invalid_body" };

const invalid = (): BoundedBodyResult => ({ ok: false, reason: "invalid_body" });
const oversized = (): BoundedBodyResult => ({ ok: false, reason: "too_large" });
const DEFAULT_DEADLINE_MS = 10_000;

function discard(body: ReadableStream<Uint8Array> | null) {
  try { void body?.cancel().catch(() => {}); } catch { /* best effort */ }
}

/** Bound bytes, wall time and pending stream work. Never wait for cancellation. */
export async function readBoundedRequestBody(
  request: Pick<Request, "body" | "headers" | "signal">,
  maxBytes: number,
  deadlineMs = DEFAULT_DEADLINE_MS,
): Promise<BoundedBodyResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 ||
      !Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > DEFAULT_DEADLINE_MS) {
    discard(request.body);
    return invalid();
  }
  const header = request.headers.get("content-length");
  const declared = header === null ? null : /^\d+$/.test(header) ? Number(header) : NaN;
  if (declared !== null && (!Number.isSafeInteger(declared) || declared > maxBytes)) {
    discard(request.body);
    return /^\d+$/.test(header!) ? oversized() : invalid();
  }
  if (request.signal.aborted) { discard(request.body); return invalid(); }
  if (!request.body) return declared === null || declared === 0 ? { ok: true, text: "" } : invalid();

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  let finished = false, stopped = false;
  const expires = performance.now() + deadlineMs;
  const expired = () => stopped || request.signal.aborted || performance.now() >= expires;
  try {
    const active = request.body.getReader();
    reader = active;
    const deadline = new Promise<BoundedBodyResult>(resolve => {
      timer = setTimeout(() => resolve(invalid()), deadlineMs);
    });
    const aborted = new Promise<BoundedBodyResult>(resolve => {
      onAbort = () => resolve(invalid());
      request.signal.addEventListener("abort", onAbort, { once: true });
      if (request.signal.aborted) onAbort();
    });
    const consume = async (): Promise<BoundedBodyResult> => {
      const decoder = new TextDecoder("utf-8", { fatal: true });
      let size = 0, chunks = 0, text = "";
      while (true) {
        if (expired()) return invalid();
        if (++chunks % 256 === 0) {
          await new Promise<void>(resolve => setTimeout(resolve, 0));
          if (expired()) return invalid();
        }
        const { done, value } = await active.read();
        if (expired()) return invalid();
        if (done) { finished = true; break; }
        if (!(value instanceof Uint8Array)) return invalid();
        size += value.byteLength;
        if (size > maxBytes) return oversized();
        if (declared !== null && size > declared) return invalid();
        text += decoder.decode(value, { stream: true });
      }
      if (declared !== null && size !== declared) return invalid();
      text += decoder.decode();
      return expired() ? invalid() : { ok: true, text };
    };
    return await Promise.race([consume(), deadline, aborted]);
  } catch {
    return invalid();
  } finally {
    stopped = true;
    clearTimeout(timer);
    if (onAbort) request.signal.removeEventListener("abort", onAbort);
    if (reader) {
      if (!finished) {
        try { void reader.cancel().catch(() => {}); } catch { /* best effort */ }
      }
      try { reader.releaseLock(); } catch { /* already released */ }
    }
  }
}
