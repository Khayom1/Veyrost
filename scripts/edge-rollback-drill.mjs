import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createPublicKey, verify } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const rollbackCommit = "1639f807f1ac72a527b08be6b40b1f93c19ed140";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const json = (status, value) => Response.json(value, { status });
const importAt = (root, file) => import(pathToFileURL(resolve(root, "supabase/functions", file)));

export async function rehearseEdgeRollback({ authOrigin, key, credentials, subject, productToken, localFetch }) {
  assert.ok(["http://127.0.0.1:54321", "http://localhost:54321"].includes(authOrigin), "Disposable local Auth only");
  const issuer = authOrigin + "/auth/v1";
  const temporary = await mkdtemp(resolve(tmpdir(), "veyrost-edge-rollback-"));
  let server;
  try {
    const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    assert.match(sha, /^[0-9a-f]{40}$/);
    const archive = execFileSync("git", ["archive", rollbackCommit, "supabase/functions"], { maxBuffer: 16 * 1024 * 1024 });
    execFileSync("tar", ["-xf", "-", "-C", temporary], { input: archive });
    const runtimePath = "supabase/functions/veyrost-auth/auth-core.ts";
    const candidateBytes = await readFile(runtimePath);
    for (const path of [runtimePath,"supabase/functions/veyrost-proxy/proxy-core.ts","supabase/functions/_shared/direct-session.ts"]) {
      assert.equal(hash(await readFile(path)), hash(execFileSync("git", ["show", sha + ":" + path])));
    }
    assert.notEqual(hash(candidateBytes), hash(await readFile(resolve(temporary, runtimePath))), "Need distinct candidate and rollback runtimes");

    const settings = { SUPABASE_URL: authOrigin, SUPABASE_PUBLISHABLE_KEY: key };
    const env = { get: name => settings[name] };
    const authFetch = (url, options) => {
      const target = new URL(url);
      assert.equal(target.origin, authOrigin, "No hosted Auth calls");
      assert.ok(target.pathname.startsWith("/auth/v1/"), "No non-Auth calls");
      return localFetch(target, { ...options, redirect: "error" });
    };
    const jwks = await authFetch(issuer + "/.well-known/jwks.json", {
      headers: { apikey: key }, signal: AbortSignal.timeout(10_000)
    });
    assert.equal(jwks.status, 200);
    const { keys } = await jwks.json();
    assert.ok(Array.isArray(keys) && keys.length > 0);
    function signedClaims(token) {
      try {
        const parts = token.split(".");
        if (parts.length !== 3) return null;
        const [h, p, sig] = parts;
        const header = JSON.parse(Buffer.from(h, "base64url"));
        const jwk = keys.find(k => k.kid === header.kid && k.crv === "P-256");
        if (header.alg !== "ES256" || !jwk ||
            !verify("sha256", Buffer.from(h + "." + p), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))) return null;
        const claims = JSON.parse(Buffer.from(p, "base64url"));
        return claims.iss === issuer && Number.isSafeInteger(claims.exp) && claims.exp > Date.now() / 1000 ? claims : null;
      } catch { return null; }
    }

    async function runtime(root, { proxyRoot = root, disabled = false } = {}) {
      const { createAuthHandler } = await importAt(root, "veyrost-auth/auth-core.ts");
      const { createProxyHandler } = await importAt(proxyRoot, "veyrost-proxy/proxy-core.ts");
      const proxyEnv = { get: name => name === "VEYROST_PROXY_DISABLED" && disabled ? "true" : env.get(name) };
      return {
        auth: createAuthHandler({ env, fetchImpl: authFetch }),
        proxy: createProxyHandler({ env: proxyEnv, authFetchImpl: authFetch, fetchImpl: async () => { throw Error("External provider is outside this drill"); } }),
      };
    }
    const candidate = await runtime(process.cwd());
    // Roll back Auth independently. The historical proxy only checks a JWT and
    // cannot satisfy revoked-session admission, so never put it back in service.
    const rollback = await runtime(temporary, { proxyRoot: process.cwd() });
    const quarantine = await runtime(temporary, { proxyRoot: process.cwd(), disabled: true });
    let active = candidate;
    server = createServer(async (incoming, outgoing) => {
      try {
        const selected = active;
        const validPath = incoming.url === "/auth" || incoming.url === "/proxy";
        if (incoming.method !== "POST" || !validPath) { outgoing.writeHead(404).end(); return; }
        const headers = new Headers();
        if (typeof incoming.headers.authorization === "string") headers.set("authorization", incoming.headers.authorization);
        if (typeof incoming.headers.apikey === "string") headers.set("apikey", incoming.headers.apikey);
        const chunks = [];
        let bytes = 0;
        for await (const chunk of incoming) {
          bytes += chunk.length;
          if (bytes > 16_384) { outgoing.writeHead(413).end(); return; }
          chunks.push(chunk);
        }
        const request = new Request("http://127.0.0.1" + incoming.url, { method: "POST", headers, body: Buffer.concat(chunks) });
        const token = headers.get("authorization")?.replace(/^Bearer /, "") || "";
        // This local ingress verifies real Auth signatures. It is not the hosted gateway.
        const response = incoming.url === "/auth" ? await selected.auth(request)
          : !signedClaims(token) ? json(401, { error: "fixture_gateway_denied" })
          : await selected.proxy(request);
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      } catch { outgoing.writeHead(500).end(); }
    });
    await new Promise((ok, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ok); });
    const addr = server.address();
    const endpoint = "http://127.0.0.1:" + addr.port;
    const post = (path, body, token) => localFetch(endpoint + path, {
      method: "POST", signal: AbortSignal.timeout(15_000), redirect: "error",
      headers: { apikey: key, "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) },
      body: JSON.stringify(body),
    });
    const health = token => post("/proxy", { action: "health" }, token);
    const refresh = session => post("/auth", { action: "refresh", refresh_token: session.refresh_token });
    const delegated = signedClaims(productToken);
    assert.ok(delegated && delegated.sub === subject && typeof delegated.client_id === "string" && delegated.client_id.length > 0,
      "Product JWT must be a real OAuth grant for this same fixture identity");
    async function phase(label) {
      const login = await post("/auth", { action: "sign_in", ...credentials, captchaToken: "local-fixture-only" });
      assert.equal(login.status, 200, label + ": real Auth sign-in");
      const session = await login.json();
      const reply = signedClaims(session.access_token);
      assert.ok(reply && reply.sub === subject && !Object.hasOwn(reply, "client_id"), label + ": first-party JWT");
      assert.equal((await health(session.access_token)).status, 200, label + ": first-party Edge access");
      assert.equal((await health()).status, 401, label + ": missing JWT refused");
      const scoped = await health(productToken);
      assert.equal(scoped.status, 401, label + ": signed product JWT denied");
      assert.equal((await scoped.json()).error, "authenticated_user_required", label + ": denial at handler, not ingress");
      const end = await post("/auth", { action: "sign_out", access_token: session.access_token, scope: "local" });
      assert.equal(end.status, 200, label + ": upstream logout confirmed");
      assert.equal((await health(session.access_token)).status, 401, label + ": revoked access JWT refused before expiry");
      assert.ok([400, 401, 403].includes((await refresh(session)).status), label + ": revoked refresh refused");
      return session;
    }

    const stopped = await phase("candidate");
    active = quarantine;
    const held = await health(stopped.access_token);
    assert.equal(held.status, 503, "Proxy maintenance must refuse a gateway-valid token");
    assert.deepEqual(await held.json(), { error: "proxy_unavailable" });
    active = rollback;
    assert.ok([400, 401, 403].includes((await refresh(stopped)).status), "Rollback must not restore a revoked session");
    assert.equal((await health(stopped.access_token)).status, 401, "Auth rollback must retain revoked-access denial");
    await phase("Auth rollback with retained guarded proxy");
    console.log("PASS Edge rollback Auth " + sha + " -> " + rollbackCommit + "; proxy retained at " + sha + ": same loopback route, real Auth login and logout, signed JWT, scoped product denial, revoked access and refresh refused, proxy quarantine verified");
  } finally {
    try { if (server?.listening) await new Promise(ok => server.close(ok)); }
    finally { await rm(temporary, { recursive: true, force: true }); }
  }
}
