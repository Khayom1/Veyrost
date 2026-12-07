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

export async function checkPublicEdge(fetcher = fetch, { includeLegacy = false, requireRetirement = false } = {}) {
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
  // Public, read-only Auth checks: never print keys, settings bodies, or user information.
  const project = "https://ausqyjwouxfkbnzbyogf.supabase.co";
  const apiRequest = (path, options = {}) => fetcher(project + path, {
    ...options, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs)
  });
  const readSettings = async () => {
    const client = await request(origin + "/assets/veyrost-auth-client.mjs");
    assert.equal(client.status, 200, "public auth client must be available");
    const source = await client.text();
    const key = source.match(/SUPABASE_PUBLISHABLE_KEY\s*=\s*["'](sb_publishable_[A-Za-z0-9_-]+)["']/)?.[1];
    assert.ok(key, "publishable key declaration missing");
    const response = await apiRequest("/auth/v1/settings", { headers: { apikey: key } });
    assert.equal(response.status, 200, "public Auth settings status");
    return response.json();
  };
  const preflight = async (slug, site, allowed) => {
    const response = await apiRequest("/functions/v1/" + slug, {
      method: "OPTIONS",
      headers: { Origin: site, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "apikey, content-type" }
    });
    if (allowed) {
      assert.equal(response.status, 200, "allowed-origin preflight status");
      assert.equal(response.headers.get("access-control-allow-origin"), site, "exact allowed origin");
      assert.ok((response.headers.get("access-control-allow-methods") ?? "").includes("POST"), "POST must be permitted");
    } else {
      assert.equal(response.status, 403, "unlisted origin must be rejected");
      const value = response.headers.get("access-control-allow-origin");
      assert.ok(value !== "*" && value !== site, "unlisted origin must not be granted CORS");
    }
  };
  const checks = [
    ["Auth email and Google provider settings", async () => {
      const settings = await readSettings();
      assert.equal(settings.external?.email === true, true, "Email provider must be enabled");
      assert.equal(settings.external?.google === true, true, "Google provider must be enabled");
      assert.equal(settings.disable_signup === true, false, "new signups must remain enabled");
    }],
    ...["veyrost-auth", "veyrost-proxy"].flatMap(slug => [
      [slug + " primary CORS", () => preflight(slug, origin, true)],
      [slug + " rejects unrelated origin", () => preflight(slug, "https://example.invalid", false)],
      [slug + " rejects retired is-a.dev origin", () => preflight(slug, "https://veyrost.is-a.dev", false)],
      [slug + " rejects retired Pages origin", () => preflight(slug, "https://khayom1.github.io", false)]
    ]),
    ["anonymous VRC access is denied", async () => {
      const client = await request(origin + "/assets/veyrost-auth-client.mjs");
      assert.equal(client.status, 200);
      const source = await client.text();
      const key = source.match(/SUPABASE_PUBLISHABLE_KEY\s*=\s*["'](sb_publishable_[A-Za-z0-9_-]+)["']/)?.[1];
      assert.ok(key, "public key declaration missing");
      const response = await apiRequest("/rest/v1/rpc/vrc_wallet", {
        method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: "{}"
      });
      assert.ok([401,403].includes(response.status), "anonymous wallet RPC must be denied");
    }],
    ["proxy requires authenticated request", async () => {
      const response = await apiRequest("/functions/v1/veyrost-proxy", {
        method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "health" })
      });
      assert.ok([401, 403].includes(response.status), "unauthenticated proxy call must be denied");
    }],

    ["apex home", () => html("/")],
    ["VRC wallet interface and request cost",async()=>{for(const path of ["/account","/orders"]){const response=await request(origin+path);assert.equal(response.status,200);const body=await response.text();assert.ok(body.includes('id="vrc-wallet"'));assert.ok(body.includes('rpc("vrc_wallet")'));assert.ok(body.includes("20 VRC"));}}],

    ["unified portal design stylesheet",async()=>{const r=await request(origin+"/assets/veyrost-portal-ui.css?v=20261206-unified1");assert.equal(r.status,200);assert.match(r.headers.get("content-type")||"",/text\/css/);assert.match(await r.text(),/VEYROST portal design system/)}],
    ...["/","/projects","/services","/contact","/orders","/dashboard","/moderator","/research","/studio","/privacy","/press","/person","/projects/shahrvand"].map(path=>["unified design "+path,async()=>{const r=await request(origin+path);assert.equal(r.status,200);const b=await r.text();assert.match(b,/data-vr-ui-release="20261206-unified1"/);assert.match(b,/data-vr-ui="[^"]+"/)}]),
    ["official company newsroom", () => page("/company", body => {
      assert.match(body, /id="company-newsroom-style"/);
      for (const id of ["news","status","roadmap","about","media"]) assert.ok(body.includes('id="'+id+'"'), "company section "+id);
      assert.ok(body.includes('datetime="2026-12-06"'), "dated announcement");
      assert.match(body, /https:\/\/veyrost\.com\/company/);
      assert.doesNotMatch(body, /(?:href|src)="https:\/\/veyrost\.is-a\.dev/);
    })],
    ["production account workspace and clean Auth module", async () => {
      const response = await request(origin + "/account");
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.ok(body.includes('class="account-overview"'), "new account workspace must be live");
      assert.ok(body.includes("20261206-clean-routes4"), "clean-route Auth release must be live");
      assert.ok(body.includes("function clearSignedInView()"), "logout cleanup must be live");
      const mod = await request(origin + "/assets/veyrost-account-flow.mjs?v=20261206-clean-routes4");
      assert.equal(mod.status, 200);
      assert.ok((await mod.text()).includes("export function accountEntryPath"), "updated Auth module must be live");
      const css = await request(origin + "/assets/veyrost-account.css?v=20261206-account-pro2");
      assert.equal(css.status,200);
      assert.ok((await css.text()).includes(".account-tile-copy"), "updated account styles must be live");
    }],
    ["ADDCARS new domain", async () => {
      const response = await request(origin + "/add-cars/");
      assert.equal(response.status, 200, "catalog must load on the primary origin");
      assert.match(await response.text(), /Add Cars/);
    }],
    ...(includeLegacy ? [
    ["ADDCARS legacy navigation guard deployed", async () => {
      const response = await request("https://veyrost.is-a.dev/add-cars/");
      if (response.status === 308 || response.status === 301) {
        assert.equal(response.headers.get("location"), origin + "/add-cars/");
        return;
      }
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.match(body, /id="addcars-domain-migration"/, "legacy browser redirect must be deployed");
      assert.match(body, /new URL\("\/add-cars\/","https:\/\/veyrost\.com"\)/);
    }],
    ...["/", "/orders.html", "/projects.html", "/services-tg.html", "/project-shahrvand.html", "/moderator.html"].map(path => ["legacy migration guard " + path, async () => {
      const response = await request("https://veyrost.is-a.dev" + path);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /id="veyrost-legacy-migration"/, "legacy guard must be deployed");
    }]),
    ] : []),
    ["ADDCARS legacy file alias", () => redirect(origin + "/add-cars/index.html?lang=tg", 308, origin + "/add-cars/?lang=tg")],
    ["projects", () => html("/projects")],
    ...["/services", "/services-ru", "/services-tg", "/help", "/help-ru", "/help-tg", "/contact", "/privacy", "/terms",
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
    ["production security headers", async () => {
      for(const path of ["/","/account","/help"]){
        const r=await request(origin+path);assert.equal(r.status,200);
        assert.equal(r.headers.get("x-content-type-options"),"nosniff");
        assert.equal(r.headers.get("x-frame-options"),"SAMEORIGIN");
        assert.match(r.headers.get("content-security-policy")||"",/frame-ancestors 'self'/);
        assert.match(r.headers.get("strict-transport-security")||"",/max-age=\d+/i);
      }
    }],
    ["sensitive document script and permissions policy",async()=>{
      for(const path of ["/account","/orders","/dashboard","/moderator"]){
        const r=await request(origin+path);assert.equal(r.status,200);
        const csp=r.headers.get("content-security-policy")||"";
        const script=csp.split(";").find(s=>s.trim().startsWith("script-src "))||"";
        assert.match(script,/'sha256-[A-Za-z0-9+/=]+'/);assert.doesNotMatch(script,/unsafe-inline|unsafe-eval/);
        assert.match(csp,/script-src-attr 'none'/);assert.match(csp,/form-action 'self'/);
        assert.match(r.headers.get("permissions-policy")||"",/camera=\(\)/);
      }
    }],
    ["retired internal artwork exporter is not public",async()=>{
      const r=await request(origin+"/assets/veyrost-social-preview.html");assert.equal(r.status,404);
    }],
    ...(requireRetirement ? [["retired experiments and internal tools are absent", async () => {
      for (const path of ["/spatial", "/spatial.html", "/3d", "/3d/", "/3d/index.html", "/3d/src/main.js",
        "/aura-lab", "/matter-lab", "/engineering-status", "/developer-tools", "/assets/developer-tools.mjs"]) {
        const response = await request(origin + path);
        assert.equal(response.status, 404, path);
        assert.match(response.headers.get("x-robots-tag") ?? "", /\bnoindex\b/i, path);
      }
    }]] : []),
    ["internal release sources are not publicly served", async () => {
      for (const path of ["/hosting/PORTAL-MIGRATION.md", "/supabase/config.toml", "/scripts/portal-release.mjs", "/.git/config"]) {
        const response = await request(origin + path);
        assert.equal(response.status, 404, "internal source must not be served");
      }
    }],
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
    const results = await checkPublicEdge(fetch, {
      includeLegacy: process.argv.includes("--include-legacy"),
      requireRetirement: process.argv.includes("--require-retirement")
    });
    console.log("Public HTTPS checkpoint " + i + "/" + attempts);
    for (const check of results) console.log((check.error ? "FAIL " + check.name + ": " + check.error : "PASS " + check.name));
    if (results.every((check) => !check.error)) break;
    if (i === attempts) process.exitCode = 1;
    else await delay(waitMs);
  }
}
