import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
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

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "veyrost-seo-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(root, { recursive: true });
  return root;
}

test("published sitemap pages have exact self-canonicals and reciprocal locale annotations", async () => {
  const result = await auditSeo({ root: process.cwd() });
  assert.deepEqual(result.findings, []);
  assert.equal(result.pageCount, 19);
  assert.equal(result.localizedPageCount, 10);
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

test("homepage requires the verified Organization and WebSite JSON-LD graph", async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), htmlPage("en", "/", new Map()));
  await writeFile(join(root, "sitemap.xml"), sitemap([sitemapEntry("/", new Map())]));
  const result = await auditSeo({ root, requiredLocaleGroups: [] });
  assert.ok(result.findings.some((finding) => finding.code === "organization_schema_missing"));
  assert.ok(result.findings.some((finding) => finding.code === "website_schema_missing"));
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