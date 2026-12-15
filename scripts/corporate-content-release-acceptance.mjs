// Read-only public release boundary: six static Auth/account samples, then
// six corporate-content samples. No login, cookies, API mutation or deployment.
// Uses the existing explicit 118-file builder; never publishes the checkout.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildPortalRelease, publishedPaths } from "./portal-release.mjs";

const origin = "https://veyrost.com";
const timeoutMs = 12000;
const maxResponseBytes = 2 * 1024 * 1024;
const baseline = [
  ["/assets/veyrost-auth-client.mjs", "assets/veyrost-auth-client.mjs"],
  ["/assets/veyrost-auth-guard.mjs", "assets/veyrost-auth-guard.mjs"],
  ["/assets/veyrost-backend.js", "assets/veyrost-backend.js"],
  ["/assets/veyrost-account-flow.mjs", "assets/veyrost-account-flow.mjs"],
  ["/account", "account.html"],
  ["/orders", "orders.html"]
];
const content = [
  ["/products", "products.html"],
  ["/projects/veyrost-devkit", "project-veyrost-devkit.html"],
  ["/projects", "projects.html"],
  ["/assets/projects-data.js", "assets/projects-data.js"],
  ["/assets/veyrost-i18n.js", "assets/veyrost-i18n.js"],
  ["/llms.txt", "llms.txt"]
];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const emit = (name, value) => console.log(name + " " + JSON.stringify(value));
const discard = body => { try { void body?.cancel().catch(() => {}); } catch {} };

async function readDigest(response, signal, expires) {
  if (!response.body) throw new Error("BODY_UNAVAILABLE");
  const reader = response.body.getReader();
  const hash = createHash("sha256");
  let bytes = 0, done = false;
  const cancel = () => { try { void reader.cancel().catch(() => {}); } catch {} };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      if (signal.aborted || performance.now() >= expires) throw new Error("TIMEOUT");
      const next = await reader.read();
      if (signal.aborted || performance.now() >= expires) throw new Error("TIMEOUT");
      if (next.done) { done = true; break; }
      if (!(next.value instanceof Uint8Array)) throw new Error("INVALID_BODY");
      bytes += next.value.byteLength;
      if (bytes > maxResponseBytes) throw new Error("RESPONSE_TOO_LARGE");
      hash.update(next.value);
    }
    return { bytes, sha256: hash.digest("hex") };
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!done) cancel();
    try { reader.releaseLock(); } catch {}
  }
}

async function sample(path, file, expected) {
  const controller = new AbortController();
  const expires = performance.now() + timeoutMs;
  const result = { path, file, expectedBytes: expected.bytes, expectedSha256: expected.sha256 };
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new Error("TIMEOUT")); }, timeoutMs);
  });
  const work = (async () => {
    const url = origin + path;
    const response = await fetch(url, {
      method: "GET", redirect: "manual", credentials: "omit", cache: "no-store",
      signal: controller.signal, headers: { Accept: "*/*", "Accept-Encoding": "identity" }
    });
    const refused = reason => {
      discard(response.body);
      return { ...result, ok: false, status: response.status, reason };
    };
    if (controller.signal.aborted || performance.now() >= expires) return refused("TIMEOUT");
    if (response.status !== 200) return refused("HTTP_MISMATCH");
    if (response.redirected || response.url !== url || response.headers.has("location")) return refused("ROUTE_MISMATCH");
    if (response.headers.has("set-cookie")) return refused("UNEXPECTED_COOKIE");
    const type = (response.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
    const permittedTypes = file.endsWith(".html") ? ["text/html"] :
      file.endsWith(".txt") ? ["text/plain"] : ["text/javascript", "application/javascript"];
    if (!permittedTypes.includes(type)) return refused("MEDIA_TYPE_MISMATCH");
    if (response.headers.has("content-range")) return refused("PARTIAL_REPRESENTATION");
    const received = await readDigest(response, controller.signal, expires);
    const ok = received.bytes === expected.bytes && received.sha256 === expected.sha256;
    return { ...result, ok, status: response.status, actualBytes: received.bytes,
      actualSha256: received.sha256, ...(ok ? {} : { reason: "CONTENT_MISMATCH" }) };
  })();
  try {
    return await Promise.race([work, deadline]);
  } catch (error) {
    const known = new Set(["TIMEOUT", "BODY_UNAVAILABLE", "INVALID_BODY", "RESPONSE_TOO_LARGE"]);
    return { ...result, ok: false, reason: known.has(error?.message) ? error.message : "NETWORK_UNVERIFIED" };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

let scratch;
let sourceSha = null;
let baselineVerified = false;
let contentVerified = false;
let phase = "REFERENCE";
try {
  if (process.argv.length !== 2) throw new Error("NO_ARGUMENTS_EXPECTED");
  const root = await realpath(process.cwd());
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 4096 }).trim();
  const head = git("rev-parse", "HEAD");
  sourceSha = process.env.SOURCE_SHA || head;
  if (!/^[0-9a-f]{40}$/.test(sourceSha) || sourceSha !== head) throw new Error("EXACT_SOURCE_REQUIRED");
  if (git("status", "--porcelain", "--untracked-files=no")) throw new Error("CLEAN_SOURCE_REQUIRED");
  const allowlist = new Set(publishedPaths());
  if (allowlist.size !== 118 || [...baseline, ...content].some(([, file]) => !allowlist.has(file))) {
    throw new Error("REVIEWED_ALLOWLIST_CHANGED");
  }
  scratch = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), "veyrost-corporate-content-"));
  const destination = join(scratch, "site");
  const artifact = await buildPortalRelease({ root, destination, commit: sourceSha });
  if (artifact.files !== 118) throw new Error("REFERENCE_FILE_COUNT");
  const expected = new Map();
  for (const [, file] of [...baseline, ...content]) {
    const path = join(destination, file);
    const metadata = await stat(path);
    if (!metadata.isFile() || metadata.size < 1 || metadata.size > maxResponseBytes) throw new Error("REFERENCE_SIZE");
    const bytes = await readFile(path);
    if (bytes.length !== metadata.size) throw new Error("REFERENCE_CHANGED");
    expected.set(file, { bytes: bytes.length, sha256: digest(bytes) });
  }
  emit("CORPORATE_CONTENT_REFERENCE", {
    sourceSha, origin, files: artifact.files, bytes: artifact.bytes,
    artifactSha256: artifact.artifactSha256,
    scope: "Transformed source artifact; no claim about live publication."
  });
  const verifyGroup = async (name, surfaces) => {
    const results = [];
    for (const [path, file] of surfaces) {
      const result = await sample(path, file, expected.get(file));
      emit("CORPORATE_CONTENT_SAMPLE", { group: name, ...result });
      results.push(result);
    }
    return results.every(result => result.ok);
  };
  phase = "BASELINE";
  baselineVerified = await verifyGroup("baseline", baseline);
  emit(baselineVerified ? "BASELINE_PASS" : "BASELINE_FAIL", {
    sourceSha, checked: baseline.length, baselineVerified,
    contentPublication: "NOT_YET_VERIFIED",
    scope: "Six public static Auth/account surfaces only; no login or backend-readiness claim."
  });
  if (baselineVerified) {
    phase = "CONTENT";
    contentVerified = await verifyGroup("content", content);
    emit(contentVerified ? "CONTENT_PASS" : "CONTENT_FAIL", {
      sourceSha, checked: content.length, contentVerified,
      scope: "Six selected corporate discovery surfaces only; other live assets were not sampled."
    });
  }
  emit("CORPORATE_CONTENT_RELEASE_RESULT", {
    sourceSha, observedAt: new Date().toISOString(), origin,
    baselineVerified, contentVerified, authBackendTested: false, deployedByThisJob: false,
    sampled: baseline.length + (baselineVerified ? content.length : 0),
    status: baselineVerified && contentVerified ? "PASS" : "FAIL"
  });
  if (!baselineVerified || !contentVerified) process.exitCode = 1;
} catch {
  // Never print response bodies, SDK keys, source snippets or raw provider errors.
  emit("CORPORATE_CONTENT_RELEASE_RESULT", {
    sourceSha: /^[0-9a-f]{40}$/.test(sourceSha || "") ? sourceSha : null,
    observedAt: new Date().toISOString(), origin, phase,
    baselineVerified, contentVerified, authBackendTested: false, deployedByThisJob: false,
    status: "FAIL", reason: phase === "REFERENCE" ? "REFERENCE_UNVERIFIED" : "CHECK_UNVERIFIED"
  });
  process.exitCode = 1;
} finally {
  if (scratch) await rm(scratch, { recursive: true, force: true });
}
