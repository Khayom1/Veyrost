import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const origin = "https://veyrost.com";
const attempts = 6;
const waitMs = 15_000;
const timeoutMs = 10_000;
const robotsMeta = /<meta\b(?=[^>]*\bname=["'](?:robots|googlebot)["'])(?=[^>]*\bcontent=["'][^"']*\bnoindex\b)[^>]*>/i;
const canonicalTag = /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/gi;

export async function checkPublicEdge(fetcher = fetch) {
  const request = (url) => fetcher(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  const page = async (path, inspect) => {
    const response = await request(origin + path);
    assert.equal(response.status, 200, "HTTPS status");
    assert.doesNotMatch(response.headers.get("x-robots-tag") ?? "", /\bnoindex\b/i, "response must permit indexing");
    await inspect(await response.text());
  };
  const html = (path) => page(path, (body) => {
    assert.doesNotMatch(body, robotsMeta, "HTML must permit indexing");
    const canonicals = [...(body.match(canonicalTag) ?? [])].map((tag) => tag.match(/\bhref=["']([^"']+)["']/i)?.[1]);
    assert.deepEqual(canonicals, [origin + path], "canonical URL");
  });
  const redirect = async (source, code, destination, guarded = false) => {
    const response = await request(source);
    assert.equal(response.status, code, "redirect status");
    assert.equal(response.headers.get("location"), destination, "redirect destination including query");
    if (guarded) {
      assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/i, "temporary redirect must not be cached");
      assert.match(response.headers.get("x-robots-tag") ?? "", /\bnoindex\b/i, "temporary redirect must not be indexed");
    }
  };
  const checks = [
    ["apex home", () => html("/")],
    ["projects", () => html("/projects")],
    ...["/services", "/services-ru", "/services-tg", "/contact", "/privacy", "/terms",
      "/projects/shahrvand", "/projects/bozorcha", "/projects/aura", "/projects/skillguard",
      "/projects/veyrost-devkit", "/research", "/research-ru", "/research-tg",
      "/person", "/person-ru", "/person-tg"].map(path => ["public page " + path, () => html(path)]),
    ...["/feed.xml", "/feed-ru.xml", "/feed-tg.xml"].map(path => ["feed " + path, () => page(path, body => {
      assert.match(body, /<feed(?:\s|>)/i, "Atom feed expected");
      assert.doesNotMatch(body, /https:\/\/veyrost\.is-a\.dev(?:[/"'<\s]|$)/i, "feed must use primary origin");
    })]),
    ["brand image", async () => {
      const response = await request(origin + "/assets/veyrost-emblem.png");
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type") ?? "", /^image\/png\b/i);
    }],
    ["project legacy redirect", () => redirect(origin + "/project-shahrvand.html?lang=tg", 308, origin + "/projects/shahrvand?lang=tg")],
    ["localized legacy redirect", () => redirect(origin + "/services-ru.html?ref=smoke", 308, origin + "/services-ru?ref=smoke")],
    ["sitemap", () => page("/sitemap.xml", (body) => {
      const locations = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1].trim());
      assert(locations.length > 20, "full portal sitemap expected");
      assert(locations.includes(origin + "/") && locations.includes(origin + "/projects"), "canonical routes present");
      assert(locations.every((url) => new URL(url).origin === origin), "sitemap URLs stay on the new HTTPS origin");
      assert.equal(new Set(locations).size, locations.length, "no duplicate sitemap locations");
      assert(locations.every(url => {
        const parsed = new URL(url);
        return !parsed.search && !parsed.hash && !/\.html$/i.test(parsed.pathname) &&
          !/^\/(?:account|orders|dashboard|moderator|developer-tools|studio)(?:\/|$)/i.test(parsed.pathname);
      }), "sitemap contains only clean public paths");
    })],
    ["robots", () => page("/robots.txt", (body) => {
      assert.match(body, /^\s*Sitemap:\s*https:\/\/veyrost\.com\/sitemap\.xml\s*$/im, "canonical sitemap must be announced");
      assert.doesNotMatch(body, /^\s*Disallow:\s*\/\s*$/im, "public crawling must not be blocked");
    })],
    ["genuine 404", async () => {
      const response = await request(origin + "/missing-page-for-deployment-smoke");
      assert.equal(response.status, 404);
    }],
    ["www canonical redirect", () => redirect("https://www.veyrost.com/projects.html?lang=tg", 308, origin + "/projects?lang=tg")],
    
      ...["account", "orders", "dashboard", "moderator"].map((page) => [page + " same-origin", async () => {
        const response = await request(origin + "/" + page);
        assert.equal(response.status, 200, "portal page status");
        assert.match(response.headers.get("x-robots-tag") ?? "", /\bnoindex\b/i);
        assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/i);
        assert.match(await response.text(), robotsMeta, "portal HTML must also be noindex");
      }]),
    ["legacy callback", async () => {
      const response = await request(origin + "/account.html");
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    }],
    ["portal alias", () => redirect(origin + "/orders.html?lang=tg", 308, origin + "/orders?lang=tg", true)],
  ];
  const outcomes = await Promise.allSettled(checks.map(([, run]) => run()));
  return outcomes.map((result, i) => {
    if (result.status === "fulfilled") return { name: checks[i][0], error: null };
    const cause = result.reason?.cause;
    const codes = [...new Set([cause?.code, ...(Array.isArray(cause?.errors) ? cause.errors.map((error) => error?.code) : [])])]
      .filter((code) => typeof code === "string" && /^[A-Z_0-9-]+$/.test(code));
    const detail = codes.length ? " [" + codes.join(", ") + "]" : "";
    return { name: checks[i][0], error: String(result.reason?.message || result.reason) + detail };
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  for (let i = 1; i <= attempts; i++) {
    const results = await checkPublicEdge();
    console.log("Public HTTPS checkpoint " + i + "/" + attempts);
    for (const check of results) console.log((check.error ? "FAIL " + check.name + ": " + check.error : "PASS " + check.name));
    if (results.every((check) => !check.error)) break;
    if (i === attempts) process.exitCode = 1;
    else await delay(waitMs);
  }
}
