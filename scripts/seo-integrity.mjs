import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_BASE_URL = "https://veyrost.is-a.dev";
const REQUIRED_LOCALE_GROUPS = [
  { en: "/person.html", ru: "/person-ru.html" },
  { en: "/posts/counterfactual-adversarial-self-critique-prompt-en.html", ru: "/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html" },
  { en: "/posts/three-phase-verification-prompt-en.html", ru: "/posts/trehfaznaya-verifikaciya-prompt-ru.html" },
  { en: "/posts/chain-of-contradiction-prompt-technique-en.html", ru: "/posts/cepochka-protivorechiy-prompt-tehnika-ru.html" },
  { en: "/posts/devils-advocate-prompt-ai-self-critique-en.html", ru: "/posts/prompt-advokat-dyavola-samokritika-ii-ru.html" }
];

function parseAttributes(tag) {
  const attributes = new Map();
  for (const match of String(tag).matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attributes.set(match[1].toLowerCase(), (match[2] ?? match[3] ?? match[4] ?? "").replace(/&amp;/gi, "&"));
  }
  return attributes;
}

function parseLinkSet(tags, source, findings, url) {
  const links = new Map();
  for (const tag of tags) {
    const attributes = parseAttributes(tag);
    const rel = (attributes.get("rel") || "").toLowerCase().split(/\s+/);
    if (!rel.includes("alternate")) {
      findings.push({ code: source + "_invalid_rel", url, message: "Language alternate link must use rel=alternate" });
      continue;
    }
    const language = (attributes.get("hreflang") || "").trim().toLowerCase();
    const href = (attributes.get("href") || "").trim();
    if (!language || !href) {
      findings.push({ code: source + "_missing_attribute", url, message: "Alternate link needs both hreflang and href" });
      continue;
    }
    if (links.has(language)) {
      findings.push({ code: source + "_duplicate_language", url, message: "Duplicate hreflang value: " + language });
      continue;
    }
    links.set(language, href);
  }
  return links;
}

function parseMetaValues(tags, attributeName, prefix, source, url, findings) {
  const values = new Map();
  for (const tag of tags) {
    const attributes = parseAttributes(tag);
    const key = (attributes.get(attributeName) || "").toLowerCase();
    if (!key.startsWith(prefix)) continue;
    const name = key.slice(prefix.length);
    const content = (attributes.get("content") || "").trim();
    if (values.has(name)) {
      findings.push({ code: source + "_duplicate", url, message: "Duplicate " + key + " metadata" });
    } else {
      values.set(name, content);
    }
  }
  return values;
}

function parseJsonLd(html, url, findings) {
  const items = [];
  const contexts = [];
  const scripts = [...String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)];
  for (const match of scripts) {
    let document;
    try {
      document = JSON.parse(match[1]);
    } catch {
      findings.push({ code: "jsonld_invalid", url, message: "JSON-LD script is not valid JSON" });
      continue;
    }
    contexts.push(document["@context"]);
    if (Array.isArray(document["@graph"])) items.push(...document["@graph"]);
    else items.push(document);
  }
  return { items, contexts };
}

function parsePage(html, url, findings) {
  const head = String(html).match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)?.[1] || "";
  const htmlTag = String(html).match(/<html\b[^>]*>/i)?.[0] || "";
  const lang = (parseAttributes(htmlTag).get("lang") || "").trim().toLowerCase();
  const title = (head.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || "").trim()
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&#x27;/gi, "'");
  const metaTags = [...head.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
  const descriptions = metaTags
    .filter((tag) => (parseAttributes(tag).get("name") || "").toLowerCase() === "description")
    .map((tag) => (parseAttributes(tag).get("content") || "").trim());
  const linkTags = [...head.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  const canonical = [];
  const alternateTags = [];
  for (const tag of linkTags) {
    const attrs = parseAttributes(tag);
    const rel = (attrs.get("rel") || "").toLowerCase().split(/\s+/);
    if (rel.includes("canonical")) canonical.push((attrs.get("href") || "").trim());
    if (rel.includes("alternate") && attrs.has("hreflang")) alternateTags.push(tag);
  }
  return {
    lang,
    title,
    descriptions,
    canonical,
    alternates: parseLinkSet(alternateTags, "html_hreflang", findings, url),
    openGraph: parseMetaValues(metaTags, "property", "og:", "open_graph", url, findings),
    twitter: parseMetaValues(metaTags, "name", "twitter:", "twitter", url, findings),
    jsonLd: parseJsonLd(html, url, findings)
  };
}

function parseSitemap(xml, findings) {
  if (!/<urlset\b/i.test(xml)) {
    findings.push({ code: "sitemap_root_missing", url: "sitemap.xml", message: "Sitemap must contain a urlset root" });
  }
  const blocks = [...String(xml).matchAll(/<url\b[^>]*>([\s\S]*?)<\/url\s*>/gi)];
  if (!blocks.length) findings.push({ code: "sitemap_empty", url: "sitemap.xml", message: "Sitemap contains no URL entries" });
  const entries = [];
  for (const blockMatch of blocks) {
    const block = blockMatch[1];
    const loc = block.match(/<loc>\s*([^<]+?)\s*<\/loc>/i)?.[1]?.trim().replace(/&amp;/gi, "&");
    if (!loc) {
      findings.push({ code: "sitemap_loc_missing", url: "sitemap.xml", message: "Each URL entry needs one loc value" });
      continue;
    }
    const tags = [...block.matchAll(/<xhtml:link\b[^>]*\/?>/gi)].map((match) => match[0]);
    const alternates = parseLinkSet(tags, "sitemap_hreflang", findings, loc);
    entries.push({ loc, alternates });
  }
  if (entries.some((entry) => entry.alternates.size > 0) &&
      !/xmlns:xhtml=["']http:\/\/www\.w3\.org\/1999\/xhtml["']/i.test(xml)) {
    findings.push({ code: "sitemap_xhtml_namespace_missing", url: "sitemap.xml", message: "Sitemap hreflang entries require the xhtml namespace" });
  }
  return entries;
}

function mapUrlToFile(url, root) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes("\\") || pathname.includes("\0")) return null;
  const segments = pathname.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return null;
  let relativePath = pathname.replace(/^\/+/, "");
  if (!relativePath) relativePath = "index.html";
  else if (pathname.endsWith("/")) relativePath += "index.html";
  const target = resolve(root, relativePath);
  const fromRoot = relative(root, target);
  if (fromRoot === ".." || fromRoot.startsWith(".." + sep) || isAbsolute(fromRoot)) return null;
  return target;
}

function mapsEqual(left, right) {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) if (right.get(key) !== value) return false;
  return true;
}

function schemaHasType(item, type) {
  const values = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
  return values.includes(type);
}

function validateHomepageGraph(homepage, origin, findings) {
  const add = (code, message) => findings.push({ code, url: origin + "/", message });
  const orgId = origin + "/#organization";
  const websiteId = origin + "/#website";
  if (!homepage.page.jsonLd.contexts.includes("https://schema.org")) {
    add("homepage_schema_context_missing", "Homepage JSON-LD must use the schema.org context");
  }
  const organization = homepage.page.jsonLd.items.find((item) =>
    schemaHasType(item, "Organization") && item["@id"] === orgId
  );
  const website = homepage.page.jsonLd.items.find((item) =>
    schemaHasType(item, "WebSite") && item["@id"] === websiteId
  );
  if (!organization) {
    add("organization_schema_missing", "Homepage must describe the VEYROST Organization entity");
  } else {
    if (organization.name !== "VEYROST") add("organization_name_mismatch", "Organization name must be VEYROST");
    if (organization.url !== origin + "/") add("organization_url_mismatch", "Organization URL must be the canonical site root");
    if (!organization.description) add("organization_description_missing", "Organization description must be factual and non-empty");
    if (organization.foundingLocation?.name !== "Tajikistan") add("organization_location_mismatch", "Organization founding location must match the published Tajikistan origin");
    if (organization.founder?.["@id"] !== origin + "/person.html#person") add("organization_founder_mismatch", "Organization founder must reference the published Person entity");
    const sameAs = Array.isArray(organization.sameAs) ? organization.sameAs : [organization.sameAs];
    if (!sameAs.includes("https://github.com/Khayom1/Veyrost")) add("organization_same_as_missing", "Organization must link its official public source repository");
  }
  if (!website) {
    add("website_schema_missing", "Homepage must describe the VEYROST WebSite entity");
  } else {
    if (website.name !== "VEYROST") add("website_name_mismatch", "WebSite name must be VEYROST");
    if (website.url !== origin + "/") add("website_url_mismatch", "WebSite URL must be the canonical site root");
    if (website.publisher?.["@id"] !== orgId) add("website_publisher_mismatch", "WebSite publisher must reference the Organization entity");
    const languages = Array.isArray(website.inLanguage) ? website.inLanguage : [website.inLanguage];
    for (const language of ["en", "ru", "tg"]) {
      if (!languages.includes(language)) add("website_language_missing", "WebSite inLanguage must include " + language);
    }
  }
}

export async function auditSeo({
  root = process.cwd(),
  baseUrl = DEFAULT_BASE_URL,
  requiredLocaleGroups = REQUIRED_LOCALE_GROUPS
} = {}) {
  const rootPath = resolve(root);
  const origin = new URL(baseUrl).origin;
  const findings = [];
  const add = (code, url, message) => findings.push({ code, url, message });
  const xml = await readFile(resolve(rootPath, "sitemap.xml"), "utf8");
  const rawEntries = parseSitemap(xml, findings);
  const entries = [];
  const seen = new Set();

  for (const raw of rawEntries) {
    let url;
    try {
      url = new URL(raw.loc);
    } catch {
      add("sitemap_url_invalid", raw.loc, "Sitemap loc must be an absolute URL");
      continue;
    }
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password || url.search || url.hash) {
      add("sitemap_url_off_origin", raw.loc, "Sitemap loc must be a canonical same-origin HTTPS URL without credentials, query or fragment");
      continue;
    }
    const loc = url.toString();
    if (seen.has(loc)) {
      add("sitemap_duplicate_location", loc, "Sitemap contains a duplicate canonical location");
      continue;
    }
    seen.add(loc);
    const filePath = mapUrlToFile(url, rootPath);
    if (!filePath) {
      add("sitemap_path_unsafe", loc, "Sitemap URL cannot be mapped safely to a repository file");
      continue;
    }
    let html;
    try {
      html = await readFile(filePath, "utf8");
    } catch {
      add("sitemap_page_missing", loc, "Sitemap location has no matching local HTML file");
      continue;
    }
    const page = parsePage(html, loc, findings);
    if (page.canonical.length !== 1) {
      add("canonical_count_invalid", loc, "Each sitemap page must contain exactly one self-referencing canonical link");
    } else if (page.canonical[0] !== loc) {
      add("canonical_mismatch", loc, "Canonical href must match the sitemap loc exactly");
    }
    if (!page.lang) add("html_lang_missing", loc, "Indexable HTML page must declare its content language");
    if (!page.title) add("page_title_missing", loc, "Indexable HTML page must have a non-empty title");
    if (page.descriptions.length !== 1 || !page.descriptions[0]) {
      add("meta_description_invalid", loc, "Indexable HTML page must have exactly one non-empty meta description");
    }
    const og = page.openGraph;
    const twitter = page.twitter;
    for (const key of ["title", "description", "url", "type", "site_name"]) {
      if (!og.get(key)) add("open_graph_" + key + "_missing", loc, "Open Graph " + key + " metadata is required");
    }
    if (og.get("url") !== loc) add("og_url_mismatch", loc, "Open Graph URL must match the canonical sitemap location");
    const expectedOgType = url.pathname.startsWith("/posts/") ? "article" :
      (/^\/person(?:-ru)?\.html$/.test(url.pathname) ? "profile" : "website");
    if (og.get("type") !== expectedOgType) add("og_type_mismatch", loc, "Open Graph type must be " + expectedOgType);
    if (og.get("site_name") !== "VEYROST") add("og_site_name_mismatch", loc, "Open Graph site_name must be VEYROST");
    if (!["summary", "summary_large_image"].includes(twitter.get("card"))) {
      add("twitter_card_invalid", loc, "Twitter card must be summary or summary_large_image");
    }
    if (!twitter.get("title") || twitter.get("title") !== og.get("title")) {
      add("twitter_title_mismatch", loc, "Twitter title must match Open Graph title");
    }
    if (!twitter.get("description") || twitter.get("description") !== og.get("description")) {
      add("twitter_description_mismatch", loc, "Twitter description must match Open Graph description");
    }
    if (og.get("image") && twitter.get("image") !== og.get("image")) {
      add("twitter_image_mismatch", loc, "Twitter image must match the Open Graph image when one is supplied");
    }
    if (og.get("image:alt") && twitter.get("image:alt") !== og.get("image:alt")) {
      add("twitter_image_alt_mismatch", loc, "Twitter image alt must match the Open Graph image alt");
    }
    if (!mapsEqual(page.alternates, raw.alternates)) {
      add("html_sitemap_hreflang_mismatch", loc, "HTML hreflang links and sitemap xhtml:link entries must describe the same alternate set");
    }
    entries.push({ loc, alternates: raw.alternates, page });
  }

  const byLoc = new Map(entries.map((entry) => [entry.loc, entry]));
  const homepage = byLoc.get(origin + "/");
  if (homepage) validateHomepageGraph(homepage, origin, findings);
  for (const entry of entries) {
    const alternates = entry.alternates;
    if (!alternates.size) continue;
    if (!alternates.has("x-default")) add("hreflang_x_default_missing", entry.loc, "Localized page set must include x-default");
    if (alternates.has("en") && alternates.get("x-default") !== alternates.get("en")) {
      add("hreflang_x_default_mismatch", entry.loc, "x-default must point to the English default page");
    }
    if (entry.page.lang && alternates.get(entry.page.lang) !== entry.loc) {
      add("hreflang_self_missing", entry.loc, "Localized page must include itself under its own language code");
    }
    for (const [language, href] of alternates) {
      let targetUrl;
      try {
        targetUrl = new URL(href);
      } catch {
        add("hreflang_url_invalid", entry.loc, "Alternate href must be an absolute URL: " + href);
        continue;
      }
      if (targetUrl.origin !== origin || targetUrl.protocol !== "https:" || targetUrl.search || targetUrl.hash) {
        add("hreflang_url_off_origin", entry.loc, "Alternate href must be a same-origin canonical HTTPS URL: " + href);
        continue;
      }
      const target = byLoc.get(targetUrl.toString());
      if (!target) {
        add("hreflang_target_missing", entry.loc, "Alternate URL is not present in the sitemap: " + href);
        continue;
      }
      if (!mapsEqual(target.alternates, alternates)) {
        add("hreflang_not_reciprocal", entry.loc, "Every localized page must publish the same complete alternate set");
      }
      if (language !== "x-default" && target.page.lang !== language) {
        add("hreflang_language_mismatch", entry.loc, "Alternate language does not match target HTML lang: " + language);
      }
    }
  }

  for (const group of requiredLocaleGroups) {
    const english = new URL(group.en, origin).toString();
    const russian = new URL(group.ru, origin).toString();
    const expected = new Map([
      ["en", english],
      ["ru", russian],
      ["x-default", english]
    ]);
    for (const [language, loc] of [["en", english], ["ru", russian]]) {
      const entry = byLoc.get(loc);
      if (!entry) {
        add("required_locale_page_missing", loc, "Required localized page is absent from the sitemap");
        continue;
      }
      if (entry.page.lang !== language) add("required_locale_lang_mismatch", loc, "HTML lang must match the localized page");
      if (!mapsEqual(entry.alternates, expected)) {
        add("required_locale_alternates_mismatch", loc, "Localized page must expose reciprocal en, ru and x-default links");
      }
    }
  }

  findings.sort((a, b) => a.url.localeCompare(b.url) || a.code.localeCompare(b.code));
  return {
    pageCount: entries.length,
    localizedPageCount: entries.filter((entry) => entry.alternates.size > 0).length,
    findings
  };
}

async function main() {
  const result = await auditSeo();
  if (result.findings.length) {
    for (const finding of result.findings) {
      console.error("FAIL " + finding.url + " · " + finding.code + " · " + finding.message);
    }
    console.error("FAIL " + result.findings.length + " SEO consistency issue(s) across " + result.pageCount + " sitemap pages");
    process.exitCode = 1;
    return;
  }
  console.log("PASS " + result.pageCount + " sitemap pages · " + result.localizedPageCount + " localized pages · canonical, hreflang, Open Graph/Twitter and Organization/WebSite schema consistent");
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}