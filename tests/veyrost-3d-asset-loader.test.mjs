import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import {
  ASSET_LOAD_TIMEOUT_MS,
  MAX_ASSET_BYTES,
  loadGltfAsset,
  readBoundedResponse,
  readBoundedStream
} from "../3d/src/asset-loader.mjs";

const rawBytes = Buffer.from("valid-glb-payload");
const compressedBytes = gzipSync(rawBytes);
const loaderFor = parse => ({ parse });
const successLoader = loaderFor((data, path, resolve) => resolve({
  bytes: Buffer.from(data),
  path
}));

test("gzip transport is bounded, decompressed and parsed before raw fallback", async () => {
  const calls = [];
  const result = await loadGltfAsset({
    filename: "robot-assistant.glb",
    loader: successLoader,
    fetchImpl: async url => {
      calls.push(url);
      return new Response(compressedBytes, { headers: { "content-length": String(compressedBytes.length) } });
    }
  });
  assert.equal(result.source, "gzip");
  assert.deepEqual(result.gltf.bytes, rawBytes);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /robot-assistant\.glb\.gz$/);
});

test("missing gzip transport falls back to a bounded raw GLB request", async () => {
  const calls = [];
  const result = await loadGltfAsset({
    filename: "service-vehicle.glb",
    loader: successLoader,
    fetchImpl: async url => {
      calls.push(url);
      return url.endsWith(".gz")
        ? new Response("missing", { status: 404 })
        : new Response(rawBytes);
    }
  });
  assert.equal(result.source, "raw");
  assert.deepEqual(result.gltf.bytes, rawBytes);
  assert.equal(calls.length, 2);
});

test("unsupported decompression uses the raw transport without touching gzip", async () => {
  const calls = [];
  const result = await loadGltfAsset({
    filename: "robot-technician.glb",
    loader: successLoader,
    DecompressionStreamImpl: null,
    fetchImpl: async url => {
      calls.push(url);
      return new Response(rawBytes);
    }
  });
  assert.equal(result.source, "raw");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /robot-technician\.glb$/);
});

test("declared and streamed response sizes are rejected before unbounded buffering", async () => {
  const declared = new Response(new Uint8Array([1, 2, 3]), {
    headers: { "content-length": "3" }
  });
  await assert.rejects(readBoundedResponse(declared, { maxBytes: 2, label: "declared" }), /byte limit/);
  await assert.rejects(readBoundedStream(new Blob([new Uint8Array([1, 2, 3])]).stream(), 2, "streamed"), /byte limit/);
  assert.equal(MAX_ASSET_BYTES, 2_000_000);
  assert.equal(ASSET_LOAD_TIMEOUT_MS, 12_000);
});

test("decompressed output is independently bounded even when gzip input is small", async () => {
  const oversized = gzipSync(Buffer.alloc(4096, 65));
  const result = await loadGltfAsset({
    filename: "robot-assistant.glb",
    loader: successLoader,
    maxBytes: 64,
    fetchImpl: async url => url.endsWith(".gz")
      ? new Response(oversized)
      : new Response(new Uint8Array(32))
  });
  assert.equal(result.source, "raw");
  assert.equal(result.gltf.bytes.length, 32);
});

test("a timed-out gzip request is aborted and the raw fallback receives its own bounded attempt", async () => {
  let gzipAborted = false;
  const result = await loadGltfAsset({
    filename: "service-vehicle.glb",
    loader: successLoader,
    timeoutMs: 8,
    fetchImpl: (url, options) => {
      if (url.endsWith(".gz")) {
        return new Promise((_, reject) => {
          options.signal.addEventListener("abort", () => {
            gzipAborted = true;
            reject(options.signal.reason);
          }, { once: true });
        });
      }
      return Promise.resolve(new Response(rawBytes));
    }
  });
  assert.equal(gzipAborted, true);
  assert.equal(result.source, "raw");
});

test("disposing the owning scene aborts the active request without starting raw fallback", async () => {
  const owner = new AbortController();
  let rawRequested = false;
  const pending = loadGltfAsset({
    filename: "robot-technician.glb",
    loader: successLoader,
    signal: owner.signal,
    fetchImpl: (url, options) => {
      if (!url.endsWith(".gz")) rawRequested = true;
      return new Promise((_, reject) => {
        options.signal.addEventListener("abort", () => reject(options.signal.reason), { once: true });
      });
    }
  });
  setTimeout(() => owner.abort(new Error("scene disposed")), 5);
  await assert.rejects(pending, /scene disposed/);
  assert.equal(rawRequested, false);
});

test("a parser contract failure falls back to the raw model before failing the asset", async () => {
  const loader = loaderFor((data, path, resolve, reject) => {
    const text = Buffer.from(data).toString("utf8");
    if (text.includes("invalid")) reject(new Error("invalid compressed model"));
    else resolve({ text, path });
  });
  const result = await loadGltfAsset({
    filename: "robot-assistant.glb",
    loader,
    fetchImpl: async url => url.endsWith(".gz")
      ? new Response(gzipSync(Buffer.from("invalid compressed payload")))
      : new Response(Buffer.from("valid raw payload"))
  });
  assert.equal(result.source, "raw");
  assert.equal(result.gltf.text, "valid raw payload");
});

test("invalid filenames and dual transport failures are explicit", async () => {
  await assert.rejects(loadGltfAsset({
    filename: "../secret.glb",
    loader: successLoader
  }), /plain GLB filename/);
  await assert.rejects(loadGltfAsset({
    filename: "robot-assistant.glb",
    loader: successLoader,
    fetchImpl: async () => new Response("missing", { status: 404 })
  }), error => error instanceof AggregateError && error.errors.length === 2);
});
