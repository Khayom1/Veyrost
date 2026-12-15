import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ARTICLE_LANGUAGE_GROUPS } from "../assets/article-language.mjs";

const SITE_ORIGIN = "https://veyrost.com";
const ROOT_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const LAB_NOTES_FEED_CONFIG = Object.freeze({
  en: Object.freeze({ language: "en", file: "feed.xml", title: "VEYROST Lab Notes", subtitle: "Practical AI prompt methods and verification notes, with evidence limits stated clearly.", researchPath: "/research" }),
  ru: Object.freeze({ language: "ru", file: "feed-ru.xml", title: "Заметки лаборатории VEYROST", subtitle: "Практические заметки о промптах и проверке ИИ с ясным описанием ограничений доказательств.", researchPath: "/research-ru" }),
  tj: Object.freeze({ language: "tg", file: "feed-tg.xml", title: "Қайдҳои лабораторияи VEYROST", subtitle: "Қайдҳои амалӣ оид ба промптҳо ва санҷиши ЗС бо шарҳи равшани маҳдудиятҳои далелҳо.", researchPath: "/research-tg" })
});

export function escapeXml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function parseAttributes(tag) {
  const attributes = new Map();
  for (const match of String(tag).matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function decodeHtml(value, { stripMarkup = false } = {}) {
  // Remove real heading markup before decoding: escaped examples are text, not tags.
  const text = stripMarkup ? String(value || "").replace(/<[^>]*>/g, " ") : String(value || "");
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
  return text.replace(/&(amp|quot|apos|lt|gt|#\d+|#x[0-9a-f]+);/gi, (_, entity) => {
    const key = entity.toLowerCase();
    if (key.startsWith("#x")) return String.fromCodePoint(parseInt(key.slice(2), 16));
    if (key.startsWith("#")) return String.fromCodePoint(Number(key.slice(1)));
    return named[key];
  }).replace(/\s+/g, " ").trim();
}

function findMetaContent(html, name) {
  for (const match of String(html).matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = parseAttributes(match[0]);
    if ((attributes.get("name") || "").toLowerCase() === name.toLowerCase()) return decodeHtml(attributes.get("content") || "");
  }
  return "";
}

function findCanonical(html) {
  for (const match of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const attributes = parseAttributes(match[0]);
    if ((attributes.get("rel") || "").toLowerCase().split(/\s+/).includes("canonical")) return (attributes.get("href") || "").trim();
  }
  return "";
}

function findArticleJsonLd(html, route) {
  for (const match of String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    let document;
    try { document = JSON.parse(match[1]); }
    catch { throw new Error(route + ": invalid JSON-LD"); }
    const items = Array.isArray(document?.["@graph"]) ? document["@graph"] : [document];
    const article = items.find(item => {
      const types = Array.isArray(item?.["@type"]) ? item["@type"] : [item?.["@type"]];
      return types.some(type => ["Article", "BlogPosting", "NewsArticle"].includes(type));
    });
    if (article) return article;
  }
  throw new Error(route + ": Article/BlogPosting JSON-LD is missing");
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseLabNote(html, route, locale) {
  const expectedLanguage = locale === "tj" ? "tg" : locale;
  const htmlLanguage = String(html.match(/<html\b[^>]*\blang=["']([^"']+)["']/i)?.[1] || "").toLowerCase();
  const canonical = findCanonical(html);
  if (canonical !== SITE_ORIGIN + route.replace(/\.html$/, "")) throw new Error(route + ": canonical URL mismatch");
  if (htmlLanguage !== expectedLanguage) throw new Error(route + ": HTML language mismatch");
  const description = findMetaContent(html, "description");
  if (!description) throw new Error(route + ": meta description is missing");
  const article = findArticleJsonLd(html, route);
  const h1 = decodeHtml(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] || "", { stripMarkup: true });
  if (!h1 || article.headline !== h1) throw new Error(route + ": visible H1 and Article headline differ");
  if (article.description !== description) throw new Error(route + ": Article description and meta description differ");
  if (article.inLanguage !== expectedLanguage) throw new Error(route + ": Article language mismatch");
  if (!validDate(article.datePublished)) throw new Error(route + ": invalid datePublished");
  const updated = article.dateModified || article.datePublished;
  if (!validDate(updated) || updated < article.datePublished) throw new Error(route + ": invalid dateModified");
  const author = Array.isArray(article.author) ? article.author[0]?.name : article.author?.name;
  if (!author || !String(author).trim()) throw new Error(route + ": Article author is missing");
  return { locale, canonical, headline: article.headline, description, published: article.datePublished, updated, author: String(author).trim() };
}

function atomDate(date) { return date + "T00:00:00Z"; }

function renderFeed(locale, entries) {
  const config = LAB_NOTES_FEED_CONFIG[locale];
  if (!config) throw new Error("Unsupported feed locale: " + locale);
  const feedUrl = SITE_ORIGIN + "/" + config.file;
  const sorted = [...entries].sort((a, b) => b.published.localeCompare(a.published) || a.canonical.localeCompare(b.canonical));
  const updated = sorted.map(entry => entry.updated).sort().at(-1);
  if (!updated) throw new Error(locale + ": cannot create an empty Lab Notes feed");
  const entryXml = sorted.map(entry => [
    "  <entry>",
    "    <id>" + escapeXml(entry.canonical) + "</id>",
    "    <title type=\"text\">" + escapeXml(entry.headline) + "</title>",
    "    <link rel=\"alternate\" type=\"text/html\" href=\"" + escapeXml(entry.canonical) + "\"/>",
    "    <published>" + atomDate(entry.published) + "</published>",
    "    <updated>" + atomDate(entry.updated) + "</updated>",
    "    <author><name>" + escapeXml(entry.author) + "</name></author>",
    "    <summary type=\"text\">" + escapeXml(entry.description) + "</summary>",
    "  </entry>"
  ].join("\n")).join("\n");
  return [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<feed xmlns=\"http://www.w3.org/2005/Atom\" xml:lang=\"" + config.language + "\">",
    "  <id>" + escapeXml(feedUrl) + "</id>",
    "  <title type=\"text\">" + escapeXml(config.title) + "</title>",
    "  <subtitle type=\"text\">" + escapeXml(config.subtitle) + "</subtitle>",
    "  <updated>" + atomDate(updated) + "</updated>",
    "  <link rel=\"self\" type=\"application/atom+xml\" href=\"" + escapeXml(feedUrl) + "\"/>",
    "  <link rel=\"alternate\" type=\"text/html\" href=\"" + escapeXml(SITE_ORIGIN + config.researchPath) + "\"/>",
    "  <author><name>VEYROST AI Lab</name></author>",
    "  <generator uri=\"" + SITE_ORIGIN + "/\">VEYROST Lab</generator>",
    "  <rights>© 2026 VEYROST</rights>",
    entryXml,
    "</feed>",
    ""
  ].join("\n");
}

export async function buildLabNotesFeeds({ rootPath = ROOT_PATH } = {}) {
  const entriesByLocale = { en: [], ru: [], tj: [] };
  for (const group of ARTICLE_LANGUAGE_GROUPS) {
    for (const [locale, route] of Object.entries(group)) {
      if (!entriesByLocale[locale]) throw new Error("Unsupported article locale: " + locale);
      const html = await readFile(resolve(rootPath, route.replace(/^\//, "")), "utf8");
      entriesByLocale[locale].push(parseLabNote(html, route, locale));
    }
  }
  const files = {};
  for (const locale of ["en", "ru", "tj"]) {
    const entries = entriesByLocale[locale];
    if (entries.length !== ARTICLE_LANGUAGE_GROUPS.length) throw new Error(locale + ": expected " + ARTICLE_LANGUAGE_GROUPS.length + " Lab Notes, found " + entries.length);
    files[LAB_NOTES_FEED_CONFIG[locale].file] = renderFeed(locale, entries);
  }
  return files;
}

export async function writeLabNotesFeeds({ rootPath = ROOT_PATH } = {}) {
  const files = await buildLabNotesFeeds({ rootPath });
  for (const [path, content] of Object.entries(files)) await writeFile(resolve(rootPath, path), content, "utf8");
  return Object.keys(files);
}

export async function checkLabNotesFeeds({ rootPath = ROOT_PATH } = {}) {
  const expected = await buildLabNotesFeeds({ rootPath });
  const mismatches = [];
  for (const [path, content] of Object.entries(expected)) {
    let actual = "";
    try { actual = await readFile(resolve(rootPath, path), "utf8"); }
    catch { mismatches.push(path + ": missing"); continue; }
    if (actual !== content) mismatches.push(path + ": stale");
  }
  return { ok: mismatches.length === 0, mismatches, files: Object.keys(expected) };
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  if (process.argv.includes("--check")) {
    const result = await checkLabNotesFeeds();
    if (!result.ok) {
      console.error("Lab Notes feed check failed: " + result.mismatches.join(", "));
      process.exitCode = 1;
    } else console.log("PASS " + result.files.length + " locale-specific Atom feeds match all published Lab Notes");
  } else {
    const files = await writeLabNotesFeeds();
    console.log("Wrote " + files.join(", "));
  }
}
