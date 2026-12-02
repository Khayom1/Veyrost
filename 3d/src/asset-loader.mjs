export const MAX_ASSET_BYTES = 2_000_000;
export const ASSET_LOAD_TIMEOUT_MS = 12_000;

export async function readBoundedStream(stream, maxBytes = MAX_ASSET_BYTES, label = "asset") {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError("A positive byte limit is required.");
  const reader = stream?.getReader?.();
  if (!reader) throw new TypeError("A readable byte stream is required.");
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      total += chunk.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new RangeError(label + " exceeds the " + maxBytes + " byte limit.");
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock?.();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output.buffer;
}

export async function readBoundedResponse(response, {
  maxBytes = MAX_ASSET_BYTES,
  label = "asset"
} = {}) {
  if (!response?.ok) throw new Error("HTTP " + (response?.status ?? "unknown") + " for " + label);
  const declaredLength = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    try { await response.body?.cancel?.(); } catch (_) {}
    throw new RangeError(label + " declares a payload larger than the " + maxBytes + " byte limit.");
  }
  if (response.body?.getReader) return readBoundedStream(response.body, maxBytes, label);
  if (typeof response.arrayBuffer !== "function") throw new TypeError(label + " response has no readable body.");
  const data = await response.arrayBuffer();
  if (data.byteLength > maxBytes) throw new RangeError(label + " exceeds the " + maxBytes + " byte limit.");
  return data;
}

async function fetchBytes(url, {
  fetchImpl,
  signal,
  timeoutMs,
  maxBytes
}) {
  const controller = new AbortController();
  let timeoutId = 0;
  let abortListener = null;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      const error = new Error("Asset request timed out after " + timeoutMs + " ms: " + url);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  const aborted = new Promise((_, reject) => {
    abortListener = () => {
      const error = signal?.reason instanceof Error ? signal.reason : new Error("Asset request was aborted: " + url);
      controller.abort(error);
      reject(error);
    };
    if (signal?.aborted) abortListener();
    else signal?.addEventListener("abort", abortListener, { once: true });
  });
  const work = (async () => {
    const response = await fetchImpl(url, { signal: controller.signal, cache: "force-cache" });
    return readBoundedResponse(response, { maxBytes, label: url });
  })();
  try {
    return await Promise.race([work, timeout, aborted]);
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener("abort", abortListener);
  }
}

function parseGltf(loader, data, baseUrl) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const success = gltf => {
      if (settled) return;
      settled = true;
      resolve(gltf);
    };
    const failure = error => {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error || "GLTF parse failed.")));
    };
    try {
      loader.parse(data, baseUrl, success, failure);
    } catch (error) {
      failure(error);
    }
  });
}

export async function loadGltfAsset({
  filename,
  baseUrl = "./assets/",
  loader,
  fetchImpl = globalThis.fetch,
  signal,
  timeoutMs = ASSET_LOAD_TIMEOUT_MS,
  maxBytes = MAX_ASSET_BYTES,
  DecompressionStreamImpl = globalThis.DecompressionStream,
  BlobImpl = globalThis.Blob
}) {
  if (typeof filename !== "string" || !/^[a-z0-9-]+\.glb$/i.test(filename)) {
    throw new TypeError("Asset filename must be a plain GLB filename.");
  }
  if (!loader || typeof loader.parse !== "function") throw new TypeError("A GLTF-compatible parser is required.");
  if (typeof fetchImpl !== "function") throw new TypeError("Fetch is unavailable for 3D asset loading.");
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) throw new RangeError("Asset timeout must be positive.");
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new RangeError("Asset byte limit must be positive.");

  let compressedError = new Error("Gzip transport is unavailable.");
  if (typeof DecompressionStreamImpl === "function" && typeof BlobImpl === "function") {
    try {
      const compressed = await fetchBytes(baseUrl + filename + ".gz", { fetchImpl, signal, timeoutMs, maxBytes });
      const stream = new BlobImpl([compressed]).stream().pipeThrough(new DecompressionStreamImpl("gzip"));
      const decoded = await readBoundedStream(stream, maxBytes, filename + " decoded asset");
      const gltf = await parseGltf(loader, decoded, baseUrl);
      return Object.freeze({ gltf, source: "gzip" });
    } catch (error) {
      if (signal?.aborted) throw error;
      compressedError = error;
    }
  }

  try {
    const raw = await fetchBytes(baseUrl + filename, { fetchImpl, signal, timeoutMs, maxBytes });
    const gltf = await parseGltf(loader, raw, baseUrl);
    return Object.freeze({ gltf, source: "raw" });
  } catch (rawError) {
    if (signal?.aborted) throw rawError;
    throw new AggregateError([compressedError, rawError], "Unable to load " + filename + " through gzip or raw GLB transport.");
  }
}
