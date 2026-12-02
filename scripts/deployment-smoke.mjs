import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ARTICLE_LANGUAGE_GROUPS } from "../assets/article-language.mjs";

const articleRoutes = new Map();
for (const group of ARTICLE_LANGUAGE_GROUPS) {
  for (const [locale, path] of Object.entries(group)) articleRoutes.set(path, { locale, group });
}

export function getInventoryCounts(projects) {
  if (!Array.isArray(projects)) throw new TypeError("Project inventory must be an array");
  const privateCount = projects.filter((project) => project?.visibility === "private").length;
  return {
    publicCount: projects.length - privateCount,
    privateCount,
    totalCount: projects.length
  };
}

export function validatePublishedPage(url, html, counts) {
  const pathname = new URL(url).pathname || "/";
  if (typeof html !== "string" || !html.trim()) throw new Error(`${pathname}: empty HTML response`);
  if (!counts || !Number.isInteger(counts.publicCount) || !Number.isInteger(counts.privateCount)) {
    throw new TypeError("Valid public and private inventory counts are required");
  }

  const checks = [];
  const requireText = (value) => {
    if (!html.includes(value)) throw new Error(`${pathname}: missing expected marker "${value}"`);
    checks.push(value);
  };

  if (!/^<!doctype\s+html/i.test(html.trimStart())) throw new Error(`${pathname}: missing HTML doctype`);
  checks.push("HTML doctype");
  requireText("<html lang=");

  const corporateRoutes = new Set(["/", "/index.html", "/projects.html", "/studio.html", "/company.html", "/contact.html", "/engineering-status.html"]);
  const researchRoutes = new Map([
    ["/research.html", { lang: "en", heading: "UNDERSTAND." }],
    ["/research-ru.html", { lang: "ru", heading: "ИЗУЧАТЬ." }],
    ["/research-tg.html", { lang: "tg", heading: "ФАҲМЕД." }]
  ]);
  const requestHelpRoutes = new Map([
    ["/request-help.html", { locale: "en", lang: "en", heading: "REQUEST A USEFUL BUILD.", disclaimer: "Submitting a request does not guarantee acceptance, free delivery, a completion date or ongoing support." }],
    ["/request-help-ru.html", { locale: "ru", lang: "ru", heading: "ЗАПРОСИТЬ ПОЛЕЗНУЮ РАЗРАБОТКУ.", disclaimer: "Отправка не гарантирует принятие, бесплатное выполнение, срок завершения или дальнейшую поддержку." }],
    ["/request-help-tg.html", { locale: "tj", lang: "tg", heading: "ДАРХОСТИ ТАҲИЯИ АБЗОРИ ФОИДАНОК.", disclaimer: "Фиристодани дархост қабули он, иҷрои ройгон, муҳлати анҷом ё дастгирии минбаъдаро кафолат намедиҳад." }]
  ]);
  if (corporateRoutes.has(pathname)) {
    requireText("<title>");
    const corporateAssets = pathname === "/projects.html"
      ? { css: "assets/veyrost-corporate.css?v=20261202-project-compare1", js: "assets/veyrost-site.js?v=20261202-project-compare1" }
      : { css: "assets/veyrost-corporate.css?v=20261202-mobilefix1", js: "assets/veyrost-site.js?v=20261202-status-i18n1" };
    requireText(corporateAssets.css);
    requireText(corporateAssets.js);
    requireText('<meta name="description"');
    requireText('id="menu-toggle"');
    requireText('id="mobile-nav"');
    requireText('class="language-switch" role="group" aria-label="Interface language"');
    requireText('data-lang="en" class="active" aria-pressed="true"');
    requireText('data-lang="ru" aria-pressed="false"');
    requireText('data-lang="tj" aria-pressed="false"');
  }

  if (pathname === "/" || pathname === "/index.html") {
    requireText(`${counts.publicCount} public repositories`);
    requireText("VERIFIED DIRECTORY");
    requireText("PROJECT SUPPORT");
    requireText('href="https://github.com/Khayom1/Veyrost/issues/new?template=help-request.md"');
  } else if (pathname === "/projects.html") {
    requireText(`${counts.publicCount} public repositories`);
    requireText(`${counts.publicCount} PUBLIC + ${counts.privateCount} PRIVATE`);
    requireText('id="project-search"');
    requireText('id="project-grid"');
    requireText('id="project-filter"');
    requireText('<option value="All">All</option>');
    requireText('<option value="Commerce">Commerce</option>');
    const expectedCards = Number.isInteger(counts.totalCount) ? counts.totalCount : counts.publicCount + counts.privateCount;
    const staticCards = [...html.matchAll(/<article\b[^>]*class=["\']card project-card["\'][^>]*>/gi)];
    if (staticCards.length !== expectedCards) {
      throw new Error(`${pathname}: expected ${expectedCards} server-rendered project cards, found ${staticCards.length}`);
    }
    checks.push(`${expectedCards} server-rendered project cards`);
  } else if (pathname === "/studio.html") {
    requireText('id="workspace-settings"');
    requireText("AI Security & Interaction");
    requireText("Private Systems");
    requireText('data-local-toggle="reduced-motion"');
  } else if (pathname === "/company.html") {
    requireText("<main");
    requireText('href="person.html">OPEN PROFILE ↗</a>');
    requireText('href="https://github.com/Khayom1"');
  } else if (researchRoutes.has(pathname)) {
    const researchRoute = researchRoutes.get(pathname);
    requireText("<title>");
    requireText("assets/veyrost-corporate.css?v=20261202-mobilefix1");
    requireText("assets/research-locales.css");
    requireText("assets/research-locales.mjs");
    requireText("assets/veyrost-site.js?v=20261202-status-i18n1");
    requireText('<meta name="description"');
    requireText('id="menu-toggle"');
    requireText('id="mobile-nav"');
    requireText(`<html lang="${researchRoute.lang}">`);
    requireText('rel="canonical"');
    requireText(`href="https://veyrost.is-a.dev${pathname}"`);
    requireText('hreflang="en"');
    requireText('hreflang="ru"');
    requireText('hreflang="tg"');
    requireText('hreflang="x-default"');
    requireText('class="language-switch research-language-switch"');
    requireText('href="research.html"');
    requireText('href="research-ru.html"');
    requireText('href="research-tg.html"');
    requireText('aria-current="page"');
    requireText(researchRoute.heading);
    requireText("<main");
  } else if (requestHelpRoutes.has(pathname)) {
    const helpRoute = requestHelpRoutes.get(pathname);
    requireText("<title>");
    requireText('<meta name="description"');
    requireText("assets/veyrost-corporate.css?v=20261202-mobilefix1");
    requireText("assets/request-help.css");
    requireText("assets/request-help-locale.mjs");
    requireText(`<html lang="${helpRoute.lang}" data-request-help-locale="${helpRoute.locale}">`);
    requireText('rel="canonical"');
    requireText(`href="https://veyrost.is-a.dev${pathname}"`);
    requireText('hreflang="en"');
    requireText('hreflang="ru"');
    requireText('hreflang="tg"');
    requireText('hreflang="x-default"');
    requireText('class="language-switch request-help-language-switch"');
    requireText('href="request-help.html"');
    requireText('href="request-help-ru.html"');
    requireText('href="request-help-tg.html"');
    requireText('aria-current="page"');
    requireText('href="https://github.com/Khayom1/Veyrost/issues/new?template=help-request.md"');
    requireText('target="_blank" rel="noopener noreferrer"');
    requireText(helpRoute.heading);
    requireText(helpRoute.disclaimer);
    requireText("<main");
  } else if (pathname === "/contact.html") {
    requireText("<main");
  } else if (pathname === "/engineering-status.html") {
    requireText("ENGINEERING STATUS / TRANSPARENCY");
    requireText("SOURCE EVIDENCE");
    requireText("121 of 127 criteria implemented.");
    requireText("Audit date: 2 December 2026. Failed source criteria: 0. Pending: 6.");
    requireText("0/3 — planning, audit and guarded implementation agents are not yet present in the repository.");
  } else if (pathname === "/spatial.html") {
    requireText("DEVICE CHECK");
    requireText("DEVICE READINESS");
    requireText("RUN CHECKS");
  } else if (pathname === "/3d/") {
    requireText("THE SERVICE CREW");
    requireText('id="scene"');
    requireText('id="service-controls"');
    requireText('id="play"');
    requireText('id="reduced-motion"');
    requireText('id="audio-toggle"');
    requireText('aria-pressed="false"');
    requireText('id="audio-status"');
    requireText('id="dialogue-caption"');
    requireText("BACK TO SPATIAL LAB");
  } else if (pathname === "/aura-lab.html") {
    requireText("<title>");
    requireText('<meta name="description"');
    requireText('rel="canonical"');
    requireText('href="https://veyrost.is-a.dev/aura-lab.html"');
  } else if (["/person.html", "/person-ru.html", "/person-tg.html"].includes(pathname)) {
    const canonical = `href="https://veyrost.is-a.dev${pathname}"`;
    requireText('rel="canonical"');
    requireText(canonical);
    requireText('hreflang="en"');
    requireText('hreflang="ru"');
    requireText('hreflang="tg"');
    requireText('hreflang="x-default"');
    requireText('class="language-nav"');
    requireText('href="person.html"');
    requireText('href="person-ru.html"');
    requireText('href="person-tg.html"');
    requireText('aria-current="page"');
  } else if (articleRoutes.has(pathname)) {
    const articleRoute = articleRoutes.get(pathname);
    const locale = articleRoute.locale;
    const languageLabels = { en: "Article languages", ru: "Языки статьи", tj: "Забони мақола" };
    const lang = locale === "tj" ? "tg" : locale;
    requireText("<title>");
    requireText('<meta name="description"');
    requireText('<meta name="robots" content="index, follow">');
    requireText('<html lang="' + lang + '">');
    requireText('<link rel="canonical" href="https://veyrost.is-a.dev' + pathname + '">');
    requireText('hreflang="en"');
    requireText('hreflang="ru"');
    requireText('hreflang="tg"');
    requireText('hreflang="x-default"');
    requireText('class="article-language-links"');
    requireText('aria-label="' + languageLabels[locale] + '"');
    requireText("../assets/article-language.css");
    requireText("../assets/article-language.mjs");
    requireText("<article");
    for (const [targetLocale, targetPath] of Object.entries(articleRoute.group)) {
      const code = targetLocale === "tj" ? "tg" : targetLocale;
      const active = targetLocale === locale ? ' aria-current="page"' : "";
      requireText('href="../' + targetPath.replace(/^\/+/, "") + '" data-article-locale="' + targetLocale + '" hreflang="' + code + '" lang="' + code + '"' + active);
    }
  } else {
    throw new Error(`${pathname}: route is not covered by the deployment smoke test`);
  }

  return checks;
}

function parseTagAttributes(tag) {
  const attributes = new Map();
  for (const match of tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attributes.set(match[1].toLowerCase(), (match[2] ?? match[3] ?? match[4] ?? "").replace(/&amp;/gi, "&"));
  }
  return attributes;
}

function parseSrcset(value) {
  return String(value || "").split(",").map((entry) => entry.trim().split(/\s+/, 1)[0]).filter(Boolean);
}

export function extractLocalAssetUrls(html, pageUrl) {
  const page = new URL(pageUrl);
  const source = String(html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, "$1")
    .replace(/(<style\b[^>]*>)[\s\S]*?<\/style\s*>/gi, "$1");
  const urls = new Set();
  const add = (value) => {
    const raw = String(value || "").trim();
    if (!raw || /^(?:data|blob|javascript):/i.test(raw)) return;
    let target;
    try { target = new URL(raw, page); }
    catch { throw new Error(page.pathname + ": invalid resource URL " + raw); }
    if (!["http:", "https:"].includes(target.protocol) || target.origin !== page.origin) return;
    if (target.username || target.password) throw new Error(page.pathname + ": resource URL contains credentials");
    target.hash = "";
    urls.add(target.toString());
  };

  for (const match of source.matchAll(/<(link|script|img|source|video|audio|iframe|object|embed|image|use|input)\b[^>]*>/gi)) {
    const tagName = match[1].toLowerCase();
    const attributes = parseTagAttributes(match[0]);
    if (tagName === "link") {
      const rel = attributes.get("rel") || "";
      if (!/(?:stylesheet|modulepreload|preload|icon|apple-touch-icon|manifest|mask-icon)/i.test(rel)) continue;
      add(attributes.get("href"));
      continue;
    }
    const names = tagName === "video" ? ["src", "poster"] : tagName === "object" ? ["data"] : ["src"];
    for (const name of names) add(attributes.get(name));
    if (tagName === "image" || tagName === "use") {
      add(attributes.get("href"));
      add(attributes.get("xlink:href"));
    }
    for (const candidate of parseSrcset(attributes.get("srcset"))) add(candidate);
  }
  return [...urls].sort();
}

export function getCritical3DAssetUrls(pageUrl) {
  const page = new URL(pageUrl);
  if (!["/spatial.html", "/3d/", "/3d/index.html"].includes(page.pathname)) return [];
  const models = ["service-vehicle", "robot-technician", "robot-assistant"];
  return models.flatMap((name) => [
    new URL("/3d/assets/" + name + ".glb", page.origin).toString(),
    new URL("/3d/assets/" + name + ".glb.gz", page.origin).toString()
  ]);
}

function expectedAssetContentType(url) {
  const pathname = new URL(url).pathname.toLowerCase();
  if (pathname.endsWith(".css")) return { values: ["text/css"] };
  if (/\.(?:js|mjs)$/.test(pathname)) return { values: ["text/javascript", "application/javascript", "application/ecmascript", "text/ecmascript"] };
  if (pathname.endsWith(".svg")) return { values: ["image/svg+xml"] };
  if (pathname.endsWith(".glb")) return { values: ["model/gltf-binary", "application/octet-stream"] };
  if (pathname.endsWith(".gz")) return { values: ["application/gzip", "application/octet-stream", "model/gltf-binary"] };
  if (pathname.endsWith(".webmanifest")) return { values: ["application/manifest+json", "application/json"] };
  if (pathname.endsWith(".json")) return { values: ["application/json"] };
  if (pathname.endsWith(".wasm")) return { values: ["application/wasm"] };
  if (pathname.endsWith(".xml")) return { values: ["application/xml", "text/xml"] };
  if (pathname.endsWith(".html")) return { values: ["text/html"] };
  if (pathname.endsWith(".txt")) return { values: ["text/plain"] };
  if (pathname.endsWith(".pdf")) return { values: ["application/pdf"] };
  if (pathname.endsWith(".woff2")) return { values: ["font/woff2", "application/font-woff", "application/octet-stream"] };
  if (pathname.endsWith(".woff")) return { values: ["font/woff", "application/font-woff", "application/octet-stream"] };
  if (pathname.endsWith(".ico")) return { values: ["image/x-icon", "image/vnd.microsoft.icon", "image/png"] };
  if (/\.(?:png|jpe?g|gif|webp|avif)$/.test(pathname)) return { prefix: "image/" };
  if (pathname.endsWith(".mp3")) return { values: ["audio/mpeg"] };
  if (pathname.endsWith(".ogg")) return { values: ["audio/ogg", "video/ogg"] };
  if (pathname.endsWith(".wav")) return { values: ["audio/wav", "audio/x-wav"] };
  if (pathname.endsWith(".mp4")) return { values: ["video/mp4"] };
  return null;
}

function contentTypeMatches(url, contentType) {
  const expected = expectedAssetContentType(url);
  if (!expected) return true;
  if (!contentType) return false;
  if (expected.prefix) return contentType.startsWith(expected.prefix);
  return expected.values.includes(contentType);
}

export async function checkPublishedAsset(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const attempts = options.attempts ?? 3;
  const delayMs = options.delayMs ?? 750;
  const wait = options.wait ?? ((ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms)));
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      let response = await fetchImpl(url, {
        method: "HEAD",
        redirect: "follow",
        headers: { accept: "*/*", "cache-control": "no-cache", pragma: "no-cache" },
        signal: AbortSignal.timeout(15000)
      });
      if (response.status === 405 || response.status === 501) {
        response = await fetchImpl(url, {
          method: "GET",
          redirect: "follow",
          headers: { accept: "*/*", range: "bytes=0-0", "cache-control": "no-cache" },
          signal: AbortSignal.timeout(15000)
        });
      }
      if (!response.ok) throw new Error("HTTP " + response.status);
      const requested = new URL(url);
      const finalUrl = response.url || url;
      const resolved = new URL(finalUrl);
      if (resolved.origin !== requested.origin || resolved.pathname !== requested.pathname || resolved.username || resolved.password) {
        throw new Error("Unexpected asset redirect: " + resolved.origin + resolved.pathname);
      }
      const contentType = (response.headers?.get?.("content-type") || "").split(";", 1)[0].trim().toLowerCase();
      if (!contentTypeMatches(url, contentType)) {
        throw new Error("Unexpected content type: " + (contentType || "missing"));
      }
      if (response.headers?.get?.("content-length") === "0") throw new Error("Empty asset response");
      try { await response.body?.cancel?.(); } catch {}
      return { url, status: response.status, contentType };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(delayMs);
    }
  }
  throw new Error(url + " failed after " + attempts + " attempts: " + (lastError?.message || "unknown error"));
}

async function checkPublishedSitemapOnce({
  baseUrl = "https://veyrost.is-a.dev",
  fetchImpl = fetch,
  verifyPages = true,
  concurrency = 6
} = {}) {
  const origin = new URL(baseUrl).origin;
  const sitemapUrl = new URL("/sitemap.xml", origin).toString();
  const response = await fetchImpl(sitemapUrl, {
    method: "GET",
    redirect: "follow",
    headers: { accept: "application/xml,text/xml", "cache-control": "no-cache" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Sitemap returned HTTP " + response.status);
  const contentType = (response.headers?.get?.("content-type") || "").toLowerCase();
  if (!contentType.includes("application/xml") && !contentType.includes("text/xml")) {
    throw new Error("Sitemap has unexpected content type: " + (contentType || "missing"));
  }
  const finalUrl = new URL(response.url || sitemapUrl);
  if (finalUrl.origin !== origin || finalUrl.pathname !== "/sitemap.xml") {
    throw new Error("Sitemap redirected outside its canonical same-origin path");
  }
  const xml = await response.text();
  if (!/<urlset\b/i.test(xml)) throw new Error("Sitemap is missing its urlset root");
  const rawLocs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((match) =>
    match[1].trim().replace(/&amp;/gi, "&")
  );
  if (rawLocs.length < 11) throw new Error("Sitemap is missing expected public route coverage");
  const urls = rawLocs.map((value) => {
    let url;
    try { url = new URL(value); }
    catch { throw new Error("Sitemap contains an invalid location: " + value); }
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password || url.search || url.hash) {
      throw new Error("Sitemap location is not a canonical same-origin HTTPS URL: " + value);
    }
    return url;
  });
  const canonical = urls.map((url) => url.toString());
  if (new Set(canonical).size !== canonical.length) throw new Error("Sitemap contains duplicate locations");
  const paths = new Set(urls.map((url) => url.pathname));
  const required = [
    "/", "/projects.html", "/studio.html", "/company.html", "/research.html",
    "/research-ru.html", "/research-tg.html", "/request-help.html", "/request-help-ru.html", "/request-help-tg.html", "/contact.html", "/engineering-status.html", "/spatial.html", "/3d/", "/person.html", "/person-ru.html", "/person-tg.html", "/aura-lab.html"
  ];
  const missing = required.filter((path) => !paths.has(path));
  if (missing.length) throw new Error("Sitemap is missing required routes: " + missing.join(", "));
  const pageUrls = canonical.filter((value) => /\.html$/i.test(new URL(value).pathname));
  const checkedPages = verifyPages
    ? await mapWithConcurrency(pageUrls, concurrency, (url) => checkPublishedAsset(url, { fetchImpl, attempts: 2, delayMs: 500 }))
    : [];
  return { url: sitemapUrl, count: canonical.length, paths: [...paths].sort(), checkedPages: checkedPages.length };
}

export async function checkPublishedSitemap(options = {}) {
  const {
    attempts = 5,
    delayMs = 1000,
    wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    ...onceOptions
  } = options;
  const maxAttempts = Math.max(1, Math.min(30, Number.isInteger(attempts) ? attempts : 5));
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await checkPublishedSitemapOnce(onceOptions);
    } catch (error) {
      lastError = error;
      const message = String(error?.message || error);
      const retryable =
        message.includes("Sitemap is missing required routes") ||
        message.includes("Sitemap is missing expected public route coverage") ||
        message.includes("Sitemap returned HTTP 404") ||
        message.includes("Sitemap returned HTTP 5") ||
        message.includes("Sitemap has unexpected content type") ||
        message.includes("Sitemap is missing its urlset root") ||
        message.includes("HTTP 404") ||
        message.includes("HTTP 5");
      if (!retryable || attempt === maxAttempts) throw error;
      await wait(delayMs);
    }
  }
  throw lastError;
}

export async function checkPublishedRobots({
  baseUrl = "https://veyrost.is-a.dev",
  fetchImpl = fetch
} = {}) {
  const origin = new URL(baseUrl).origin;
  const robotsUrl = new URL("/robots.txt", origin).toString();
  const response = await fetchImpl(robotsUrl, {
    method: "GET",
    redirect: "follow",
    headers: { accept: "text/plain", "cache-control": "no-cache" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("robots.txt returned HTTP " + response.status);
  const contentType = (response.headers?.get?.("content-type") || "").toLowerCase();
  if (!contentType.includes("text/plain")) throw new Error("robots.txt has unexpected content type: " + (contentType || "missing"));
  const finalUrl = new URL(response.url || robotsUrl);
  if (finalUrl.origin !== origin || finalUrl.pathname !== "/robots.txt") {
    throw new Error("robots.txt redirected outside its canonical same-origin path");
  }
  const lines = (await response.text()).split(/\r?\n/).map((line) => line.replace(/#.*$/, "").trim()).filter(Boolean);
  const directives = lines.map((line) => line.match(/^([^:]+):\s*(.*)$/)).filter(Boolean)
    .map((match) => ({ name: match[1].trim().toLowerCase(), value: match[2].trim() }));
  if (!directives.some((item) => item.name === "user-agent" && item.value === "*")) {
    throw new Error("robots.txt is missing the wildcard user-agent group");
  }
  if (directives.some((item) => item.name === "disallow" && item.value === "/")) {
    throw new Error("robots.txt disallows the entire site");
  }
  if (!directives.some((item) => item.name === "allow" && item.value === "/")) {
    throw new Error("robots.txt does not explicitly allow public crawling");
  }
  const expectedSitemap = new URL("/sitemap.xml", origin).toString();
  if (!directives.some((item) => item.name === "sitemap" && item.value === expectedSitemap)) {
    throw new Error("robots.txt is missing the canonical sitemap directive");
  }
  return { url: robotsUrl, sitemap: expectedSitemap, allowsPublicCrawling: true };
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const count = Math.min(items.length, Math.max(1, limit));
  await Promise.all(Array.from({ length: count }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }));
  return results;
}

export async function checkPublishedRoute(url, {
  counts,
  fetchImpl = fetch,
  attempts = 5,
  delayMs = 5000,
  wait = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms)),
  verifyAssets = false,
  assetAttempts = 3,
  assetDelayMs = 750,
  assetConcurrency = 6,
  assetCache
} = {}) {
  if (!counts) throw new TypeError("Inventory counts are required");
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        method: "GET",
        redirect: "follow",
        headers: {
          accept: "text/html",
          "cache-control": "no-cache",
          pragma: "no-cache"
        },
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const contentType = response.headers?.get?.("content-type") ?? "";
      if (!contentType.toLowerCase().includes("text/html")) {
        throw new Error(`Unexpected content type: ${contentType || "missing"}`);
      }

      const html = await response.text();
      const requestedUrl = new URL(url);
      const finalUrl = response.url || url;
      const resolvedUrl = new URL(finalUrl);
      if (resolvedUrl.origin !== requestedUrl.origin || resolvedUrl.username || resolvedUrl.password) {
        throw new Error(`Unexpected redirect origin: ${resolvedUrl.origin}`);
      }
      const requestedPath = requestedUrl.pathname || "/";
      const finalPath = resolvedUrl.pathname || "/";
      const canonicalIndexRedirect = requestedPath === "/index.html" && finalPath === "/";
      if (finalPath !== requestedPath && !canonicalIndexRedirect) {
        throw new Error(`Unexpected redirect path: ${finalPath}`);
      }

      const checks = validatePublishedPage(finalUrl, html, counts);
      let assets = [];
      if (verifyAssets) {
        const assetUrls = [...new Set([
          ...extractLocalAssetUrls(html, finalUrl),
          ...getCritical3DAssetUrls(finalUrl)
        ])];
        if (assetUrls.length > 80) throw new Error(requestedPath + ": asset inventory exceeds the 80-resource safety limit");
        assets = await mapWithConcurrency(assetUrls, assetConcurrency, (assetUrl) => {
          let pending = assetCache instanceof Map ? assetCache.get(assetUrl) : null;
          if (!pending) {
            pending = checkPublishedAsset(assetUrl, { fetchImpl, attempts: assetAttempts, delayMs: assetDelayMs, wait });
            if (assetCache instanceof Map) {
              assetCache.set(assetUrl, pending);
              pending.catch(() => {
                if (assetCache.get(assetUrl) === pending) assetCache.delete(assetUrl);
              });
            }
          }
          return pending;
        });
      }
      return {
        path: new URL(url).pathname || "/",
        status: response.status,
        finalUrl,
        checks,
        assets
      };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(delayMs);
    }
  }

  throw new Error(`${url} failed after ${attempts} attempts: ${lastError?.message || "unknown error"}`);
}


export async function checkPublishedNotFoundPage({
  baseUrl = process.env.SITE_BASE_URL || "https://veyrost.is-a.dev",
  fetchImpl = fetch,
  probePath = "/__veyrost_404_probe__",
  attempts = 5,
  delayMs = 5000,
  wait = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms))
} = {}) {
  if (typeof probePath !== "string" || !probePath.startsWith("/") || probePath.startsWith("//")) {
    throw new TypeError("Not-found probe path must be a same-origin absolute path");
  }
  const requestedUrl = new URL(probePath, baseUrl);
  const expectedOrigin = new URL(baseUrl).origin;
  if (requestedUrl.origin !== expectedOrigin || requestedUrl.pathname !== probePath) {
    throw new Error("Not-found probe must remain on the canonical site origin and path");
  }
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetchImpl(requestedUrl.toString(), {
        method: "GET",
        redirect: "follow",
        headers: { accept: "text/html", "cache-control": "no-cache", pragma: "no-cache" },
        signal: AbortSignal.timeout(15000)
      });
      if (response.status !== 404) throw new Error("Expected HTTP 404, received " + response.status);
      const contentType = response.headers?.get?.("content-type") ?? "";
      if (!contentType.toLowerCase().includes("text/html")) {
        throw new Error("Unexpected 404 content type: " + (contentType || "missing"));
      }
      const html = await response.text();
      const finalUrl = response.url || requestedUrl.toString();
      const resolvedUrl = new URL(finalUrl);
      if (resolvedUrl.origin !== expectedOrigin || resolvedUrl.username || resolvedUrl.password) {
        throw new Error("Unexpected 404 redirect origin: " + resolvedUrl.origin);
      }
      if (![probePath, "/404.html"].includes(resolvedUrl.pathname)) {
        throw new Error("Unexpected 404 redirect path: " + resolvedUrl.pathname);
      }
      const markers = [
        "<!doctype html>",
        '<meta name="robots" content="noindex, nofollow">',
        'id="main"',
        "data-locale-text",
        'data-lang="en"',
        'data-lang="ru"',
        'data-lang="tj"',
        "assets/veyrost-404.css",
        "assets/veyrost-404.mjs",
        'href="/projects.html"',
        'href="/request-help.html"',
        'href="/contact.html"',
        "THIS ROUTE DOESN'T EXIST.",
        "ЭТОЙ СТРАНИЦЫ НЕТ.",
        "ИН САҲИФА ВУҶУД НАДОРАД."
      ];
      for (const marker of markers) {
        if (!html.includes(marker)) throw new Error("404 page is missing required marker " + marker);
      }
      if (/<link\b[^>]*rel=["']canonical["']/i.test(html)) {
        throw new Error("404 page must not publish a canonical URL");
      }
      return { path: probePath, status: 404, finalUrl, checks: markers };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await wait(delayMs);
    }
  }
  throw new Error("Custom 404 verification failed after " + attempts + " attempts: " + (lastError?.message || "unknown error"));
}

async function loadInventory() {
  const sourcePath = new URL("../assets/projects-data.js", import.meta.url);
  const source = await readFile(sourcePath, "utf8");
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
  const module = await import(moduleUrl);
  return module.projects;
}

export async function verifySite({
  baseUrl = process.env.SITE_BASE_URL || "https://veyrost.is-a.dev",
  projects,
  fetchImpl = fetch,
  attempts = 5,
  delayMs = 5000,
  wait,
  verifyAssets = true,
  assetConcurrency = 6,
  verifySeo = true,
  verifySitemapPages = true
} = {}) {
  const counts = getInventoryCounts(projects);
  const routes = [
    "/",
    "/index.html",
    "/projects.html",
    "/studio.html",
    "/company.html",
    "/research.html",
    "/research-ru.html",
    "/research-tg.html",
    "/request-help.html",
    "/request-help-ru.html",
    "/request-help-tg.html",
    "/contact.html",
    "/engineering-status.html",
    "/aura-lab.html",
    "/spatial.html",
    "/3d/",
    "/person.html",
    "/person-ru.html",
    "/person-tg.html",
    ...articleRoutes.keys()
  ];

  const assetCache = new Map();
  const routeResults = Promise.all(routes.map((route) => checkPublishedRoute(
    new URL(route, baseUrl).toString(),
    { counts, fetchImpl, attempts, delayMs, verifyAssets, assetConcurrency, assetCache, ...(wait ? { wait } : {}) }
  )));
  const seoResults = verifySeo
    ? Promise.all([
        checkPublishedSitemap({ baseUrl, fetchImpl, verifyPages: verifySitemapPages, concurrency: assetConcurrency, attempts, delayMs, ...(wait ? { wait } : {}) }),
        checkPublishedRobots({ baseUrl, fetchImpl })
      ])
    : Promise.resolve(null);
  const notFoundResult = checkPublishedNotFoundPage({
    baseUrl, fetchImpl, attempts, delayMs, ...(wait ? { wait } : {})
  });
  const [results, seo, notFound] = await Promise.all([routeResults, seoResults, notFoundResult]);

  if (seo) {
    console.log("PASS sitemap.xml · " + seo[0].count + " canonical locations · " + seo[0].checkedPages + " published HTML pages checked");
    console.log("PASS robots.txt · public crawling allowed · canonical sitemap declared");
  }
  for (const result of results) {
    console.log("PASS " + result.path + " · HTTP " + result.status + " · " + result.checks.length + " assertions · " + result.assets.length + " first-party assets");
  }
  console.log("PASS custom 404 · HTTP " + notFound.status + " · " + notFound.checks.length + " assertions · noindex + EN/RU/TJ navigation");
  console.log(`PASS ${results.length} public routes · ${counts.publicCount} public + ${counts.privateCount} private inventory records`);
  return results;
}

async function main() {
  const projects = await loadInventory();
  const attempts = Number.parseInt(process.env.SITE_SMOKE_ATTEMPTS || "5", 10);
  const delayMs = Number.parseInt(process.env.SITE_SMOKE_DELAY_MS || "5000", 10);
  if (!Number.isInteger(attempts) || attempts < 1 || !Number.isInteger(delayMs) || delayMs < 0) {
    throw new Error("SITE_SMOKE_ATTEMPTS and SITE_SMOKE_DELAY_MS must be valid non-negative integers");
  }
  await verifySite({ projects, attempts, delayMs });
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
