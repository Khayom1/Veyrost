import assert from "node:assert/strict";
import test from "node:test";
import worker from "../hosting/portal-worker.mjs";
import { PRIMARY_ORIGIN, publishedPaths, transformPublicFile } from "../scripts/portal-release.mjs";

test("public release rewrites canonical, hreflang, Schema and share URLs", () => {
  const html = '<link rel="canonical" href="https://veyrost.is-a.dev/"><link rel="alternate" hreflang="tg" href="https://veyrost.is-a.dev/person-tg.html"><meta property="og:image" content="https://veyrost.is-a.dev/assets/social.svg"><script type="application/ld+json">{"@id":"https://veyrost.is-a.dev/#organization"}</script>';
  const output = transformPublicFile("index.html", Buffer.from(html)).toString();
  assert.equal(output, html.replaceAll("https://veyrost.is-a.dev", PRIMARY_ORIGIN));
});

test("public release rewrites sitemap, robots and feeds but keeps JS and nonmatching hosts", () => {
  const origin = "https://veyrost.is-a.dev";
  const text = Buffer.from(origin + "/account.html\nhttps://veyrost.is-a.dev.example/file");
  for (const path of ["sitemap.xml", "robots.txt", "feed.xml"]) {
    assert.equal(transformPublicFile(path, text).toString(), text.toString().replace(origin, PRIMARY_ORIGIN));
  }
  assert.equal(transformPublicFile("client.mjs", text), text);
});

test("public manifest includes app entry points but excludes source operations and credentials", () => {
  const paths = new Set(publishedPaths());
  for (const expected of ["index.html", "sitemap.xml", "robots.txt", "account.html", "orders.html", "moderator.html", "assets/veyrost-auth-client.mjs", "3d/index.html", "add-cars/index.html"]) assert(paths.has(expected));
  assert(![...paths].some((path) => /^(?:CNAME$|google[\da-f]+\.html$|\.|AGENT-REPORTS\/|scripts\/|supabase\/|tests\/|hosting\/)/.test(path)));
  assert.equal(paths.size, publishedPaths().length);
});

test("Workers preview is noindex and preserves .html, query strings and actual 404", async () => {
  const proxy = { ASSETS: { async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/missing") return new Response(null, { status: 404 });
    return new Response(url.pathname + url.search);
  } } };
  const preview = await worker.fetch(new Request("https://example.workers.dev/?lang=tg"), proxy);
  assert.equal(preview.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.equal(await preview.text(), "/index.html?lang=tg");
  const account = await worker.fetch(new Request("https://example.workers.dev/account.html?next=%2Forders.html"), proxy);
  assert.equal(account.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.equal(await account.text(), "/account.html?next=%2Forders.html");
  const redirect = await worker.fetch(new Request("https://www.veyrost.com/orders.html?x=y"), proxy);
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "https://veyrost.com/orders.html?x=y");
  assert.equal((await worker.fetch(new Request("https://veyrost.com/missing"), proxy)).status, 404);
});

test("migration guard temporarily sends only transaction routes to the legacy origin", async () => {
  const proxy = { ASSETS: { async fetch(request) { return new Response(new URL(request.url).pathname); } } };
  for (const path of ["/account", "/ORDERS.html/", "/moderator.html", "/dashboard/"]) {
    const response = await worker.fetch(new Request("https://veyrost.com" + path + "?next=%2Forders.html"), proxy);
    const route = path.split("/")[1].toLowerCase().replace(/\.html$/, "");
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "https://veyrost.is-a.dev/" + route + ".html?next=%2Forders.html");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
  }
  const publicPage = await worker.fetch(new Request("https://veyrost.com/projects.html"), proxy);
  assert.equal(publicPage.status, 200);
  assert.equal(await publicPage.text(), "/projects.html");
  const preview = await worker.fetch(new Request("https://preview.workers.dev/orders.html"), proxy);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.equal(await preview.text(), "/orders.html");
});

test("activated portal serves four same-origin pages, canonicalizes aliases and forbids caching/indexing", async () => {
  const env = { PORTAL_LAUNCH_MODE: "live", ASSETS: { async fetch(request) {
    const path = new URL(request.url);
    return new Response(path.pathname + path.search);
  } } };
  for (const route of ["account", "orders", "dashboard", "moderator"]) {
    const suffix = "?lang=tg&next=%2Forders.html";
    const canonical = await worker.fetch(new Request("https://veyrost.com/" + route + ".html" + suffix), env);
    assert.equal(canonical.status, 200);
    assert.match(canonical.headers.get("X-Robots-Tag"), /\bnoindex\b/);
    assert.match(canonical.headers.get("Cache-Control"), /\bno-store\b/);
    assert.equal(await canonical.text(), "/" + route + ".html" + suffix);
    const alias = await worker.fetch(new Request("https://veyrost.com/" + route.toUpperCase() + "/" + suffix), env);
    assert.equal(alias.status, 308);
    assert.equal(alias.headers.get("Location"), "https://veyrost.com/" + route + ".html" + suffix);
  }
  const home = await worker.fetch(new Request("https://veyrost.com/"), env);
  assert.equal(home.status, 200);
  assert.equal(home.headers.get("X-Robots-Tag"), null);
});
