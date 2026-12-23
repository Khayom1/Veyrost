// Exact corporate source in workerd and native ASSETS; no deployment credentials.
// Pinned API: https://github.com/cloudflare/workers-sdk/tree/miniflare%405.20261208.1/packages/miniflare/src
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPortalRelease, publishedPaths } from "./portal-release.mjs";

const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === "--live"), "Use no arguments or --live");
const liveMode = args[0] === "--live";
const origin = "https://veyrost.com";
const moduleNames = ["portal-worker.mjs", "portal-routes.mjs", "portal-assets.mjs", "portal-security.mjs"];
const settings = {
  compatibilityDate: "2026-12-06", compatibilityFlags: [],
  assets: { htmlHandling: "none", notFoundHandling: "404-page", runWorkerFirst: true, basePath: "/" },
  bindings: { ASSETS: "assets", PORTAL_LAUNCH_MODE: "live" }
};

// Independently pinned effective edge policy, not part of the production artifact.
// Observed on all 38 responses in the immutable job below and confirmed by the
// owner's read-only unchanged zone configuration. No provider policy is changed.
const liveEdgeExpectation = Object.freeze({
  origin: "https://veyrost.com", hostname: "veyrost.com",
  header: "strict-transport-security", value: "max-age=2592000",
  evidence: Object.freeze({
    observedDate: "2026-12-15",
    sourceSha: "24fa752a3760d2ac0e1602c5b10d6b7e86905ade",
    liveJob: "https://github.com/Khayom1/Veyrost/actions/runs/49609952177/job/152776518962",
    configuration: "Unchanged zone HSTS configuration verified read-only on 2026-12-15"
  })
});
const representationFixtures = [
  { mode: "utf8-html", path: "/account", type: "text/html", expectedType: "text/html; charset=utf-8",
    text: '<!doctype html><meta charset="utf-8"><script>globalThis.example = "Салом";</script>' },
  { mode: "utf8-js", path: "/assets/platform-core.mjs", type: "text/javascript", expectedType: "text/javascript; charset=utf-8",
    text: 'export const message = "Салом — café";\n' },
  { mode: "quoted-parameter", path: "/assets/platform-core.mjs",
    type: 'Text/JavaScript; note="literal; charset=inside-quoted-value"; version=1',
    expectedType: 'Text/JavaScript; note="literal; charset=inside-quoted-value"; version=1; charset=utf-8',
    text: 'export const message = "Салом";\n' },
  { mode: "explicit-charset", path: "/assets/platform-core.mjs",
    type: 'text/javascript; profile=fixture; CHARSET="iso-8859-1"',
    expectedType: 'text/javascript; profile=fixture; CHARSET="iso-8859-1"',
    text: "export const code = 1;\n" },
  { mode: "binary", path: "/assets/veyrost-logo.png", type: "image/png", expectedType: "image/png",
    bytes: [137, 80, 78, 71, 13, 10, 26, 10] }
];

const responseLimit = 2 * 1024 * 1024;
const parityHeaders = ["content-type", "content-security-policy", "x-content-type-options",
  "x-frame-options", "strict-transport-security", "referrer-policy", "permissions-policy",
  "cache-control", "x-robots-tag", "location", "retry-after", "content-range"];
const protectedPaths = [
  ["/account", "account.html"], ["/account.html?smoke=corporate-runtime", "account.html"],
  ["/orders", "orders.html"], ["/dashboard", "dashboard.html"], ["/moderator", "moderator.html"]
];
const publicPaths = [
  ["/", "index.html"], ["/products", "products.html"], ["/projects/veyrost-devkit", "project-veyrost-devkit.html"],
  ["/brief", "brief.html"], ["/brief-ru", "brief-ru.html"], ["/brief-tg", "brief-tg.html"],
  ["/press-kit.md", "press-kit.md"], ["/ads.txt", "ads.txt"], ["/assets/platform-core.mjs", "assets/platform-core.mjs"]
];
const redirects = [
  ["/projects.html?smoke=corporate-runtime", "/projects?smoke=corporate-runtime"],
  ["/orders.html?smoke=corporate-runtime", "/orders?smoke=corporate-runtime"],
  ["/account/", "/account"]
];
const missingPaths = ["/404.html", "/hosting/portal-worker.mjs", "/missing-corporate-runtime-check"];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const emit = (name, value) => console.log(name + " " + JSON.stringify(value));
const discard = body => { try { void body?.cancel().catch(() => {}); } catch {} };
let phase = "source", currentCase = null, scratch, runtime, sourceSha = null, outboundAttempts = 0;
const checks = [];
const watchdog = setTimeout(() => {
  emit("CORPORATE_RUNTIME_RESULT", { status: "FAIL", phase, currentCase, reason: "TOTAL_DEADLINE", sourceSha });
  process.exit(1);
}, 180000);
watchdog.unref();

async function bounded(work, timeoutMs = 10000) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(Error("SAMPLE_DEADLINE")); }, timeoutMs);
  });
  try { return await Promise.race([work(controller.signal), timeout]); }
  finally { clearTimeout(timer); controller.abort(); }
}

async function snapshot(response, signal) {
  const chunks = [];
  let bytes = 0, done = false;
  if (response.body) {
    const reader = response.body.getReader();
    const cancel = () => { try { void reader.cancel().catch(() => {}); } catch {} };
    signal.addEventListener("abort", cancel, { once: true });
    try {
      for (;;) {
        if (signal.aborted) throw Error("SAMPLE_DEADLINE");
        const part = await reader.read();
        if (signal.aborted) throw Error("SAMPLE_DEADLINE");
        if (part.done) { done = true; break; }
        if (!(part.value instanceof Uint8Array)) throw Error("INVALID_BODY");
        bytes += part.value.byteLength;
        if (bytes > responseLimit) throw Error("RESPONSE_TOO_LARGE");
        chunks.push(Buffer.from(part.value));
      }
    } finally {
      signal.removeEventListener("abort", cancel);
      if (!done) cancel();
      try { reader.releaseLock(); } catch {}
    }
  }
  const body = Buffer.concat(chunks, bytes);
  return {
    status: response.status,
    headers: Object.fromEntries(parityHeaders.map(name => [name, response.headers.get(name)])),
    etag: response.headers.get("etag"), lastModified: response.headers.get("last-modified"),
    acceptRanges: response.headers.get("accept-ranges"),
    cookie: response.headers.has("set-cookie"),
    bytes, sha256: digest(body), body
  };
}

function security(row) {
  assert.equal(row.cookie, false, "No cookie may be set");
  assert.equal(row.headers["x-content-type-options"], "nosniff");
  assert.equal(row.headers["strict-transport-security"], "max-age=31536000");
}
function protectedSecurity(row, html) {
  security(row);
  assert.equal(row.status, 200);
  assert.equal(row.etag, null, "Protected responses cannot retain the asset validator");
  assert.equal(row.lastModified, null);
  assert.equal(row.acceptRanges, null);
  assert.equal(row.headers["content-range"], null);
  assert.equal(row.headers["cache-control"], "private, no-store");
  assert.equal(row.headers["referrer-policy"], "no-referrer");
  assert.equal(row.headers["x-robots-tag"], "noindex, nofollow");
  const policy = row.headers["content-security-policy"] || "";
  const directives = new Map(policy.split(";").map(item => {
    const [name, ...values] = item.trim().split(/\s+/);
    return [name, values];
  }));
  assert.deepEqual(directives.get("default-src"), ["'none'"]);
  assert.deepEqual(directives.get("script-src-attr"), ["'none'"]);
  assert.deepEqual(directives.get("form-action"), ["'self'"]);
  assert.deepEqual(directives.get("frame-ancestors"), ["'self'"]);
  const script = directives.get("script-src") || [];
  assert.ok(script.includes("'self'") && !script.includes("'unsafe-inline'") && !script.includes("'unsafe-eval'"));
  // Independent Node digest of the actual trusted HTML; do not call the Worker's policy helper.
  const hashes = new Set();
  for (const tag of html.matchAll(/<script(?=\s|>)([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(tag[1])) continue;
    hashes.add("'sha256-" + createHash("sha256").update(tag[2].replace(/\r\n?/g, "\n")).digest("base64") + "'");
  }
  assert.deepEqual(new Set(script.filter(value => value.startsWith("'sha256-"))), hashes);
  assert.match(row.headers["permissions-policy"] || "", /camera=\(\).*microphone=\(\).*usb=\(\)/);
}
function sameRepresentation(actual, expected) {
  assert.equal(actual.status, expected.status);
  assert.equal(actual.bytes, expected.bytes);
  assert.equal(actual.sha256, expected.sha256);
}
function parity(actual, expected, protectedPage) {
  if (actual.cookie) return "UNEXPECTED_COOKIE";
  if (actual.status !== expected.status) return "HTTP_MISMATCH";
  for (const name of parityHeaders) if (actual.headers[name] !== expected.headers[name]) return "HEADER_MISMATCH:" + name;
  if (protectedPage && (actual.etag !== null || actual.lastModified !== null || actual.acceptRanges !== null)) return "PROTECTED_VALIDATOR";
  if (actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256) return "CONTENT_MISMATCH";
  return null;
}

// Diagnostic projection only. The strict comparator above remains unchanged.
function headerEvidence(name, value) {
  if (value === null) return null;
  if (!parityHeaders.includes(name) || typeof value !== "string") return { omitted: "UNAPPROVED_HEADER" };
  if (value.length > 2048) return { omitted: "VALUE_LIMIT", characters: value.length };
  if (name === "location") {
    try {
      const url = new URL(value, origin);
      const reviewedPaths = new Set(redirects.map(([, to]) => new URL(to, origin).pathname));
      if (url.origin !== origin || url.username || url.password || !reviewedPaths.has(url.pathname)) {
        return { omitted: "UNREVIEWED_LOCATION" };
      }
      return { value: url.origin + url.pathname, queryOmitted: !!url.search, fragmentOmitted: !!url.hash };
    } catch { return { omitted: "INVALID_LOCATION" }; }
  }
  if (name === "content-security-policy") {
    return value.replace(/\bnonce-[^\s;\']+/gi, "nonce-[redacted]")
      .replace(/\b(?:https?|wss?):\/\/[^\s;]+/gi, raw => {
        try {
          const url = new URL(raw);
          if (url.username || url.password) return "[redacted-url]";
          return url.search || url.hash ? url.origin + url.pathname + "[redacted-query-or-fragment]" : raw;
        } catch { return "[redacted-url]"; }
      });
  }
  return value;
}
function differenceEvidence(actual, expected, protectedPage) {
  return {
    expectedStatus: expected.status, expectedBytes: expected.bytes,
    headerMismatches: parityHeaders.filter(name => actual.headers[name] !== expected.headers[name])
      .map(name => ({ name, expected: headerEvidence(name, expected.headers[name]), actual: headerEvidence(name, actual.headers[name]) })),
    unexpectedCookie: actual.cookie,
    ...(protectedPage ? { protectedValidatorPresence: {
      etag: actual.etag !== null, lastModified: actual.lastModified !== null, acceptRanges: actual.acceptRanges !== null
    } } : {})
  };
}
function checkDiagnostics(reference) {
  const changed = { ...reference, cookie: true, etag: "synthetic-validator", headers: {
    ...reference.headers, "content-type": "text/plain", "strict-transport-security": "max-age=0",
    "set-cookie": "session=synthetic-cookie", authorization: "Bearer synthetic-authorization"
  } };
  const evidence = differenceEvidence(changed, reference, true);
  assert.deepEqual(evidence.headerMismatches.map(item => item.name), ["content-type", "strict-transport-security"]);
  assert.equal(evidence.unexpectedCookie, true);
  assert.equal(evidence.protectedValidatorPresence.etag, true);
  assert.doesNotMatch(JSON.stringify(evidence), /synthetic/);
  assert.notEqual(parity(changed, reference, true), null, "Diagnostics must not turn a rejected response into a pass");
  const location = headerEvidence("location", origin + "/account?code=synthetic-location#synthetic-fragment");
  assert.equal(location.value, origin + "/account");
  assert.doesNotMatch(JSON.stringify(location), /synthetic/);
  assert.deepEqual(headerEvidence("location", "https://example.invalid/private?token=synthetic"), { omitted: "UNREVIEWED_LOCATION" });
  const csp = headerEvidence("content-security-policy",
    "script-src 'nonce-synthetic-nonce'; connect-src https://example.invalid/?token=synthetic-query");
  assert.doesNotMatch(csp, /synthetic/);
  assert.deepEqual(headerEvidence("content-type", "x".repeat(2049)), { omitted: "VALUE_LIMIT", characters: 2049 });
  assert.deepEqual(headerEvidence("set-cookie", "session=synthetic"), { omitted: "UNAPPROVED_HEADER" });
  assert.equal(parity(reference, reference, true), null, "A matching response still passes");
  return 4;
}


function referenceAtEdge(native, requestUrl) {
  const url = new URL(requestUrl);
  assert.equal(url.origin, liveEdgeExpectation.origin, "The edge expectation is origin-bound");
  assert.equal(url.hostname, liveEdgeExpectation.hostname);
  assert.equal(url.username, "");
  assert.equal(url.password, "");
  return { ...native, headers: { ...native.headers, [liveEdgeExpectation.header]: liveEdgeExpectation.value } };
}
function checkEdgeExpectation(native) {
  const expected = referenceAtEdge(native, origin + "/account");
  const controls = ["native one-year assertion retained"];
  assert.equal(native.headers["strict-transport-security"], "max-age=31536000");
  const cases = [
    ["exact pinned age", "max-age=2592000", true],
    ["missing HSTS", null, false], ["disabled HSTS", "max-age=0", false],
    ["native age is not the edge age", "max-age=31536000", false],
    ["different edge age", "max-age=2592001", false],
    ["unexpected subdomain directive", "max-age=2592000; includeSubDomains", false],
    ["unexpected preload directive", "max-age=2592000; preload", false]
  ];
  for (const [name, value, accepted] of cases) {
    const actual = { ...expected, headers: { ...expected.headers, "strict-transport-security": value } };
    assert.equal(parity(actual, expected, true), accepted ? null : "HEADER_MISMATCH:strict-transport-security", name);
    controls.push(name);
  }
  for (const url of ["http://veyrost.com/account", "https://example.invalid/account"]) {
    assert.throws(() => referenceAtEdge(native, url));
    controls.push("reject foreign origin " + new URL(url).origin);
  }
  const weak = { ...expected, headers: { ...expected.headers,
    "content-security-policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" } };
  assert.equal(parity(weak, expected, true), "HEADER_MISMATCH:content-security-policy");
  controls.push("reject old protected HEAD CSP");
  const omitted = { ...expected, headers: { ...expected.headers, "content-type": "text/html" } };
  assert.equal(parity(omitted, expected, true), "HEADER_MISMATCH:content-type");
  controls.push("reject missing UTF-8 charset");
  return controls;
}

function comparatorControls(reference) {
  const clone = () => ({ ...reference, headers: { ...reference.headers } });
  assert.equal(parity(clone(), reference, false), null);
  const body = clone(); body.sha256 = "0".repeat(64);
  assert.equal(parity(body, reference, false), "CONTENT_MISMATCH");
  const csp = clone(); csp.headers["content-security-policy"] = null;
  assert.equal(parity(csp, reference, false), "HEADER_MISMATCH:content-security-policy");
  const redirect = clone(); redirect.headers.location = origin + "/unexpected";
  assert.equal(parity(redirect, reference, false), "HEADER_MISMATCH:location");
  const cookie = clone(); cookie.cookie = true;
  assert.equal(parity(cookie, reference, false), "UNEXPECTED_COOKIE");
  return 5;
}

try {
  const root = await realpath(process.cwd());
  const git = (...args) => execFileSync("git", args, { cwd: root, maxBuffer: 256 * 1024 });
  const head = git("rev-parse", "HEAD").toString("utf8").trim();
  sourceSha = process.env.CORPORATE_SOURCE_SHA || head;
  assert.match(sourceSha, /^[0-9a-f]{40}$/);
  assert.equal(sourceSha, head, "Exact checked-out source is required");
  assert.equal(git("status", "--porcelain", "--untracked-files=no").toString("utf8"), "");
  const require = createRequire(import.meta.url);
  const { Miniflare } = require("miniflare");
  const miniflareVersion = require("miniflare/package.json").version;
  const workerdVersion = createRequire(require.resolve("miniflare"))("workerd/package.json").version;
  assert.equal(miniflareVersion, "5.20261208.1");
  assert.equal(workerdVersion, "1.20261208.1");
  assert.equal(process.env.MINIFLARE_WORKERD_PATH, undefined, "The runtime cannot be replaced");

  scratch = await mkdtemp(join(tmpdir(), "veyrost-corporate-runtime-"));
  const destination = join(scratch, "assets");
  const artifact = await buildPortalRelease({ root, destination, commit: sourceSha });
  assert.equal(artifact.files, 119);
  const files = publishedPaths();
  assert.equal(new Set(files).size, 119);
  const assetManifest = [], assetBytes = new Map();
  let utf8AssetFiles = 0;
  for (const path of files) {
    const metadata = await lstat(join(destination, path));
    assert.ok(metadata.isFile() && metadata.size > 0 && metadata.size <= responseLimit);
    const bytes = await readFile(join(destination, path));
    assert.equal(bytes.length, metadata.size);
    if (/\.(?:html|css|m?js|xml|txt|md|svg)$/.test(path)) {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      utf8AssetFiles++;
    }
    assetBytes.set(path, bytes);
    assetManifest.push({ path, bytes: bytes.length, sha256: digest(bytes) });
  }
  assert.equal(assetManifest.reduce((sum, file) => sum + file.bytes, 0), artifact.bytes);
  assert.equal(digest(JSON.stringify(assetManifest)), artifact.artifactSha256);
  const modules = {}, moduleManifest = [];
  for (const name of moduleNames) {
    const path = "hosting/" + name;
    const entry = git("ls-tree", sourceSha, "--", path).toString("utf8");
    const match = /^100644 blob ([0-9a-f]{40})\t/.exec(entry);
    assert.ok(match, "Only the four regular tracked modules are admitted");
    const bytes = git("cat-file", "blob", sourceSha + ":" + path);
    assert.ok(bytes.length > 0 && bytes.length <= 128 * 1024);
    modules[name] = { type: "esm", contents: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
    moduleManifest.push({ path, gitBlobSha: match[1], bytes: bytes.length, sha256: digest(bytes) });
  }
  const manifest = {
    sourceSha, settings, modules: moduleManifest, assets: assetManifest,
    assetsArtifactSha256: artifact.artifactSha256,
    sourceArtifactSha256: digest(JSON.stringify({ settings, modules: moduleManifest, assets: assetManifest }))
  };
  emit("CORPORATE_RUNTIME_MANIFEST", manifest);
  const edgeExpectationSha256 = digest(JSON.stringify(liveEdgeExpectation));
  emit("CORPORATE_LIVE_EDGE_EXPECTATION", { ...liveEdgeExpectation, edgeExpectationSha256 });

  const denyOutbound = { type: "fetcher", handler: () => {
    outboundAttempts++;
    return new Response("Outbound denied by corporate acceptance", { status: 502 });
  } };
  const dev = { rootPath: scratch, cacheAPI: false, unsafeRegisterWorker: false, outboundService: denyOutbound };
  const productionConfig = {
    name: "corporate-runtime-release", compatibilityDate: settings.compatibilityDate, compatibilityFlags: [],
    env: { ASSETS: { type: "assets" }, PORTAL_LAUNCH_MODE: { type: "text", value: "live" } },
    assets: { directory: destination, hasUserWorker: true, ...settings.assets },
    manifest: { mainModule: "portal-worker.mjs", modulesRoot: join(root, "hosting"), modules }
  };
  const workers = [{ config: productionConfig, dev }];
  if (!liveMode) {
    // Only this isolated sibling replaces ASSETS with a deterministic failure provider.
    // Its production module bytes are identical; this fixture is never deployed.
    workers.push({
      config: { ...productionConfig, name: "corporate-fault-release", assets: undefined,
        env: { ASSETS: { type: "worker", worker: "corporate-asset-faults" }, PORTAL_LAUNCH_MODE: { type: "text", value: "live" } } }, dev
    });
    workers.push({
      config: { name: "corporate-asset-faults", compatibilityDate: settings.compatibilityDate, env: {},
        manifest: { mainModule: "fault.mjs", modulesRoot: scratch, modules: { "fault.mjs": { type: "esm", contents:
          "const representations=" + JSON.stringify(representationFixtures.map(item => ({
            mode: item.mode, type: item.type, bytes: item.bytes || [...Buffer.from(item.text)]
          }))) + ";" +
          'export default {fetch(request) { const mode=request.headers.get("x-corporate-fixture");' +
          'const item=representations.find(item=>item.mode===mode);if(item){const bytes=new Uint8Array(item.bytes);' +
          'const middle=Math.max(1,Math.floor(bytes.length/2));const stream=new ReadableStream({start(c){c.enqueue(bytes.subarray(0,middle));c.enqueue(bytes.subarray(middle));c.close();}});' +
          'return new Response(request.method==="HEAD"?null:stream,{headers:{"content-type":item.type}});}' +
          'if(mode==="throw")throw Error("synthetic asset provider failure");' +
          'if(mode==="broken")return new Response(new ReadableStream({start(c){c.error(Error("synthetic broken body"));}}),{headers:{"content-type":"text/html"}});' +
          'if(mode==="conditional")return new Response(null,{status:304,headers:{etag:"synthetic"}});' +
          'return new Response("synthetic-provider-detail",{status:mode==="partial"?206:200,headers:{"content-type":mode==="media"?"text/plain":"text/html",...(mode==="partial"?{"content-range":"bytes 0-24/100"}:{})}});}}'
        } } } }, dev
    });
  }
  phase = "runtime-start";
  runtime = new Miniflare({
    host: "127.0.0.1", port: 0, cf: false, enableDevRegistry: false,
    unsafeLocalExplorer: false, unsafeObservability: false, logRequests: false, workers
  });
  await bounded(() => runtime.ready, 20000);
  const bindings = await runtime.getBindings("corporate-runtime-release");
  assert.deepEqual(Object.keys(bindings).sort(), ["ASSETS", "PORTAL_LAUNCH_MODE"]);
  assert.equal(bindings.PORTAL_LAUNCH_MODE, "live");

  const fetchLocal = (path, method = "GET", headers = {}) => bounded(async signal => {
    const response = await runtime.dispatchFetch(origin + path, { method, headers, redirect: "manual", signal });
    return snapshot(response, signal);
  });
  const surfaces = [
    ...[...protectedPaths, ...publicPaths].flatMap(([path, file]) => ["GET", "HEAD"].map(method => ({ path, method, file, status: 200, protectedPage: protectedPaths.some(item => item[0] === path) }))),
    ...redirects.flatMap(([path, to]) => ["GET", "HEAD"].map(method => ({ path, method, status: 308, to }))),
    ...missingPaths.flatMap(path => ["GET", "HEAD"].map(method => ({ path, method, status: 404, file: "404.html" })))
  ];
  const references = [];
  phase = "native-assets";
  for (const item of surfaces) {
    currentCase = item.method + " " + item.path;
    const row = await fetchLocal(item.path, item.method, { "Accept-Encoding": "identity" });
    security(row);
    assert.equal(row.status, item.status);
    if (item.protectedPage) protectedSecurity(row, assetBytes.get(item.file).toString("utf8"));
    if (item.to) assert.equal(row.headers.location, origin + item.to);
    else {
      assert.equal(row.headers.location, null);
      assert.equal(row.bytes, item.method === "HEAD" ? 0 : assetBytes.get(item.file).length);
      assert.equal(row.sha256, digest(item.method === "HEAD" ? Buffer.alloc(0) : assetBytes.get(item.file)));
    }
    if (item.method === "HEAD") assert.equal(row.bytes, 0);
    if (item.status === 404) {
      assert.equal(row.headers["cache-control"], "no-store");
      assert.equal(row.headers["x-robots-tag"], "noindex, nofollow");
    }
    references.push({ item, row });
    checks.push({ group: "native-assets", method: item.method, path: item.path, status: row.status });
  }
  const parityControls = comparatorControls(references[0].row);
  const diagnosticControls = checkDiagnostics(references[0].row);
  const edgeControls = checkEdgeExpectation(references[0].row);

  if (liveMode) {
    phase = "live-read-only";
    const results = [], expires = performance.now() + 120000;
    for (const { item, row: nativeExpected } of references) {
      const expected = referenceAtEdge(nativeExpected, origin + item.path);
      currentCase = item.method + " " + item.path;
      const remaining = Math.floor(expires - performance.now());
      if (remaining < 1) break;
      const result = await bounded(async signal => {
        // Literal origin, no credentials/body, and manual redirects. There are no live POSTs.
        const url = origin + item.path;
        const response = await fetch(url, { method: item.method, redirect: "manual", credentials: "omit",
          cache: "no-store", headers: { "Accept-Encoding": "identity" }, signal });
        if (response.redirected || response.url !== url) { discard(response.body); return { ok: false, reason: "ROUTE_MISMATCH" }; }
        const actual = await snapshot(response, signal);
        const reason = parity(actual, expected, item.protectedPage);
        return { ok: !reason, ...(reason ? { reason, ...differenceEvidence(actual, expected, item.protectedPage) } : {}), status: actual.status,
          bytes: actual.bytes, sha256: actual.sha256, expectedSha256: expected.sha256 };
      }, Math.min(10000, remaining)).catch(() => ({ ok: false, reason: "SAMPLE_UNVERIFIED" }));
      results.push({ method: item.method, path: item.path, ...result });
    }
    const complete = results.length === references.length;
    const matched = results.filter(result => result.ok).length;
    const passed = complete && matched === references.length && outboundAttempts === 0;
    emit("CORPORATE_RUNTIME_RESULT", {
      status: passed ? "PASS" : "FAIL", mode: "live-read-only", sourceSha,
      sourceArtifactSha256: manifest.sourceArtifactSha256, assetsArtifactSha256: manifest.assetsArtifactSha256,
      expected: references.length, checked: results.length, matched, complete, results, outboundAttempts, diagnosticControls,
      liveEdgeExpectation, edgeExpectationSha256, edgeControls,
      providerWrites: 0, scope: "Public static GET/HEAD source parity with a separately pinned hostname edge HSTS expectation; no login, Auth API, database, or Account activation"
    });
    if (!passed) process.exitCode = 1;
  } else {
    phase = "conditional-and-range";
    // Native ASSETS validators are local path/mtime identifiers, not production content hashes.
    // Match each provider's own ETag; never compare local and production ETag values.
    for (const [path, file] of protectedPaths) {
      currentCase = "protected conditional GET/HEAD " + path;
      const direct = await bounded(async signal => snapshot(await bindings.ASSETS.fetch(origin + "/" + file), signal));
      assert.equal(direct.status, 200);
      assert.ok(direct.etag);
      const conditional = { Range: "bytes=0-5", "If-Range": direct.etag, "If-None-Match": direct.etag,
        "If-Modified-Since": "Wed, 31 Dec 2098 00:00:00 GMT", "If-Match": direct.etag,
        "If-Unmodified-Since": "Thu, 01 Jan 1970 00:00:00 GMT" };
      const notModified = await bounded(async signal => snapshot(await bindings.ASSETS.fetch(origin + "/" + file,
        { headers: { "If-None-Match": direct.etag } }), signal));
      assert.equal(notModified.status, 304, "The native provider must exercise a real conditional response");
      for (const method of ["GET", "HEAD"]) {
        const row = await fetchLocal(path, method, conditional);
        protectedSecurity(row, assetBytes.get(file).toString("utf8"));
        assert.equal(row.bytes, method === "HEAD" ? 0 : assetBytes.get(file).length);
        assert.equal(row.sha256, digest(method === "HEAD" ? Buffer.alloc(0) : assetBytes.get(file)));
        checks.push({ group: "protected-conditional", path, method, status: row.status });
      }
    }
    const path = "/assets/platform-core.mjs";
    const direct = await bounded(async signal => snapshot(await bindings.ASSETS.fetch(origin + path), signal));
    assert.ok(direct.etag);
    for (const headers of [{ "If-None-Match": direct.etag }, { Range: "bytes=0-5" }]) {
      currentCase = "public native " + Object.keys(headers)[0];
      const provider = await bounded(async signal => snapshot(await bindings.ASSETS.fetch(origin + path, { headers }), signal));
      const portal = await fetchLocal(path, "GET", headers);
      sameRepresentation(portal, provider);
      assert.equal(portal.etag, provider.etag);
      assert.equal(portal.headers["content-range"], provider.headers["content-range"]);
      if (headers["If-None-Match"]) assert.equal(portal.status, 304);
      // The pinned native provider may ignore Range with a full 200. Require exact
      // provider parity here; a real 206 is separately injected through workerd below.
      checks.push({ group: "public-provider-parity", path, method: "GET", request: Object.keys(headers)[0], status: portal.status });
    }

    phase = "provider-faults";
    const faultWorker = await runtime.getWorker("corporate-fault-release");
    const fault = (path, method, mode) => bounded(async signal => snapshot(await faultWorker.fetch(origin + path,
      { method, redirect: "manual", headers: { "x-corporate-fixture": mode }, signal }), signal));
    phase = "utf8-representations";
    for (const fixture of representationFixtures) {
      let getPolicy;
      const bytes = fixture.bytes ? Buffer.from(fixture.bytes) : Buffer.from(fixture.text);
      for (const method of ["GET", "HEAD"]) {
        currentCase = fixture.mode + " " + method + " " + fixture.path;
        const row = await fault(fixture.path, method, fixture.mode);
        security(row);
        assert.equal(row.status, 200);
        assert.equal(row.headers["content-type"], fixture.expectedType, "Preserve essence and explicit parameters");
        assert.equal(row.bytes, method === "HEAD" ? 0 : bytes.length);
        assert.equal(row.sha256, digest(method === "HEAD" ? Buffer.alloc(0) : bytes));
        if (fixture.path === "/account") {
          protectedSecurity(row, fixture.text);
          if (method === "GET") getPolicy = row.headers["content-security-policy"];
          else assert.equal(row.headers["content-security-policy"], getPolicy, "Protected HEAD retains the full computed CSP");
        }
        checks.push({ group: "utf8-representation", mode: fixture.mode, method, path: fixture.path,
          status: row.status, contentType: row.headers["content-type"] });
      }
    }
    phase = "provider-faults";
    for (const mode of ["partial", "conditional", "media", "broken", "throw"]) {
      for (const method of ["GET", "HEAD"]) {
        currentCase = mode + " " + method + " /account";
        const row = await fault("/account", method, mode);
        security(row);
        assert.equal(row.status, 503);
        assert.equal(row.headers.location, null);
        assert.equal(row.headers["cache-control"], "no-store");
        assert.equal(row.headers["retry-after"], "60");
        assert.equal(row.headers["x-frame-options"], "DENY");
        assert.equal(row.headers["content-security-policy"], "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
        assert.doesNotMatch(row.body.toString("utf8"), /synthetic/);
        if (method === "HEAD") assert.equal(row.bytes, 0);
        checks.push({ group: "fault-provider", mode, method, path: "/account", status: row.status });
      }
    }
    for (const method of ["GET", "HEAD"]) {
      currentCase = "unavailable 404 " + method;
      const row = await fault("/missing-corporate-runtime-check", method, "throw");
      assert.equal(row.status, 404);
      assert.equal(row.headers["cache-control"], "no-store");
      assert.doesNotMatch(row.body.toString("utf8"), /synthetic/);
      if (method === "HEAD") assert.equal(row.bytes, 0);
      checks.push({ group: "fault-provider", mode: "throw", method, path: "/missing-corporate-runtime-check", status: 404 });
    }
    currentCase = "public partial representation";
    const partial = await fault(path, "GET", "partial");
    assert.equal(partial.status, 206);
    assert.equal(partial.headers["content-range"], "bytes 0-24/100");
    assert.equal(partial.body.toString("utf8"), "synthetic-provider-detail");
    checks.push({ group: "fault-provider", mode: "partial", method: "GET", path, status: 206 });
    assert.equal(outboundAttempts, 0, "Unexpected outbound requests are forbidden");
    emit("CORPORATE_RUNTIME_RESULT", {
      status: "PASS", mode: "local-workerd", sourceSha,
      sourceArtifactSha256: manifest.sourceArtifactSha256, assetsArtifactSha256: manifest.assetsArtifactSha256,
      runtime: { miniflare: miniflareVersion, workerd: workerdVersion, settings, outboundAttempts },
      nativeAssetFiles: 119, utf8AssetFiles, productionModules: 4, checks, parityControls, diagnosticControls,
      liveEdgeExpectation, edgeExpectationSha256, edgeControls, deployed: false,
      scope: "Native ASSETS plus explicitly isolated failure provider; no production or backend-readiness claim"
    });
  }
} catch (error) {
  // Only bounded labels and error class/code; never response bodies or provider details.
  emit("CORPORATE_RUNTIME_RESULT", { status: "FAIL", sourceSha, phase, currentCase,
    reason: /^[A-Z0-9_]+$/.test(error?.code || "") ? error.code : "CHECK_UNVERIFIED",
    errorType: /^[A-Za-z]+$/.test(error?.name || "") ? error.name : "Error" });
  process.exitCode = 1;
} finally {
  try { if (runtime) await bounded(() => runtime.dispose(), 10000); }
  catch { process.exitCode = 1; emit("CORPORATE_RUNTIME_CLEANUP", { status: "FAIL" }); }
  if (scratch) await rm(scratch, { recursive: true, force: true });
  clearTimeout(watchdog);
}
