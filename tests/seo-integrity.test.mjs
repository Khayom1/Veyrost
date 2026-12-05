import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditSeo } from "../scripts/seo-integrity.mjs";

const BASE = "https://veyrost.is-a.dev";
const PAIR = { en: "/en.html", ru: "/ru.html" };
const ALTERNATES = new Map([
  ["en", BASE + PAIR.en],
  ["ru", BASE + PAIR.ru],
  ["x-default", BASE + PAIR.en]
]);

function htmlPage(language, path, alternates, includeCanonical = true) {
  const links = [
    "<title>Fixture page</title>",
    '<meta name="description" content="Fixture description">'
  ];
  if (includeCanonical) links.push('<link rel="canonical" href="' + BASE + path + '">');
  for (const [hreflang, href] of alternates) {
    links.push('<link rel="alternate" hreflang="' + hreflang + '" href="' + href + '">');
  }
  links.push('<meta property="og:title" content="Fixture page">');
  links.push('<meta property="og:description" content="Fixture description">');
  links.push('<meta property="og:url" content="' + BASE + path + '">');
  links.push('<meta property="og:type" content="website">');
  links.push('<meta property="og:site_name" content="VEYROST">');
  links.push('<meta name="twitter:card" content="summary">');
  links.push('<meta name="twitter:title" content="Fixture page">');
  links.push('<meta name="twitter:description" content="Fixture description">');
  return '<!doctype html><html lang="' + language + '"><head>' + links.join("") + '</head><body></body></html>';
}

function sitemapEntry(path, alternates) {
  const links = [];
  for (const [hreflang, href] of alternates) {
    links.push('<xhtml:link rel="alternate" hreflang="' + hreflang + '" href="' + href + '"/>');
  }
  return '<url><loc>' + BASE + path + '</loc>' + links.join("") + '</url>';
}

function sitemap(entries) {
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' + entries.join("") + '</urlset>';
}


function articleHtml(path = "/posts/article.html", { articleOverrides = {}, image = BASE + "/banner.jpg", bannerSrc = "/banner.jpg", description = "Article description", bannerAlt = "Article banner" } = {}) {
  const canonical = BASE + path;
  const article = {
    "@context": "https://schema.org", "@type": "BlogPosting", "@id": canonical + "#article",
    "mainEntityOfPage": { "@type": "WebPage", "@id": canonical },
    "headline": "Article headline", description, image, "datePublished": "2026-12-02", "inLanguage": "en",
    "author": { "@type": "Organization", "name": "VEYROST AI Lab" },
    "publisher": { "@id": BASE + "/#organization" }, "isPartOf": { "@id": BASE + "/#website" }, ...articleOverrides
  };
  return '<!doctype html><html lang="en"><head><title>Article headline</title>' +
    '<meta name="description" content="' + description + '"><link rel="canonical" href="' + canonical + '">' +
    '<meta property="og:title" content="Article headline"><meta property="og:description" content="' + description + '">' +
    '<meta property="og:url" content="' + canonical + '"><meta property="og:type" content="article"><meta property="og:site_name" content="VEYROST">' +
    '<meta property="og:image" content="' + image + '"><meta property="og:image:alt" content="' + bannerAlt + '"><meta property="og:image:type" content="image/jpeg">' +
    '<meta name="twitter:card" content="summary"><meta name="twitter:title" content="Article headline"><meta name="twitter:description" content="' + description + '">' +
    '<meta name="twitter:image" content="' + image + '"><meta name="twitter:image:alt" content="' + bannerAlt + '">' +
    '<script type="application/ld+json">' + JSON.stringify(article) + '</script></head><body><article><h1>Article headline</h1>' +
    '<div class="meta">Verified &amp; Published: 2026-12-02 · VEYROST AI Lab</div>' +
    '<img class="banner" src="' + bannerSrc + '" alt="' + bannerAlt + '"></article></body></html>';
}
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "veyrost-seo-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(root, { recursive: true });
  return root;
}

function metaContent(html, attribute, name) {
  const tag = html.match(new RegExp(`<meta\\b(?=[^>]*\\b${attribute}=["']${name}["'])[^>]*>`, "i"))?.[0];
  return tag?.match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? null;
}

test("portfolio, press and project pages publish consistent Open Graph and Twitter metadata", async () => {
  const pages = ["portfolio.html", "press.html", "project-aura.html", "project-bozorcha.html", "project-shahrvand.html", "project-skillguard.html", "project-veyrost-devkit.html"];
  for (const page of pages) {
    const html = await readFile(new URL("../" + page, import.meta.url), "utf8");
    const title = metaContent(html, "property", "og:title");
    const description = metaContent(html, "property", "og:description");
    assert.ok(title, page + " must define og:title");
    assert.ok(description, page + " must define og:description");
    assert.equal(metaContent(html, "property", "og:site_name"), "VEYROST", page + " must identify the publisher");
    assert.equal(metaContent(html, "name", "twitter:title"), title, page + " Twitter title must match Open Graph");
    assert.equal(metaContent(html, "name", "twitter:description"), description, page + " Twitter description must match Open Graph");
  }
});

test("localized Person structured data uses the same profile image as Open Graph", async () => {
  for (const page of ["person.html", "person-ru.html", "person-tg.html"]) {
    const html = await readFile(new URL("../" + page, import.meta.url), "utf8");
    const marker = '<script type="application/ld+json">';
    const start = html.indexOf(marker);
    const end = html.indexOf("</script>", start);
    const block = start >= 0 && end > start ? html.slice(start + marker.length, end) : null;
    assert.ok(block, page + " must include ProfilePage JSON-LD");
    const profile = JSON.parse(block);
    const image = metaContent(html, "property", "og:image");
    assert.equal(profile.mainEntity?.image, image, page + " Person image must match Open Graph");
  }
});

test("published sitemap pages have exact self-canonicals and reciprocal locale annotations", async () => {
  const result = await auditSeo({ root: process.cwd() });
  assert.deepEqual(result.findings, []);
  assert.equal(result.pageCount, 40);
  assert.equal(result.localizedPageCount, 24);
  assert.equal(result.profilePageCount, 3);
  assert.equal(result.projectDirectoryItemCount, 23);
  assert.equal(result.articlePageCount, 12);
  assert.equal(result.articleStructuredDataCount, 12);
});

test("SEO audit accepts a complete reciprocal HTML and sitemap language set", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "en.html"), htmlPage("en", PAIR.en, ALTERNATES));
  await writeFile(join(root, "ru.html"), htmlPage("ru", PAIR.ru, ALTERNATES));
  await writeFile(join(root, "sitemap.xml"), sitemap([
    sitemapEntry(PAIR.en, ALTERNATES),
    sitemapEntry(PAIR.ru, ALTERNATES)
  ]));
  const result = await auditSeo({ root, requiredLocaleGroups: [{ en: PAIR.en, ru: PAIR.ru }] });
  assert.deepEqual(result.findings, []);
  assert.equal(result.localizedPageCount, 2);
});

test("SEO audit accepts a complete reciprocal English, Russian and Tajik language set", async (t) => {
  const root = await fixture(t);
  const group = { en: "/en.html", ru: "/ru.html", tg: "/tg.html" };
  const alternates = new Map([
    ["en", BASE + group.en],
    ["ru", BASE + group.ru],
    ["tg", BASE + group.tg],
    ["x-default", BASE + group.en]
  ]);
  for (const language of ["en", "ru", "tg"]) {
    await writeFile(join(root, language + ".html"), htmlPage(language, group[language], alternates));
  }
  await writeFile(join(root, "sitemap.xml"), sitemap([
    sitemapEntry(group.en, alternates),
    sitemapEntry(group.ru, alternates),
    sitemapEntry(group.tg, alternates)
  ]));
  const result = await auditSeo({ root, requiredLocaleGroups: [group] });
  assert.deepEqual(result.findings, []);
  assert.equal(result.localizedPageCount, 3);
});

test("SEO audit reports a required locale page missing from the sitemap", async (t) => {
  const root = await fixture(t);
  const group = { en: "/en.html", ru: "/ru.html" };
  const alternates = new Map([
    ["en", BASE + group.en],
    ["ru", BASE + group.ru],
    ["x-default", BASE + group.en]
  ]);
  await writeFile(join(root, "en.html"), htmlPage("en", group.en, alternates));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry(group.en, alternates)]));
  const result = await auditSeo({ root, requiredLocaleGroups: [group] });
  assert.ok(result.findings.some((finding) =>
    finding.code === "required_locale_page_missing" && finding.url === BASE + group.ru
  ));
});

test("SEO audit requires the complete Request Help EN/RU/TG group in the default locale inventory", async (t) => {
  const root = await fixture(t);
  const group = {
    en: "/request-help.html",
    ru: "/request-help-ru.html",
    tg: "/request-help-tg.html"
  };
  const alternates = new Map([
    ["en", BASE + group.en],
    ["ru", BASE + group.ru],
    ["tg", BASE + group.tg],
    ["x-default", BASE + group.en]
  ]);
  await writeFile(join(root, "request-help.html"), htmlPage("en", group.en, alternates));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry(group.en, alternates)]));
  const result = await auditSeo({ root });
  for (const language of ["ru", "tg"]) {
    assert.ok(result.findings.some((finding) =>
      finding.code === "required_locale_page_missing" && finding.url === BASE + group[language]
    ));
  }
});

test("SEO audit rejects missing self-canonical links", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "page.html"), htmlPage("en", "/page.html", new Map(), false));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/page.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "canonical_count_invalid"));
});

test("SEO audit detects HTML and sitemap hreflang disagreement", async (t) => {
  const root = await fixture(t);
  const brokenRussian = new Map([
    ["en", BASE + PAIR.en],
    ["ru", BASE + "/wrong.html"],
    ["x-default", BASE + PAIR.en]
  ]);
  await writeFile(join(root, "en.html"), htmlPage("en", PAIR.en, ALTERNATES));
  await writeFile(join(root, "ru.html"), htmlPage("ru", PAIR.ru, brokenRussian));
  await writeFile(join(root, "sitemap.xml"), sitemap([
    sitemapEntry(PAIR.en, ALTERNATES),
    sitemapEntry(PAIR.ru, ALTERNATES)
  ]));
  const result = await auditSeo({ root, requiredLocaleGroups: [{ en: PAIR.en, ru: PAIR.ru }] });
  assert.ok(result.findings.some((finding) => finding.code === "html_sitemap_hreflang_mismatch"));
});

test("SEO audit detects a non-reciprocal sitemap alternate set", async (t) => {
  const root = await fixture(t);
  const brokenRussian = new Map([
    ["en", BASE + PAIR.en],
    ["ru", BASE + "/wrong.html"],
    ["x-default", BASE + PAIR.en]
  ]);
  await writeFile(join(root, "en.html"), htmlPage("en", PAIR.en, ALTERNATES));
  await writeFile(join(root, "ru.html"), htmlPage("ru", PAIR.ru, brokenRussian));
  await writeFile(join(root, "sitemap.xml"), sitemap([
    sitemapEntry(PAIR.en, ALTERNATES),
    sitemapEntry(PAIR.ru, brokenRussian)
  ]));
  const result = await auditSeo({ root, requiredLocaleGroups: [{ en: PAIR.en, ru: PAIR.ru }] });
  assert.ok(result.findings.some((finding) => finding.code === "hreflang_not_reciprocal"));
  assert.ok(result.findings.some((finding) => finding.code === "required_locale_alternates_mismatch"));
});


test("SEO audit rejects an Open Graph URL that differs from the canonical URL", async (t) => {
  const root = await fixture(t);
  const html = htmlPage("en", "/page.html", new Map()).replace(
    'property="og:url" content="' + BASE + '/page.html"',
    'property="og:url" content="' + BASE + '/wrong.html"'
  );
  await writeFile(join(root, "page.html"), html);
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/page.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "og_url_mismatch"));
});

test("project directory SEO audit requires a CollectionPage ItemList", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "projects.html"), htmlPage("en", "/projects.html", new Map()));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/projects.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "project_collection_schema_count_invalid"));
});

test("homepage requires the verified Organization and WebSite JSON-LD graph", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), htmlPage("en", "/", new Map()));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "organization_schema_missing"));
  assert.ok(result.findings.some((finding) => finding.code === "website_schema_missing"));
});


test("SEO audit accepts BlogPosting metadata with the matching local banner asset", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "posts"), { recursive: true });
  await writeFile(join(root, "posts/article.html"), articleHtml());
  await writeFile(join(root, "banner.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/posts/article.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.deepEqual(result.findings, []);
  assert.equal(result.articlePageCount, 1);
  assert.equal(result.articleStructuredDataCount, 1);
});


test("SEO audit handles apostrophes inside quoted article metadata attributes", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "posts"), { recursive: true });
  await writeFile(join(root, "posts/article.html"), articleHtml("/posts/article.html", {
    description: "A tested method for AI's Devil's Advocate.",
    bannerAlt: "The Devil's Advocate banner"
  }));
  await writeFile(join(root, "banner.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/posts/article.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.deepEqual(result.findings, []);
});

test("SEO audit rejects mismatched article headline and share image", async (t) => {
  const root = await fixture(t);
  const externalImage = "https://images.example.invalid/banner.jpg";
  await mkdir(join(root, "posts"), { recursive: true });
  await writeFile(join(root, "posts/article.html"), articleHtml("/posts/article.html", {
    articleOverrides: { headline: "Incorrect headline", image: externalImage },
    image: externalImage
  }));
  await writeFile(join(root, "banner.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/posts/article.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "article_headline_mismatch"));
  assert.ok(result.findings.some((finding) => finding.code === "article_image_mismatch"));
  assert.ok(result.findings.some((finding) => finding.code === "og_image_mismatch"));
});

test("SEO audit rejects off-origin article banner URLs", async (t) => {
  const root = await fixture(t);
  const externalImage = "https://images.example.invalid/banner.jpg";
  await mkdir(join(root, "posts"), { recursive: true });
  await writeFile(join(root, "posts/article.html"), articleHtml("/posts/article.html", {
    image: externalImage, bannerSrc: externalImage
  }));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/posts/article.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "article_image_off_origin"));
});

test("SEO audit rejects article pages without BlogPosting structured data", async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, "posts"), { recursive: true });
  await writeFile(join(root, "posts/article.html"), htmlPage("en", "/posts/article.html", new Map()));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/posts/article.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "article_schema_count_invalid"));
});

test("SEO audit reports a non-object JSON-LD root without throwing", async (t) => {
  const root = await fixture(t);
  const html = htmlPage("en", "/page.html", new Map()).replace(
    "</head>", '<script type="application/ld+json">null</script></head>'
  );
  await writeFile(join(root, "page.html"), html);
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/page.html", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "jsonld_invalid"));
});

test("SEO audit rejects duplicate and off-origin sitemap locations", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "page.html"), htmlPage("en", "/page.html", new Map()));
  await writeFile(join(root, "sitemap.xml"), sitemap([
    sitemapEntry("/page.html", new Map()),
    sitemapEntry("/page.html", new Map()),
    '<url><loc>https://example.invalid/external.html</loc></url>'
  ]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "sitemap_duplicate_location"));
  assert.ok(result.findings.some((finding) => finding.code === "sitemap_url_off_origin"));
});