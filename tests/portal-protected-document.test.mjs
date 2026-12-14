import assert from "node:assert/strict";
import test from "node:test";
import worker from "../hosting/portal-worker.mjs";
import { documentPolicy } from "../hosting/portal-security.mjs";

const origin = "https://veyrost.com";
const html = "<!doctype html><title>Fixture</title><script>window.fixture = true;</script>";
const protectedPaths = ["/account", "/account.html?code=fixture", "/orders", "/dashboard", "/moderator"];
const conditional = {
  range: "bytes=0-5",
  "if-range": '"fixture"',
  "if-none-match": '"fixture"',
  "if-modified-since": "Thu, 01 Jan 1970 00:00:00 GMT",
  "if-match": '"fixture"',
  "if-unmodified-since": "Thu, 01 Jan 1970 00:00:00 GMT",
};
const provider = fetch => ({ ASSETS: { fetch } });
const request = (path, method = "GET", headers = {}) => new Request(origin + path, { method, headers });

test("protected GET and HEAD use the complete credential-free HTML representation and identical CSP", async () => {
  const policy = await documentPolicy(html);
  for (const path of protectedPaths) {
    for (const method of ["GET", "HEAD"]) {
      const response = await worker.fetch(request(path, method, {
        ...conditional, cookie: "fixture", authorization: "Bearer fixture", referer: origin + "/?code=fixture",
      }), provider(upstream => {
        assert.equal(upstream.method, "GET", "HEAD still needs the complete asset for its script policy");
        assert.equal(new URL(upstream.url).search, "");
        for (const name of ["cookie", "authorization", "referer", ...Object.keys(conditional)]) {
          assert.equal(upstream.headers.get(name), null, name);
        }
        return new Response(html, { headers: {
          "content-type": "text/html; charset=utf-8", etag: '"fixture"',
          "last-modified": "Thu, 01 Jan 1970 00:00:00 GMT", "accept-ranges": "bytes",
          "content-length": String(Buffer.byteLength(html)),
        } });
      }));
      assert.equal(response.status, 200, path + " " + method);
      assert.equal(response.headers.get("content-security-policy"), policy);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      for (const name of ["etag", "last-modified", "accept-ranges", "content-length"]) {
        assert.equal(response.headers.get(name), null, name);
      }
      assert.equal(await response.text(), method === "HEAD" ? "" : html);
    }
  }
});

test("protected pages reject partial, conditional, empty-status and failed provider responses", async () => {
  for (const status of [204, 206, 302, 304, 404, 500]) {
    for (const method of ["GET", "HEAD"]) {
      const response = await worker.fetch(request("/account", method), provider(() => new Response(
        [204, 304].includes(status) ? null : "private-provider-fixture",
        { status, headers: { "content-type": "text/html", location: "https://example.invalid/private-fixture" } },
      )));
      assert.equal(response.status, 503, status + " " + method);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("location"), null);
      assert.match(response.headers.get("content-security-policy"), /default-src 'none'/);
      assert.match(response.headers.get("x-robots-tag"), /noindex/);
      assert.doesNotMatch(await response.text(), /private-provider-fixture/);
    }
  }
});

test("a status-200 response cannot bypass protection with an invalid content type or content range", async () => {
  for (const headers of [
    { "content-type": "text/plain" },
    { "content-type": "text/html-invalid" },
    { "content-type": "" },
    { "content-type": "text/html", "content-range": "bytes 0-10/100" },
  ]) {
    let cancelled = false;
    const body = new ReadableStream({ cancel() { cancelled = true; } });
    const response = await worker.fetch(request("/orders"), provider(() => new Response(body, { headers })));
    assert.equal(response.status, 503);
    assert.equal(cancelled, true, "Rejected provider bodies must be discarded");
  }
});

test("protected document body failures never return partial HTML or provider error details", async () => {
  for (const method of ["GET", "HEAD"]) {
    const body = new ReadableStream({ start(controller) { controller.error(Error("private-provider-fixture")); } });
    const response = await worker.fetch(request("/dashboard", method), provider(() => new Response(body, {
      headers: { "content-type": "text/html" },
    })));
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /private-provider-fixture/);
  }
});

test("public assets preserve conditional and range behavior", async () => {
  for (const status of [206, 304]) {
    const response = await worker.fetch(request("/assets/platform-core.mjs", "GET", conditional), provider(upstream => {
      for (const [name, value] of Object.entries(conditional)) assert.equal(upstream.headers.get(name), value);
      return new Response(status === 304 ? null : "export", { status, headers: {
        "content-type": "application/javascript", etag: '"public-fixture"',
        ...(status === 206 ? { "content-range": "bytes 0-5/100" } : {}),
      } });
    }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("etag"), '"public-fixture"');
    assert.equal(await response.text(), status === 304 ? "" : "export");
  }
});

test("known asset failures return a private 503 while genuinely unknown routes retain 404", async () => {
  for (const fetch of [
    () => { throw Error("private-provider-fixture"); },
    () => new Response("private-provider-fixture", { status: 500 }),
  ]) {
    for (const path of ["/", "/account", "/assets/platform-core.mjs", "/missing-fixture"]) {
      for (const method of ["GET", "HEAD"]) {
        const response = await worker.fetch(request(path, method), provider(fetch));
        assert.equal(response.status, path === "/missing-fixture" ? 404 : 503);
        assert.equal(response.headers.get("cache-control"), "no-store");
        const body = await response.text();
        assert.doesNotMatch(body, /private-provider-fixture/);
        if (method === "HEAD") assert.equal(body, "");
      }
    }
  }
});
