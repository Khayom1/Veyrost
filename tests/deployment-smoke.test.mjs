import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ARTICLE_LANGUAGE_GROUPS } from "../assets/article-language.mjs";
import {
  checkPublishedRoute,
  checkPublishedNotFoundPage,
  getInventoryCounts,
  validatePublishedPage,
  verifySite,
  extractLocalAssetUrls,
  getCritical3DAssetUrls,
  checkPublishedAsset,
  checkPublishedSitemap,
  checkPublishedFeeds,
  checkPublishedRobots
} from "../scripts/deployment-smoke.mjs";

const counts = { publicCount: 23, privateCount: 1, totalCount: 24 };
const defaultCorporateAssets = { css: "assets/veyrost-corporate.css?v=20261203-responsive-final3", js: "assets/veyrost-site.js?v=20261203-interface-final2" };
const projectCorporateAssets = defaultCorporateAssets;
const obsoleteCorporateAssets = { css: "assets/veyrost-corporate.css", js: "assets/veyrost-site.js" };
const corporateHead = (assets = defaultCorporateAssets) => '<title>Test</title><meta name="description" content="Test"><link rel="stylesheet" href="' + assets.css + '"><script type="module" src="' + assets.js + '"></script>';
const corporateControls = '<button id="menu-toggle"></button><nav id="mobile-nav"></nav><div class="language-switch" role="group" aria-label="Interface language"><button data-lang="en" class="active" aria-pressed="true">EN</button><button data-lang="ru" aria-pressed="false">RU</button><button data-lang="tj" aria-pressed="false">TJ</button></div>';
const page = (body, doctype = "<!doctype html>", assets = defaultCorporateAssets) => doctype + '<html lang="en"><head>' + corporateHead(assets) + '</head><body>' + corporateControls + body + '</body></html>';
const supportCta = '<a class="community-request-link" data-community-request-link href="https://github.com/Khayom1/Veyrost/issues/new?template=help-request.md" target="_blank" rel="noopener noreferrer"><span>PROJECT SUPPORT</span> ↗</a>';
const notFoundHtml = [
  '<!doctype html><html lang="en"><head><meta name="robots" content="noindex, nofollow">',
  '<link rel="stylesheet" href="/assets/veyrost-404.css"><script type="module" src="/assets/veyrost-404.mjs"></script></head>',
  '<body><main id="main"><div data-locale-text data-en="ERROR / 404" data-ru="ОШИБКА / 404" data-tj="ХАТО / 404">ERROR / 404</div>',
  '<h1 data-locale-text data-en="THIS ROUTE DOESN\'T EXIST." data-ru="ЭТОЙ СТРАНИЦЫ НЕТ." data-tj="ИН САҲИФА ВУҶУД НАДОРАД.">THIS ROUTE DOESN\'T EXIST.</h1>',
  '<button data-lang="en" aria-pressed="true">EN</button><button data-lang="ru" aria-pressed="false">RU</button><button data-lang="tj" aria-pressed="false">TJ</button>',
  '<a href="/">Home</a><a href="/projects.html">Projects</a><a href="/contact.html">Contact</a><a href="/request-help.html">Help</a></main></body></html>'
].join("");

const articleEntries = ARTICLE_LANGUAGE_GROUPS.flatMap(group =>
  Object.entries(group).map(([locale, path]) => ({ locale, path, group }))
);
const articlePage = ({ locale, path, group }) => {
  const lang = locale === "tj" ? "tg" : locale;
  const labels = { en: "Article languages", ru: "Языки статьи", tj: "Забони мақола" };
  const alternates = Object.entries(group).map(([targetLocale, targetPath]) => {
    const code = targetLocale === "tj" ? "tg" : targetLocale;
    return '<link rel="alternate" hreflang="' + code + '" href="https://veyrost.is-a.dev' + targetPath + '">';
  }).join("");
  const links = Object.entries(group).map(([targetLocale, targetPath]) => {
    const code = targetLocale === "tj" ? "tg" : targetLocale;
    const active = targetLocale === locale ? ' aria-current="page"' : "";
    const label = { en: "English version", ru: "Русская версия", tj: "Тоҷикӣ" }[targetLocale];
    return '<a href="../' + targetPath.slice(1) + '" data-article-locale="' + targetLocale + '" hreflang="' + code + '" lang="' + code + '"' + active + '>' + label + '</a>';
  }).join("");
  return '<!doctype html><html lang="' + lang + '"><head><title>Article · VEYROST Lab</title>' +
    '<meta name="description" content="Localized Lab article"><meta name="robots" content="index, follow">' +
    '<link rel="canonical" href="https://veyrost.is-a.dev' + path + '">' + alternates +
    '<link rel="alternate" hreflang="x-default" href="https://veyrost.is-a.dev' + group.en + '">' +
    '<link rel="stylesheet" href="../assets/article-language.css"></head><body><article><h1>Article title</h1></article>' +
    '<nav class="article-language-links" aria-label="' + labels[locale] + '">' + links + '</nav>' +
    '<script type="module" src="../assets/article-language.mjs"></script></body></html>';
};
const researchFeedFixtures = {
  "/research.html": { file: "feed.xml", title: "VEYROST Lab Notes" },
  "/research-ru.html": { file: "feed-ru.xml", title: "Заметки лаборатории VEYROST" },
  "/research-tg.html": { file: "feed-tg.xml", title: "Қайдҳои лабораторияи VEYROST" }
};
const researchPage = (route, lang, heading) => {
  const feed = researchFeedFixtures[route];
  return page([
    '<main>' + heading + '</main>',
    'rel="canonical" href="https://veyrost.is-a.dev' + route + '"',
    'hreflang="en" hreflang="ru" hreflang="tg" hreflang="x-default"',
    'class="language-switch research-language-switch"',
    'href="research.html" href="research-ru.html" href="research-tg.html" aria-current="page"',
    '<link rel="alternate" type="application/atom+xml" title="' + feed.title + '" href="https://veyrost.is-a.dev/' + feed.file + '">',
    '<a class="arrow-link lab-feed-link" href="' + feed.file + '" type="application/atom+xml">SUBSCRIBE</a>',
    'assets/research-locales.css assets/research-locales.mjs'
  ].join(' ')).replace('<html lang="en">', '<html lang="' + lang + '">');
};
const requestHelpFixtures = [
  { route: "/request-help.html", locale: "en", lang: "en", heading: "REQUEST A USEFUL BUILD.", disclaimer: "Submitting a request does not guarantee acceptance, free delivery, a completion date or ongoing support." },
  { route: "/request-help-ru.html", locale: "ru", lang: "ru", heading: "ЗАПРОСИТЬ ПОЛЕЗНУЮ РАЗРАБОТКУ.", disclaimer: "Отправка не гарантирует принятие, бесплатное выполнение, срок завершения или дальнейшую поддержку." },
  { route: "/request-help-tg.html", locale: "tj", lang: "tg", heading: "ДАРХОСТИ ТАҲИЯИ АБЗОРИ ФОИДАНОК.", disclaimer: "Фиристодани дархост қабули он, иҷрои ройгон, муҳлати анҷом ё дастгирии минбаъдаро кафолат намедиҳад." }
];
const requestHelpPaths = { en: "request-help.html", ru: "request-help-ru.html", tg: "request-help-tg.html" };
const requestHelpPage = (route, locale, lang, heading, disclaimer) => {
  const alternates = Object.entries(requestHelpPaths).map(([language, path]) =>
    '<link rel="alternate" hreflang="' + language + '" href="https://veyrost.is-a.dev/' + path + '">'
  ).join("");
  const navigation = Object.entries(requestHelpPaths).map(([language, path]) =>
    '<a href="' + path + '" hreflang="' + language + '" data-request-help-language="' + (language === "tg" ? "tj" : language) + '"' +
      ((language === locale || (language === "tg" && locale === "tj")) ? ' aria-current="page"' : "") + '>' + language.toUpperCase() + '</a>'
  ).join("");
  return '<!doctype html><html lang="' + lang + '" data-request-help-locale="' + locale + '"><head>' +
    '<title>Request open-source help · VEYROST</title><meta name="description" content="Request open-source help">' +
    '<link rel="canonical" href="https://veyrost.is-a.dev' + route + '">' + alternates +
    '<link rel="alternate" hreflang="x-default" href="https://veyrost.is-a.dev/request-help.html">' +
    '<link rel="stylesheet" href="assets/veyrost-corporate.css?v=20261203-responsive-final3">' +
    '<link rel="stylesheet" href="assets/request-help.css"><script type="module" src="assets/request-help-locale.mjs"></script>' +
    '</head><body><header><div class="language-switch request-help-language-switch">' + navigation + '</div></header>' +
    '<main><h1>' + heading + '</h1><p>' + disclaimer + '</p>' +
    '<a href="https://github.com/Khayom1/Veyrost/issues/new?template=help-request.md" target="_blank" rel="noopener noreferrer">OPEN</a></main></body></html>';
};
const requestHelpHtml = Object.fromEntries(requestHelpFixtures.map((fixture) => [
  fixture.route,
  requestHelpPage(fixture.route, fixture.locale, fixture.lang, fixture.heading, fixture.disclaimer)
]));
const projectCards = Array.from({ length: 24 }, (_, index) => `<article class="card project-card" data-layout-id="project-${index}"></article>`).join("");
const response = (url, body, status = 200, contentType = "text/html; charset=utf-8") => ({
  ok: status >= 200 && status < 300,
  status,
  url,
  headers: { get: (name) => name === "content-type" ? contentType : null },
  text: async () => body
});

const atomFeedFixtures = [
  { path: "/feed.xml", locale: "en", language: "en", researchPath: "/research.html", entries: ["/posts/alpha-en.html", "/posts/beta-en.html"] },
  { path: "/feed-ru.xml", locale: "ru", language: "ru", researchPath: "/research-ru.html", entries: ["/posts/alpha-ru.html", "/posts/beta-ru.html"] },
  { path: "/feed-tg.xml", locale: "tj", language: "tg", researchPath: "/research-tg.html", entries: ["/posts/alpha-tg.html", "/posts/beta-tg.html"] }
];
const atomFeedXml = (feed) => {
  const feedUrl = "https://veyrost.is-a.dev" + feed.path;
  const researchUrl = "https://veyrost.is-a.dev" + feed.researchPath;
  const entries = feed.entries.map((path, index) => {
    const articleUrl = "https://veyrost.is-a.dev" + path;
    return '<entry><id>' + articleUrl + '</id><title type="text">Lab note ' + (index + 1) + '</title>' +
      '<link rel="alternate" type="text/html" href="' + articleUrl + '"/>' +
      '<published>2026-10-07T00:00:00Z</published><updated>2026-12-02T00:00:00Z</updated>' +
      '<author><name>VEYROST AI Lab</name></author><summary type="text">Verified summary ' + (index + 1) + '</summary></entry>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="' + feed.language + '">' +
    '<id>' + feedUrl + '</id><title type="text">Test feed</title><updated>2026-12-02T00:00:00Z</updated>' +
    '<link rel="self" type="application/atom+xml" href="' + feedUrl + '"/>' +
    '<link rel="alternate" type="text/html" href="' + researchUrl + '"/>' +
    '<author><name>VEYROST AI Lab</name></author>' + entries + '</feed>';
};

test("inventory counts distinguish public and restricted project records", () => {
  assert.deepEqual(getInventoryCounts([
    { visibility: "public" },
    { visibility: "private" },
    { visibility: "public" }
  ]), { publicCount: 2, privateCount: 1, totalCount: 3 });
});

test("homepage smoke check requires the real Project Support path on both canonical aliases", () => {
  const html = page("23 public repositories VERIFIED DIRECTORY " + supportCta);
  const rootChecks = validatePublishedPage("https://veyrost.is-a.dev/", html, counts);
  const indexChecks = validatePublishedPage("https://veyrost.is-a.dev/index.html", html, counts);
  assert.equal(rootChecks.length, 16);
  assert.equal(indexChecks.length, 16);
  assert.ok(rootChecks.includes("PROJECT SUPPORT"));
  assert.ok(indexChecks.includes("PROJECT SUPPORT"));
});

test("homepage smoke check rejects a missing Project Support path", () => {
  const html = page("23 public repositories VERIFIED DIRECTORY");
  assert.throws(
    () => validatePublishedPage("https://veyrost.is-a.dev/", html, counts),
    /missing expected marker "PROJECT SUPPORT"/
  );
});

test("account page owns registration and login before entering the site", () => {
  const html = '<!doctype html><html lang="en"><head><title>Account access · VEYROST</title>' +
    '<meta name="robots" content="noindex,nofollow">' +
    '<link rel="canonical" href="https://veyrost.is-a.dev/account.html">' +
    '<link rel="stylesheet" href="assets/veyrost-corporate.css?v=20261205-unified-account1"></head><body>' +
    'id="auth-form" id="tab-register" id="tab-login" supabase.auth.signUp supabase.auth.signInWithPassword ' +
    'emailRedirectTo assets/veyrost-auth-client.mjs data-lang="en" data-lang="ru" data-lang="tj"</body></html>';
  const checks = validatePublishedPage("https://veyrost.is-a.dev/account.html", html, counts);
  assert.ok(checks.includes("id=\"auth-form\""));
});

test("order portal uses the shared account and publishes customer status tracking", () => {
  const html = '<!doctype html><html lang="en"><head><title>Start a project · VEYROST</title>' +
    '<meta name="description" content="Start a VEYROST project">' +
    '<link rel="canonical" href="https://veyrost.is-a.dev/orders.html">' +
    '<link rel="stylesheet" href="assets/veyrost-corporate.css?v=20261205-unified-account1"></head><body>' +
    'class="panel account-summary-panel" id="auth-state" id="order-form" id="order" id="my-orders" ' +
    'data-lang="en" data-lang="ru" data-lang="tj" assets/veyrost-auth-guard.mjs assets/veyrost-auth-client.mjs ' +
    'href="account.html" supabase.from("orders").insert from("order_events").select function progressMarkup( customer_project_decision projectReleaseMarkup</body></html>';
  const checks = validatePublishedPage("https://veyrost.is-a.dev/orders.html", html, counts);
  assert.ok(checks.includes("id=\"order\""));
  assert.throws(
    () => validatePublishedPage("https://veyrost.is-a.dev/orders.html", html.replace('id="my-orders"', 'id="requests"'), counts),
    /missing expected marker "id="my-orders""/
  );
});

test("project directory smoke check validates counts and interactive search targets", () => {
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>' + projectCards, undefined, projectCorporateAssets);
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts).length, 20);
});

test("corporate routes accept independently versioned first-party assets", () => {
  const assets = {
    css: "assets/veyrost-corporate.css?v=20261204-independent-css",
    js: "assets/veyrost-site.js?v=20261204-independent-js"
  };
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>' + projectCards, undefined, assets);
  const checks = validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts);
  assert.ok(checks.includes(assets.css));
  assert.ok(checks.includes(assets.js));
});

test("project directory smoke check rejects unversioned first-party assets", () => {
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>' + projectCards, undefined, obsoleteCorporateAssets);
  assert.throws(
    () => validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts),
    /missing versioned asset/
  );
});

test("project directory smoke check rejects a JavaScript-only project grid", () => {
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>', undefined, projectCorporateAssets);
  assert.throws(
    () => validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts),
    /expected 24 server-rendered project cards, found 0/
  );
});

test("stale inventory snapshots fail instead of passing as a successful deployment", () => {
  const html = page('27 public repositories 27 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>', undefined, projectCorporateAssets);
  assert.throws(
    () => validatePublishedPage("https://veyrost.is-a.dev/projects.html", html, counts),
    /missing expected marker "23 public repositories"/
  );
});

test("engineering status route exposes the source-evidence summary and shared locale controls", () => {
  const html = page("ENGINEERING STATUS / TRANSPARENCY SOURCE EVIDENCE 121 of 127 criteria implemented. Audit date: 3 December 2026. Failed source criteria: 0. Pending: 6. 0/3 — planning, audit and guarded implementation agents are not yet present in the repository.");
  const checks = validatePublishedPage("https://veyrost.is-a.dev/engineering-status.html", html, counts);
  assert.ok(checks.includes("assets/veyrost-site.js?v=20261203-interface-final2"));
});

test("spatial route exposes device diagnostics and its manual check control", () => {
  const html = page("DEVICE CHECK DEVICE READINESS RUN CHECKS");
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/spatial.html", html, counts).length, 5);
});

test("3D service route publishes its accessible controls and return path", () => {
  const html = page(`THE SERVICE CREW id="scene" id="service-controls" id="play" id="reduced-motion" id="audio-toggle" aria-pressed="false" id="audio-status" id="dialogue-caption" <details class="transcript-panel" id="transcript-panel"> data-i18n="transcriptTitle" id="dialogue-transcript" data-i18n-aria="transcriptLabel" ./scene.css?v=20261202-transcript1 ./src/main.js?v=20261202-transcript1 BACK TO SPATIAL LAB`);
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/3d/", html, counts).length, 17);
});

test("AURA lab is included as a published canonical prototype route", () => {
  const html = page('rel="canonical" href="https://veyrost.is-a.dev/aura-lab.html"');
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/aura-lab.html", html, counts).length, 6);
});

test("Matter Lab is a canonical route with all core interaction controls", () => {
  const html = '<!doctype html><html lang="en"><head><title>VEYROST MATTER ENGINE — Lab</title><meta name="description" content="Matter Lab"><link rel="canonical" href="https://veyrost.is-a.dev/matter-lab.html"></head><body><main id="workspace"><button id="matterToggle"></button><button id="auraVisualToggle"></button><button id="saveLayout"></button><button id="resetLayout"></button><button id="restoreControls"></button><script src="matter-engine.js"></script></main></body></html>';
  const checks = validatePublishedPage("https://veyrost.is-a.dev/matter-lab.html", html, counts);
  assert.ok(checks.includes("matter-engine.js"));
  assert.ok(checks.includes('id="restoreControls"'));
});

test("localized founder profiles retain canonical, reciprocal hreflang and visible language navigation", () => {
  for (const route of ["/person.html", "/person-ru.html", "/person-tg.html"]) {
    const html = page(`rel="canonical" href="https://veyrost.is-a.dev${route}" hreflang="en" hreflang="ru" hreflang="tg" hreflang="x-default" id="language-menu-toggle" id="language-menu" href="person.html" href="person-ru.html" href="person-tg.html" aria-current="page"`, "<!DOCTYPE html>");
    assert.equal(validatePublishedPage(`https://veyrost.is-a.dev${route}`, html, counts).length, 14);
    assert.throws(() => validatePublishedPage(`https://veyrost.is-a.dev${route}`, html.replace('id="language-menu-toggle"', ''), counts), /language-menu-toggle/);
  }
});

test("all three Request Help routes verify localized canonical navigation and safe issue-form links", () => {
  for (const fixture of requestHelpFixtures) {
    const checks = validatePublishedPage(
      "https://veyrost.is-a.dev" + fixture.route,
      requestHelpPage(fixture.route, fixture.locale, fixture.lang, fixture.heading, fixture.disclaimer),
      counts
    );
    assert.ok(checks.includes("assets/request-help.css"));
    assert.ok(checks.includes("assets/request-help-locale.mjs"));
    assert.ok(checks.includes(fixture.disclaimer));
  }
});

test("published route check retries a stale cached response before accepting the fresh page", async () => {
  let calls = 0;
  const url = "https://veyrost.is-a.dev/projects.html";
  const stale = page('27 public repositories 27 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>', undefined, projectCorporateAssets);
  const fresh = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>' + projectCards, undefined, projectCorporateAssets);
  const result = await checkPublishedRoute(url, {
    counts,
    attempts: 2,
    delayMs: 0,
    wait: async () => {},
    fetchImpl: async () => response(url, calls++ === 0 ? stale : fresh)
  });
  assert.equal(calls, 2);
  assert.equal(result.path, "/projects.html");
  assert.equal(result.status, 200);
});

test("published route check fails clearly after repeated HTTP errors", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 2,
      delayMs: 0,
      wait: async () => {},
      fetchImpl: async () => response(url, "unavailable", 503)
    }),
    /failed after 2 attempts: HTTP 503/
  );
});

test("published route check rejects non-HTML responses", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 1,
      fetchImpl: async () => response(url, "not html", 200, "application/json")
    }),
    /Unexpected content type: application\/json/
  );
});

test("legacy smoke is manual only and production smoke runs on main pushes", async () => {
  const workflow = await readFile(new URL("../.github/workflows/deployment-smoke.yml", import.meta.url), "utf8");
  assert.doesNotMatch(workflow, /^  push:\s*$/m);
  const primary = await readFile(new URL("../.github/workflows/new-domain-smoke.yml", import.meta.url), "utf8");
  assert.match(primary, /^  push:\s*$/m);
  assert.match(primary, /branches:\s*\n\s+- main/);
  assert.match(primary, /node scripts\/new-domain-smoke\.mjs/);
  assert.match(workflow, /^  workflow_dispatch:\s*$/m);
  assert.match(workflow, /SITE_SMOKE_ATTEMPTS:\s*20/);
  assert.match(workflow, /SITE_SMOKE_DELAY_MS:\s*10000/);
  const verifier = await readFile(new URL("../scripts/deployment-smoke.mjs", import.meta.url), "utf8");
  assert.match(verifier, /process\.env\.SITE_SMOKE_ATTEMPTS/);
  assert.match(verifier, /process\.env\.SITE_SMOKE_DELAY_MS/);
});

test("published route check rejects same-host protocol downgrade redirects", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  const downgraded = "http://veyrost.is-a.dev/projects.html";
  const html = page('23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>', undefined, projectCorporateAssets);
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 1,
      fetchImpl: async () => response(downgraded, html)
    }),
    /Unexpected redirect origin: http:\/\/veyrost\.is-a\.dev/
  );
});

test("published route check rejects same-origin redirects to a different page", async () => {
  const url = "https://veyrost.is-a.dev/projects.html";
  const html = page("23 public repositories VERIFIED DIRECTORY");
  await assert.rejects(
    checkPublishedRoute(url, {
      counts,
      attempts: 1,
      fetchImpl: async () => response("https://veyrost.is-a.dev/", html)
    }),
    /Unexpected redirect path: \/$/
  );
});

test("published route check permits the canonical index.html to root redirect", async () => {
  const url = "https://veyrost.is-a.dev/index.html";
  const finalUrl = "https://veyrost.is-a.dev/";
  const html = page("23 public repositories VERIFIED DIRECTORY " + supportCta);
  const result = await checkPublishedRoute(url, {
    counts,
    attempts: 1,
    fetchImpl: async () => response(finalUrl, html)
  });
  assert.equal(result.path, "/index.html");
  assert.equal(result.finalUrl, finalUrl);
});


test("asset extraction includes first-party resources but skips navigation and third parties", () => {
  const html = '<link rel="canonical" href="https://veyrost.is-a.dev/"><link rel="stylesheet" href="/assets/site.css"><script src="app.mjs"></script><img src="logo.svg" srcset="small.webp 1x, large.webp 2x"><video poster="poster.webp"></video><link rel="preconnect" href="https://cdn.example.com">';
  assert.deepEqual(extractLocalAssetUrls(html, "https://veyrost.is-a.dev/projects.html"), [
    "https://veyrost.is-a.dev/app.mjs",
    "https://veyrost.is-a.dev/assets/site.css",
    "https://veyrost.is-a.dev/large.webp",
    "https://veyrost.is-a.dev/logo.svg",
    "https://veyrost.is-a.dev/poster.webp",
    "https://veyrost.is-a.dev/small.webp"
  ]);
});

test("Spatial Lab and standalone 3D routes verify all raw and compressed GLB models", () => {
  const urls = getCritical3DAssetUrls("https://veyrost.is-a.dev/spatial.html");
  assert.equal(urls.length, 6);
  assert.ok(urls.includes("https://veyrost.is-a.dev/3d/assets/robot-assistant.glb"));
  assert.ok(urls.includes("https://veyrost.is-a.dev/3d/assets/robot-assistant.glb.gz"));
  assert.deepEqual(getCritical3DAssetUrls("https://veyrost.is-a.dev/projects.html"), []);
});

test("published asset checks enforce MIME type and same-origin redirect integrity", async () => {
  const url = "https://veyrost.is-a.dev/assets/site.css";
  const valid = await checkPublishedAsset(url, {
    attempts: 1,
    fetchImpl: async () => response(url, "", 200, "text/css; charset=utf-8")
  });
  assert.equal(valid.contentType, "text/css");
  await assert.rejects(checkPublishedAsset(url, {
    attempts: 1,
    fetchImpl: async () => response(url, "", 200, "text/html")
  }), /Unexpected content type/);
  await assert.rejects(checkPublishedAsset(url, {
    attempts: 1,
    fetchImpl: async () => response("https://evil.example/site.css", "", 200, "text/css")
  }), /Unexpected asset redirect/);
});

test("published route verification checks its first-party CSS and JavaScript assets", async () => {
  const url = "https://veyrost.is-a.dev/";
  const html = page("23 public repositories VERIFIED DIRECTORY " + supportCta);
  const types = new Map([
    ["https://veyrost.is-a.dev/assets/veyrost-corporate.css?v=20261203-responsive-final3", "text/css"],
    ["https://veyrost.is-a.dev/assets/veyrost-site.js?v=20261203-interface-final2", "text/javascript"]
  ]);
  const result = await checkPublishedRoute(url, {
    counts,
    attempts: 1,
    verifyAssets: true,
    assetAttempts: 1,
    fetchImpl: async (target, options = {}) => {
      if (options.method === "HEAD") return response(target, "", types.has(target) ? 200 : 404, types.get(target) || "text/plain");
      return response(target, html);
    }
  });
  assert.equal(result.assets.length, 2);
  assert.ok(result.assets.some(item => item.contentType === "text/css"));
  assert.ok(result.assets.some(item => item.contentType === "text/javascript"));
});


test("sitemap requires unique canonical same-origin routes and verifies published HTML locations", async () => {
  const paths = ["/", "/projects.html", "/studio.html", "/company.html", "/research.html", "/research-ru.html", "/research-tg.html", "/contact.html", "/engineering-status.html", "/spatial.html", "/3d/", "/person.html", "/person-ru.html", "/person-tg.html", "/aura-lab.html", "/matter-lab.html", "/request-help.html", "/request-help-ru.html", "/request-help-tg.html", "/posts/article.html"];
  const xml = '<urlset>' + paths.map(path => '<url><loc>https://veyrost.is-a.dev' + path + '</loc></url>').join("") + '</urlset>';
  const checked = [];
  const result = await checkPublishedSitemap({
    fetchImpl: async (url, options = {}) => {
      if (options.method === "HEAD") {
        checked.push(url);
        return response(url, "", 200, "text/html");
      }
      return response(url, xml, 200, "application/xml; charset=utf-8");
    }
  });
  assert.equal(result.count, paths.length);
  assert.equal(result.checkedPages, 18);
  assert.equal(checked.length, 18);
});

test("sitemap retries while a newly published locale route is still propagating", async () => {
  const paths = ["/", "/projects.html", "/studio.html", "/company.html", "/research.html", "/research-ru.html", "/research-tg.html", "/contact.html", "/engineering-status.html", "/spatial.html", "/3d/", "/person.html", "/person-ru.html", "/person-tg.html", "/aura-lab.html", "/matter-lab.html", "/request-help.html", "/request-help-ru.html", "/request-help-tg.html"];
  const toXml = (items) => '<urlset>' + items.map(path => '<url><loc>https://veyrost.is-a.dev' + path + '</loc></url>').join("") + '</urlset>';
  const staleXml = toXml(paths.filter(path => path !== "/request-help-tg.html"));
  const currentXml = toXml(paths);
  let calls = 0;
  const result = await checkPublishedSitemap({
    verifyPages: false,
    attempts: 2,
    delayMs: 0,
    wait: async () => {},
    fetchImpl: async (url) => {
      calls += 1;
      return response(url, calls === 1 ? staleXml : currentXml, 200, "application/xml; charset=utf-8");
    }
  });
  assert.equal(calls, 2);
  assert.equal(result.count, 19);
  assert.ok(result.paths.includes("/person-tg.html"));
  assert.ok(result.paths.includes("/request-help-tg.html"));
});

test("sitemap rejects duplicate and off-origin locations", async () => {
  const duplicatePaths = ["/", "/projects.html", "/studio.html", "/company.html", "/research.html", "/research-ru.html", "/research-tg.html", "/contact.html", "/engineering-status.html", "/spatial.html", "/3d/", "/person.html", "/person-ru.html", "/person-tg.html", "/aura-lab.html", "/matter-lab.html", "/request-help.html", "/request-help-ru.html", "/request-help-tg.html", "/"];
  const duplicate = '<urlset>' + duplicatePaths.map(path => '<url><loc>https://veyrost.is-a.dev' + path + '</loc></url>').join("") + '</urlset>';
  await assert.rejects(checkPublishedSitemap({
    verifyPages: false,
    fetchImpl: async url => response(url, duplicate, 200, "application/xml")
  }), /duplicate locations/);
  const offOrigin = '<urlset>' + ["/", "/projects.html", "/studio.html", "/company.html", "/research.html", "/research-ru.html", "/research-tg.html", "/contact.html", "/engineering-status.html", "/spatial.html", "/3d/", "/person.html", "/person-ru.html", "/person-tg.html", "/aura-lab.html", "/matter-lab.html", "/request-help.html", "/request-help-ru.html", "/request-help-tg.html"].map(path => '<url><loc>' + (path === "/aura-lab.html" ? "https://evil.example/aura-lab.html" : "https://veyrost.is-a.dev" + path) + '</loc></url>').join("") + '</urlset>';
  await assert.rejects(checkPublishedSitemap({
    verifyPages: false,
    fetchImpl: async url => response(url, offOrigin, 200, "application/xml")
  }), /canonical same-origin HTTPS URL/);
});

test("robots.txt permits public crawling and points to the canonical sitemap", async () => {
  const body = "User-agent: *\nAllow: /\nSitemap: https://veyrost.is-a.dev/sitemap.xml\n";
  const result = await checkPublishedRobots({
    fetchImpl: async url => response(url, body, 200, "text/plain; charset=utf-8")
  });
  assert.equal(result.allowsPublicCrawling, true);
});

test("robots.txt rejects a site-wide disallow and a missing sitemap directive", async () => {
  const disallowed = "User-agent: *\nDisallow: /\n";
  await assert.rejects(checkPublishedRobots({
    fetchImpl: async url => response(url, disallowed, 200, "text/plain")
  }), /disallows the entire site/);
  const missingSitemap = "User-agent: *\nAllow: /\n";
  await assert.rejects(checkPublishedRobots({
    fetchImpl: async url => response(url, missingSitemap, 200, "text/plain")
  }), /missing the canonical sitemap directive/);
});

test("Company route verifies the first-party founder profile CTA and retains GitHub", () => {
  const html = page('<main><a href="person.html">OPEN PROFILE ↗</a><a href="https://github.com/Khayom1">GitHub ↗</a></main>');
  const checks = validatePublishedPage("https://veyrost.is-a.dev/company.html", html, counts);
  assert.equal(checks.length, 15);
});

test("all three localized Research routes have canonical, reciprocal locale navigation and first-party assets", () => {
  for (const [route, lang, heading] of [["/research.html","en","UNDERSTAND."],["/research-ru.html","ru","ИЗУЧАТЬ."],["/research-tg.html","tg","ФАҲМЕД."]]) {
    const checks = validatePublishedPage("https://veyrost.is-a.dev" + route, researchPage(route, lang, heading), counts);
    assert.ok(checks.includes("assets/research-locales.css"));
    assert.ok(checks.includes("assets/research-locales.mjs"));
  }
  const contactChecks = validatePublishedPage("https://veyrost.is-a.dev/contact.html", page("<main>Corporate content</main>"), counts);
  assert.equal(contactChecks.length, 13);
});

test("localized research routes accept independently versioned corporate assets", () => {
  const html = researchPage("/research-tg.html", "tg", "ФАҲМЕД.")
    .replace("assets/veyrost-corporate.css?v=20261203-responsive-final3", "assets/veyrost-corporate.css?v=20261203-native-svg-brand1")
    .replace("assets/veyrost-site.js?v=20261203-interface-final2", "assets/veyrost-site.js?v=20261203-interface-final2");
  const checks = validatePublishedPage("https://veyrost.is-a.dev/research-tg.html", html, counts);
  assert.ok(checks.includes("assets/veyrost-corporate.css?v=20261203-native-svg-brand1"));
});

test("studio smoke check requires the reduced-motion preference control", () => {
  const html = page('id="workspace-settings" AI Security & Interaction Private Systems data-local-toggle="reduced-motion"');
  assert.equal(validatePublishedPage("https://veyrost.is-a.dev/studio.html", html, counts).length, 16);
});


test("custom not-found verification requires HTTP 404 and the localized noindex page", async () => {
  const result = await checkPublishedNotFoundPage({
    attempts: 1,
    fetchImpl: async url => response(url, notFoundHtml, 404)
  });
  assert.equal(result.status, 404);
  assert.ok(result.checks.includes('data-lang="tj"'));
  assert.ok(result.checks.includes("THIS ROUTE DOESN'T EXIST."));
});

test("custom not-found verification rejects a soft 404 served with HTTP 200", async () => {
  await assert.rejects(checkPublishedNotFoundPage({
    attempts: 1,
    fetchImpl: async url => response(url, notFoundHtml, 200)
  }), /Expected HTTP 404, received 200/);
});

test("custom not-found verification rejects missing Tajik copy and canonical leakage", async () => {
  const missingLocale = notFoundHtml.replaceAll("ИН САҲИФА ВУҶУД НАДОРАД.", "");
  await assert.rejects(checkPublishedNotFoundPage({
    attempts: 1,
    fetchImpl: async url => response(url, missingLocale, 404)
  }), /ИН САҲИФА ВУҶУД НАДОРАД/);
  const canonical = notFoundHtml.replace("</head>", '<link rel="canonical" href="https://veyrost.is-a.dev/"></head>');
  await assert.rejects(checkPublishedNotFoundPage({
    attempts: 1,
    fetchImpl: async url => response(url, canonical, 404)
  }), /must not publish a canonical URL/);
});


test("all 12 Lab article routes have reciprocal EN/RU/TJ links and an explicit active locale", () => {
  assert.equal(articleEntries.length, 12);
  assert.equal(new Set(articleEntries.map(entry => entry.path)).size, 12);
  for (const entry of articleEntries) {
    const html = articlePage(entry);
    const checks = validatePublishedPage("https://veyrost.is-a.dev" + entry.path, html, counts);
    assert.ok(checks.some(check => check.includes('aria-current="page"')));
    assert.ok(checks.includes("../assets/article-language.mjs"));
  }
});

test("full deployment verification covers every corporate page and the spatial experiences", async () => {
  const routes = {
    "/": "23 public repositories VERIFIED DIRECTORY " + supportCta,
    "/index.html": "23 public repositories VERIFIED DIRECTORY " + supportCta,
    "/projects.html": '23 public repositories 23 PUBLIC + 1 PRIVATE id="project-search" id="project-grid" id="project-filter" <option value="All">All</option> <option value="Commerce">Commerce</option>' + projectCards,
    "/studio.html": 'id="workspace-settings" AI Security & Interaction Private Systems data-local-toggle="reduced-motion"',
    "/company.html": '<main>Company <a href="person.html">OPEN PROFILE ↗</a><a href="https://github.com/Khayom1">GitHub ↗</a></main>',
    "/research.html": "Research",
    "/research-ru.html": "Исследования",
    "/research-tg.html": "Таҳқиқот",
    "/contact.html": "<main>Contact</main>",
    "/orders.html": '<title>Start a project · VEYROST</title> <meta name="description" content="Project intake"> <link rel="canonical" href="https://veyrost.is-a.dev/orders.html"> <link rel="stylesheet" href="assets/veyrost-corporate.css?v=20261205-unified-account1"> class="panel account-summary-panel" id="auth-state" id="order-form" id="order" id="my-orders" data-lang="en" data-lang="ru" data-lang="tj" assets/veyrost-auth-guard.mjs assets/veyrost-auth-client.mjs href="account.html" supabase.from("orders").insert from("order_events").select function progressMarkup( customer_project_decision projectReleaseMarkup',
    "/account.html": '<title>Account access · VEYROST</title> <meta name="robots" content="noindex,nofollow"> <link rel="canonical" href="https://veyrost.is-a.dev/account.html"> <link rel="stylesheet" href="assets/veyrost-corporate.css?v=20261205-unified-account1"> id="auth-form" id="tab-register" id="tab-login" supabase.auth.signUp supabase.auth.signInWithPassword emailRedirectTo assets/veyrost-auth-client.mjs data-lang="en" data-lang="ru" data-lang="tj"',
    "/request-help.html": "",
    "/request-help-ru.html": "",
    "/request-help-tg.html": "",
    "/engineering-status.html": "ENGINEERING STATUS / TRANSPARENCY SOURCE EVIDENCE 121 of 127 criteria implemented. Audit date: 3 December 2026. Failed source criteria: 0. Pending: 6. 0/3 — planning, audit and guarded implementation agents are not yet present in the repository.",
    "/aura-lab.html": 'rel="canonical" href="https://veyrost.is-a.dev/aura-lab.html"',
    "/matter-lab.html": '<title>VEYROST MATTER ENGINE — Lab</title> <meta name="description" id="workspace" id="matterToggle" id="auraVisualToggle" id="saveLayout" id="resetLayout" id="restoreControls" matter-engine.js rel="canonical" href="https://veyrost.is-a.dev/matter-lab.html"',
    "/spatial.html": "DEVICE CHECK DEVICE READINESS RUN CHECKS",
    "/3d/": 'THE SERVICE CREW id="scene" id="service-controls" id="play" id="reduced-motion" id="audio-toggle" aria-pressed="false" id="audio-status" id="dialogue-caption" <details class="transcript-panel" id="transcript-panel"> data-i18n="transcriptTitle" id="dialogue-transcript" data-i18n-aria="transcriptLabel" ./scene.css?v=20261202-transcript1 ./src/main.js?v=20261202-transcript1 BACK TO SPATIAL LAB',
    "/person.html": 'rel="canonical" href="https://veyrost.is-a.dev/person.html" hreflang="en" hreflang="ru" hreflang="tg" hreflang="x-default" id="language-menu-toggle" id="language-menu" href="person.html" href="person-ru.html" href="person-tg.html" aria-current="page"',
    "/person-ru.html": 'rel="canonical" href="https://veyrost.is-a.dev/person-ru.html" hreflang="en" hreflang="ru" hreflang="tg" hreflang="x-default" id="language-menu-toggle" id="language-menu" href="person.html" href="person-ru.html" href="person-tg.html" aria-current="page"',
    "/person-tg.html": 'rel="canonical" href="https://veyrost.is-a.dev/person-tg.html" hreflang="en" hreflang="ru" hreflang="tg" hreflang="x-default" id="language-menu-toggle" id="language-menu" href="person.html" href="person-ru.html" href="person-tg.html" aria-current="page"',
    ...Object.fromEntries(articleEntries.map(entry => [entry.path, "ARTICLE"]))
  };
  const results = await verifySite({
    baseUrl: "https://veyrost.is-a.dev",
    projects: Array.from({ length: 23 }, () => ({ visibility: "public" })).concat([{ visibility: "private" }]),
    attempts: 1,
    verifyAssets: false,
    verifySeo: false,
    fetchImpl: async (url) => {
      const path = new URL(url).pathname;
      if (path === "/__veyrost_404_probe__") return response(url, notFoundHtml, 404);
      const feed = atomFeedFixtures.find(entry => entry.path === path);
      if (feed) return response(url, atomFeedXml(feed), 200, "application/xml; charset=utf-8");
      const article = articleEntries.find(entry => entry.path === path);
      if (article) return response(url, articlePage(article));
      const research = {
        "/research.html": researchPage("/research.html", "en", "UNDERSTAND."),
        "/research-ru.html": researchPage("/research-ru.html", "ru", "ИЗУЧАТЬ."),
        "/research-tg.html": researchPage("/research-tg.html", "tg", "ФАҲМЕД.")
      };
      const html = research[path] || requestHelpHtml[path] || (path === "/projects.html" || path === "/orders.html" ? page(routes[path] || "", undefined, projectCorporateAssets) : page(routes[path] || ""));
      return response(url, html);
    }
  });
  assert.equal(results.length, Object.keys(routes).length, "published route results must match the canonical route inventory");
  assert.deepEqual(results.map((result) => result.path).sort(), Object.keys(routes).sort());
});


test("published Atom feeds verify EN/RU/TJ locale, canonical links and every article entry", async () => {
  const requested = [];
  const result = await checkPublishedFeeds({
    attempts: 1,
    fetchImpl: async (url, options = {}) => {
      const path = new URL(url).pathname;
      const feed = atomFeedFixtures.find(item => item.path === path);
      assert.ok(feed, "unexpected feed request " + path);
      assert.ok(options.headers.accept.includes("application/atom+xml"));
      requested.push(path);
      return response(url, atomFeedXml(feed), 200, "application/xml; charset=utf-8");
    }
  });
  assert.deepEqual(requested.sort(), atomFeedFixtures.map(feed => feed.path).sort());
  assert.deepEqual(result.feeds.map(feed => feed.locale).sort(), ["en", "ru", "tj"]);
  assert.equal(result.entries, 6);
  assert.ok(result.feeds.every(feed => feed.entries === 2 && feed.contentType === "application/xml"));
});

test("published Atom feed verifier retries transient 404 propagation for every locale", async () => {
  const calls = new Map();
  const result = await checkPublishedFeeds({
    attempts: 2,
    delayMs: 0,
    wait: async () => {},
    fetchImpl: async url => {
      const path = new URL(url).pathname;
      const feed = atomFeedFixtures.find(item => item.path === path);
      const count = (calls.get(path) || 0) + 1;
      calls.set(path, count);
      return count === 1
        ? response(url, "", 404, "text/html")
        : response(url, atomFeedXml(feed), 200, "application/atom+xml; charset=utf-8");
    }
  });
  assert.equal(result.entries, 6);
  assert.deepEqual([...calls.values()].sort(), [2, 2, 2]);
});

test("published Atom feed verifier rejects wrong locale, duplicate IDs, bad MIME and off-origin redirects", async () => {
  const wrongLanguage = { ...atomFeedFixtures[0], language: "ru" };
  await assert.rejects(checkPublishedFeeds({
    attempts: 1,
    fetchImpl: async url => {
      const path = new URL(url).pathname;
      const feed = atomFeedFixtures.find(item => item.path === path);
      return response(url, atomFeedXml(path === "/feed.xml" ? wrongLanguage : feed), 200, "application/xml");
    }
  }), /Atom feed language mismatch/);

  const duplicate = { ...atomFeedFixtures[0], entries: [atomFeedFixtures[0].entries[0], atomFeedFixtures[0].entries[0]] };
  await assert.rejects(checkPublishedFeeds({
    attempts: 1,
    fetchImpl: async url => {
      const path = new URL(url).pathname;
      const feed = atomFeedFixtures.find(item => item.path === path);
      return response(url, atomFeedXml(path === "/feed.xml" ? duplicate : feed), 200, "application/xml");
    }
  }), /duplicate article entry ID/);

  await assert.rejects(checkPublishedFeeds({
    attempts: 1,
    fetchImpl: async url => response(url, atomFeedXml(atomFeedFixtures[0]), 200, "text/html")
  }), /unexpected Atom feed content type/);

  await assert.rejects(checkPublishedFeeds({
    attempts: 1,
    fetchImpl: async url => response("https://evil.example" + new URL(url).pathname, atomFeedXml(atomFeedFixtures[0]), 200, "application/xml")
  }), /redirected outside its canonical same-origin path/);
});


test("live 3D route requires the accessible transcript and versioned assets", () => {
  const html = page('THE SERVICE CREW id="scene" id="service-controls" id="play" id="reduced-motion" id="audio-toggle" aria-pressed="false" id="audio-status" id="dialogue-caption" <details class="transcript-panel" id="transcript-panel"> data-i18n="transcriptTitle" id="dialogue-transcript" data-i18n-aria="transcriptLabel" ./scene.css?v=20261202-transcript1 ./src/main.js?v=20261202-transcript1 BACK TO SPATIAL LAB');
  const checks = validatePublishedPage("https://veyrost.is-a.dev/3d/", html, counts);
  assert.ok(Array.isArray(checks) && checks.length > 0);
  assert.throws(() => validatePublishedPage("https://veyrost.is-a.dev/3d/", html.replace('id="dialogue-transcript"', 'id="transcript-placeholder"'), counts), /missing expected marker/);
});

test("published Atom feed verifier rejects impossible UTC calendar dates", async () => {
  await assert.rejects(checkPublishedFeeds({
    attempts: 1,
    fetchImpl: async url => {
      const path = new URL(url).pathname;
      const feed = atomFeedFixtures.find(item => item.path === path);
      const xml = atomFeedXml(feed).replace("2026-10-07T00:00:00Z", "2026-02-30T00:00:00Z");
      return response(url, xml, 200, "application/xml; charset=utf-8");
    }
  }), /invalid Atom dates/);
});
