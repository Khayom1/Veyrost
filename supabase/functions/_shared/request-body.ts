export type BoundedBodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "invalid_body" };

/**
 * Reads an untrusted HTTP message body without buffering more than maxBytes.
 * Content-Length is only an early-rejection hint; the stream byte count is authoritative.
 */
export async function readBoundedRequestBody(
  request: Pick<Request, "body" | "headers">,
  maxBytes: number,
): Promise<BoundedBodyResult> {
  const limit = Number.isSafeInteger(maxBytes) && maxBytes >= 0 ? maxBytes : 0;
  const declared = request.headers.get("content-length")?.trim();

  if (declared && /^\d+$/.test(declared)) {
    const declaredBytes = Number(declared);
    if (Number.isSafeInteger(declaredBytes) && declaredBytes > limit) {
      try {
        await request.body?.cancel();
      } catch {
        // The body may already be unavailable; the size check remains authoritative.
      }
      return { ok: false, reason: "too_large" };
    }
  }

  if (!request.body) return { ok: true, text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) {
        await reader.cancel();
        return { ok: false, reason: "invalid_body" };
      }

      totalBytes += value.byteLength;
      if (totalBytes > limit) {
        try {
          await reader.cancel();
        } catch {
          // Cancellation is best-effort after the hard byte limit has been crossed.
        }
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }

    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    try {
      return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
    } catch {
      return { ok: false, reason: "invalid_body" };
    }
  } catch {
    return { ok: false, reason: "invalid_body" };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // A cancelled or errored stream may already have released its reader.
    }
  }
}
