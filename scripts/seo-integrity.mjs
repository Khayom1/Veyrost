import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { routes, storagePaths } from "../hosting/portal-routes.mjs";

const DEFAULT_BASE_URL = "https://veyrost.com";
const REQUIRED_LOCALE_GROUPS = [
  { en: "/status.html", ru: "/status-ru.html", tg: "/status-tg.html" },
  { en: "/help.html", ru: "/help-ru.html", tg: "/help-tg.html" },
  { en: "/services.html", ru: "/services-ru.html", tg: "/services-tg.html" },
  { en: "/request-help.html", ru: "/request-help-ru.html", tg: "/request-help-tg.html" },
  { en: "/person.html", ru: "/person-ru.html", tg: "/person-tg.html" },
  { en: "/research.html", ru: "/research-ru.html", tg: "/research-tg.html" },
  { en: "/posts/counterfactual-adversarial-self-critique-prompt-en.html", ru: "/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html", tg: "/posts/counterfactual-adversarial-self-critique-prompt-tg.html" },
  { en: "/posts/three-phase-verification-prompt-en.html", ru: "/posts/trehfaznaya-verifikaciya-prompt-ru.html", tg: "/posts/three-phase-verification-prompt-tg.html" },
  { en: "/posts/chain-of-contradiction-prompt-technique-en.html", ru: "/posts/cepochka-protivorechiy-prompt-tehnika-ru.html", tg: "/posts/chain-of-contradiction-prompt-technique-tg.html" },
  { en: "/posts/devils-advocate-prompt-ai-self-critique-en.html", ru: "/posts/prompt-advokat-dyavola-samokritika-ii-ru.html", tg: "/posts/devils-advocate-prompt-ai-self-critique-tg.html" }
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
    if (!document || typeof document !== "object") {
      findings.push({ code: "jsonld_invalid", url, message: "JSON-LD root must be an object or graph" });
      continue;
    }
    contexts.push(document["@context"]);
    if (Array.isArray(document["@graph"])) items.push(...document["@graph"]);
    else items.push(document);
  }
  return { items, contexts };
}

function decodeHtmlText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePage(html, url, findings) {
  const source = String(html);
  const head = source.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)?.[1] || "";
  const body = source.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] || "";
  const htmlTag = source.match(/<html\b[^>]*>/i)?.[0] || "";
  const lang = (parseAttributes(htmlTag).get("lang") || "").trim().toLowerCase();
  const title = decodeHtmlText(head.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || "");
  const metaTags = [...head.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
  const descriptions = metaTags
    .filter((tag) => (parseAttributes(tag).get("name") || "").toLowerCase() === "description")
    .map((tag) => decodeHtmlText(parseAttributes(tag).get("content") || ""));
  const linkTags = [...head.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  const canonical = [];
  const alternateTags = [];
  for (const tag of linkTags) {
    const attrs = parseAttributes(tag);
    const rel = (attrs.get("rel") || "").toLowerCase().split(/\s+/);
    if (rel.includes("canonical")) canonical.push((attrs.get("href") || "").trim());
    if (rel.includes("alternate") && attrs.has("hreflang")) alternateTags.push(tag);
  }
  const h1 = decodeHtmlText(body.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] || "");
  const articleMeta = body.match(/<(?:div|p|span)\b[^>]*class=["'][^"']*\bmeta\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|p|span)\s*>/i)?.[1] || "";
  const publishedDate = articleMeta.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] || "";
  const bannerTag = [...body.matchAll(/<img\b[^>]*>/gi)].map((match) => match[0]).find((tag) =>
    (parseAttributes(tag).get("class") || "").split(/\s+/).includes("banner")
  );
  const bannerAttributes = bannerTag ? parseAttributes(bannerTag) : new Map();
  const banner = bannerTag ? {
    src: (bannerAttributes.get("src") || "").trim(),
    alt: decodeHtmlText(bannerAttributes.get("alt") || "")
  } : null;
  return {
    lang,
    title,
    descriptions,
    canonical,
    alternates: parseLinkSet(alternateTags, "html_hreflang", findings, url),
    openGraph: parseMetaValues(metaTags, "property", "og:", "open_graph", url, findings),
    twitter: parseMetaValues(metaTags, "name", "twitter:", "twitter", url, findings),
    jsonLd: parseJsonLd(source, url, findings),
    h1,
    publishedDate,
    banner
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

function mapUrlToFile(url, root, cleanRoutes = false) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes("\\") || pathname.includes("\0")) return null;
  const segments = pathname.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return null;
  if (cleanRoutes) pathname = storagePaths.get(pathname) ?? pathname;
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
  if (!item || typeof item !== "object") return false;
  const values = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
  return values.includes(type);
}

function validateHomepageGraph(homepage, origin, findings, personId) {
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
    if (organization.founder?.["@id"] !== personId) add("organization_founder_mismatch", "Organization founder must reference the published Person entity");
    const sameAs = Array.isArray(organization.sameAs) ? organization.sameAs : [organization.sameAs];
    if (!sameAs.includes("https://www.instagram.com/veyrost/") || !sameAs.includes("https://www.youtube.com/@veyrost")) add("organization_same_as_missing", "Organization must link its official public social profiles");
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

function validateProjectDirectoryStructuredData(page, loc, origin, findings) {
  const add = (code, message) => findings.push({ code, url: loc, message });
  const collections = page.jsonLd.items.filter((item) => schemaHasType(item, "CollectionPage"));
  if (collections.length !== 1) {
    add("project_collection_schema_count_invalid", "Project directory must contain exactly one CollectionPage JSON-LD entity");
    return 0;
  }
  const collection = collections[0];
  if (!page.jsonLd.contexts.includes("https://schema.org")) add("project_collection_schema_context_missing", "CollectionPage JSON-LD must use the schema.org context");
  if (collection["@id"] !== loc + "#collection") add("project_collection_id_mismatch", "CollectionPage @id must use the canonical URL plus #collection");
  if (collection.url !== loc) add("project_collection_url_mismatch", "CollectionPage url must match the canonical page");
  if (collection.name !== page.title) add("project_collection_name_mismatch", "CollectionPage name must match the page title");
  if (!page.descriptions[0] || collection.description !== page.descriptions[0]) add("project_collection_description_mismatch", "CollectionPage description must match the page meta description");
  if (collection.inLanguage !== page.lang) add("project_collection_language_mismatch", "CollectionPage inLanguage must match the HTML lang attribute");
  const websiteId = typeof collection.isPartOf === "string" ? collection.isPartOf : collection.isPartOf?.["@id"];
  if (websiteId !== origin + "/#website") add("project_collection_website_mismatch", "CollectionPage isPartOf must reference the VEYROST WebSite entity");
  const list = collection.mainEntity;
  if (!schemaHasType(list, "ItemList")) {
    add("project_item_list_missing", "CollectionPage mainEntity must be an ItemList");
    return 0;
  }
  const items = Array.isArray(list.itemListElement) ? list.itemListElement : [];
  if (list.numberOfItems !== 22) add("project_item_list_count_mismatch", "Project ItemList numberOfItems must equal the 22 published public repositories");
  if (items.length !== 22) add("project_item_list_entries_mismatch", "Project ItemList must contain exactly 22 public repository entries");
  const seenUrls = new Set();
  for (let index = 0; index < items.length; index += 1) {
    const entry = items[index];
    if (!entry || entry["@type"] !== "ListItem") {
      add("project_item_list_entry_invalid", "Each project ItemList entry must be a ListItem");
      continue;
    }
    if (entry.position !== index + 1) add("project_item_list_position_invalid", "Project ItemList positions must be consecutive and start at 1");
    const item = entry.item;
    if (!schemaHasType(item, "Thing") || !item.name || !item.description) {
      add("project_item_list_item_invalid", "Each public project item must have a Thing type, name and description");
      continue;
    }
    let target;
    try { target = new URL(item.url); }
    catch { add("project_item_list_url_invalid", "Each project item must use an absolute GitHub repository URL"); continue; }
    const segments = target.pathname.split("/").filter(Boolean);
    if (target.protocol !== "https:" || target.origin !== "https://github.com" || target.username || target.password ||
        target.search || target.hash || segments.length !== 2 || segments[0].toLowerCase() !== "khayom1" ||
        !/^[A-Za-z0-9._-]+$/.test(segments[1])) {
      add("project_item_list_url_invalid", "Project item URLs must point to a canonical Khayom1 GitHub repository");
      continue;
    }
    if (seenUrls.has(target.toString())) add("project_item_list_url_duplicate", "Project ItemList must not duplicate repository URLs");
    seenUrls.add(target.toString());
  }
  return items.length;
}

function validateProfileStructuredData(page, loc, origin, findings, personId) {
  const add = (code, message) => findings.push({ code, url: loc, message });
  const profiles = page.jsonLd.items.filter((item) => schemaHasType(item, "ProfilePage"));
  if (profiles.length !== 1) {
    add("profile_schema_count_invalid", "Each founder locale page must contain exactly one ProfilePage JSON-LD entity");
    return;
  }
  if (!page.jsonLd.contexts.includes("https://schema.org")) add("profile_schema_context_missing", "ProfilePage JSON-LD must use the schema.org context");
  const profile = profiles[0];
  if (profile["@id"] !== loc + "#profile") add("profile_id_mismatch", "ProfilePage @id must use the canonical URL plus #profile");
  if (profile.url !== loc) add("profile_url_mismatch", "ProfilePage url must match its canonical page");
  if (profile.name !== page.title) add("profile_name_mismatch", "ProfilePage name must match the page title");
  if (!profile.description || profile.description !== page.openGraph.get("description")) add("profile_description_mismatch", "ProfilePage description must match the localized Open Graph description");
  if (profile.inLanguage !== page.lang) add("profile_language_mismatch", "ProfilePage inLanguage must match the HTML lang attribute");
  const person = profile.mainEntity;
  if (!schemaHasType(person, "Person")) {
    add("profile_person_missing", "ProfilePage mainEntity must be a Person");
    return;
  }
  if (person["@id"] !== personId) add("profile_person_id_mismatch", "All localized profiles must reference the same canonical Person entity");
  if (!page.h1 || person.name !== page.h1) add("profile_person_name_mismatch", "Person name must match the visible profile heading");
  if (!person.jobTitle || !person.description) add("profile_person_description_missing", "Person jobTitle and description must be non-empty");
  const image = page.openGraph.get("image") || "";
  if (!image || (person.image != null && person.image !== image)) add("profile_person_image_mismatch", "When supplied, Person image must match the Open Graph profile image; a branded preview need not be a portrait.");
  const sameAs = Array.isArray(person.sameAs) ? person.sameAs : [person.sameAs];
  if (!sameAs.includes("https://github.com/Khayom1")) add("profile_person_same_as_missing", "Person sameAs must include the official GitHub profile");
  const organizationId = typeof person.worksFor === "string" ? person.worksFor : person.worksFor?.["@id"];
  if (organizationId !== origin + "/#organization") add("profile_person_organization_mismatch", "Person worksFor must reference the VEYROST Organization entity");
}

async function validateArticleStructuredData(page, loc, root, origin, findings) {
  const add = (code, message) => findings.push({ code, url: loc, message });
  const articleTypes = ["Article", "NewsArticle", "BlogPosting"];
  const articles = page.jsonLd.items.filter((item) =>
    articleTypes.some((type) => schemaHasType(item, type))
  );
  if (articles.length !== 1) {
    add("article_schema_count_invalid", "Each published Lab Note must contain exactly one Article, NewsArticle or BlogPosting JSON-LD entity");
    return;
  }
  const article = articles[0];
  if (!page.jsonLd.contexts.includes("https://schema.org")) add("article_schema_context_missing", "Article JSON-LD must use the schema.org context");
  if (article["@id"] !== loc + "#article") add("article_id_mismatch", "Article @id must use the canonical URL plus #article");
  if (!page.h1 || article.headline !== page.h1) add("article_headline_mismatch", "Article headline must match the visible H1");
  if (!page.descriptions[0] || article.description !== page.descriptions[0]) add("article_description_mismatch", "Article description must match the page meta description");
  const mainEntityUrl = typeof article.mainEntityOfPage === "string" ? article.mainEntityOfPage : article.mainEntityOfPage?.["@id"];
  if (mainEntityUrl !== loc) add("article_main_entity_mismatch", "Article mainEntityOfPage must reference its canonical page");
  if (!page.publishedDate || article.datePublished !== page.publishedDate) add("article_date_published_mismatch", "Article datePublished must match the visible publication date");
  if (!page.lang || article.inLanguage !== page.lang) add("article_language_mismatch", "Article inLanguage must match the HTML lang attribute");
  const authors = Array.isArray(article.author) ? article.author : [article.author];
  if (!authors.some((author) => author && typeof author === "object" && schemaHasType(author, "Organization") && author.name === "VEYROST AI Lab")) {
    add("article_author_mismatch", "Article author must identify the visible VEYROST AI Lab publisher");
  }
  const publisherId = typeof article.publisher === "string" ? article.publisher : article.publisher?.["@id"];
  if (publisherId !== origin + "/#organization") add("article_publisher_mismatch", "Article publisher must reference the VEYROST Organization entity");
  const websiteId = typeof article.isPartOf === "string" ? article.isPartOf : article.isPartOf?.["@id"];
  if (websiteId !== origin + "/#website") add("article_website_mismatch", "Article isPartOf must reference the VEYROST WebSite entity");
  if (!page.banner?.src || !page.banner.alt) {
    add("article_banner_missing", "Each published Lab Note must have a descriptive local banner image");
    return;
  }
  let expectedBanner;
  try { expectedBanner = new URL(page.banner.src, loc).toString(); }
  catch { add("article_banner_url_invalid", "Article banner src must resolve to a valid URL"); return; }
  const schemaImage = Array.isArray(article.image) ? article.image[0] :
    (typeof article.image === "object" && article.image !== null ? article.image.url || article.image.contentUrl || "" : article.image);
  if (schemaImage !== expectedBanner) add("article_image_mismatch", "Article image must match the visible banner image");
  const ogImage = page.openGraph.get("image") || "";
  if (ogImage !== expectedBanner) add("og_image_mismatch", "Open Graph image must match the visible article banner");
  if (page.twitter.get("image") !== ogImage) add("twitter_image_mismatch", "Twitter image must match the Open Graph image");
  if (page.openGraph.get("image:alt") !== page.banner.alt) add("og_image_alt_mismatch", "Open Graph image alt must match the visible banner alt text");
  if (page.twitter.get("image:alt") !== page.banner.alt) add("twitter_image_alt_mismatch", "Twitter image alt must match the visible banner alt text");
  if (page.openGraph.get("image:type") !== "image/jpeg") add("og_image_type_mismatch", "Open Graph image type must match the local JPEG banner");
  let imageUrl;
  try { imageUrl = new URL(expectedBanner); }
  catch { add("article_image_url_invalid", "Article image must be an absolute URL"); return; }
  if (imageUrl.protocol !== "https:" || imageUrl.origin !== origin || imageUrl.search || imageUrl.hash) {
    add("article_image_off_origin", "Article image must be a same-origin canonical HTTPS asset URL");
    return;
  }
  const imagePath = mapUrlToFile(imageUrl, root);
  if (!imagePath) { add("article_image_path_unsafe", "Article image URL cannot be mapped safely to a repository asset"); return; }
  try {
    const bytes = await readFile(imagePath);
    if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      add("article_image_invalid", "Article banner asset must contain a JPEG file signature");
    }
  } catch {
    add("article_image_missing", "Article banner asset does not exist in the repository");
  }
}

export async function auditSeo({
  root = process.cwd(),
  baseUrl = DEFAULT_BASE_URL,
  cleanRoutes = false,
  requiredLocaleGroups = REQUIRED_LOCALE_GROUPS
} = {}) {
  const rootPath = resolve(root);
  const origin = new URL(baseUrl).origin;
  const canonicalPath = path => cleanRoutes ? routes.get(path) ?? path : path;
  const personId = origin + canonicalPath("/person.html") + "#person";
  const findings = [];
  const add = (code, url, message) => findings.push({ code, url, message });
  const xml = await readFile(resolve(rootPath, "sitemap.xml"), "utf8");
  const rawEntries = parseSitemap(xml, findings);
  const entries = [];
  const seen = new Set();
  let articlePageCount = 0;
  let articleStructuredDataCount = 0;
  let profilePageCount = 0;
  let projectDirectoryItemCount = 0;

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
    const filePath = mapUrlToFile(url, rootPath, cleanRoutes);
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
    if (url.pathname.startsWith("/posts/")) {
      articlePageCount += 1;
      if (page.jsonLd.items.some((item) => schemaHasType(item, "BlogPosting"))) articleStructuredDataCount += 1;
      await validateArticleStructuredData(page, loc, rootPath, origin, findings);
    }
    if (url.pathname === canonicalPath("/projects.html")) {
      projectDirectoryItemCount = validateProjectDirectoryStructuredData(page, loc, origin, findings);
    }
    if (/^\/person(?:-ru|-tg)?(?:\.html)?$/.test(url.pathname)) {
      profilePageCount += page.jsonLd.items.filter((item) => schemaHasType(item, "ProfilePage")).length;
      validateProfileStructuredData(page, loc, origin, findings, personId);
    }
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
      (/^\/person(?:-ru|-tg)?(?:\.html)?$/.test(url.pathname) ? "profile" : "website");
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
  if (homepage) validateHomepageGraph(homepage, origin, findings, personId);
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
    const localized = Object.entries(group).filter(([language, path]) =>
      language !== "x-default" && typeof path === "string" && path.length > 0
    );
    const englishPath = group.en;
    if (!englishPath || !localized.some(([language]) => language === "en")) {
      add("required_locale_english_missing", "sitemap.xml", "Each required locale group must define an English default page");
      continue;
    }
    const english = new URL(canonicalPath(englishPath), origin).toString();
    const expected = new Map(localized.map(([language, path]) => [language, new URL(canonicalPath(path), origin).toString()]));
    expected.set("x-default", english);
    for (const [language, loc] of expected) {
      if (language === "x-default") continue;
      const entry = byLoc.get(loc);
      if (!entry) {
        add("required_locale_page_missing", loc, "Required localized page is absent from the sitemap");
        continue;
      }
      if (entry.page.lang !== language) add("required_locale_lang_mismatch", loc, "HTML lang must match the localized page");
      if (!mapsEqual(entry.alternates, expected)) {
        add("required_locale_alternates_mismatch", loc, "Localized page must expose reciprocal " + [...expected.keys()].join(", ") + " links");
      }
    }
  }

  findings.sort((a, b) => a.url.localeCompare(b.url) || a.code.localeCompare(b.code));
  return {
    pageCount: entries.length,
    localizedPageCount: entries.filter((entry) => entry.alternates.size > 0).length,
    articlePageCount,
    articleStructuredDataCount,
    profilePageCount,
    projectDirectoryItemCount,
    findings
  };
}

async function main() {
  const result = await auditSeo({ cleanRoutes: true });
  if (result.findings.length) {
    for (const finding of result.findings) {
      console.error("FAIL " + finding.url + " · " + finding.code + " · " + finding.message);
    }
    console.error("FAIL " + result.findings.length + " SEO consistency issue(s) across " + result.pageCount + " sitemap pages");
    process.exitCode = 1;
    return;
  }
  console.log("PASS " + result.pageCount + " sitemap pages · " + result.localizedPageCount + " localized pages · " + result.profilePageCount + " ProfilePage entries · " + result.articleStructuredDataCount + "/" + result.articlePageCount + " BlogPosting entries · " + result.projectDirectoryItemCount + " public project list items · canonical, hreflang, share images and structured data consistent");
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}