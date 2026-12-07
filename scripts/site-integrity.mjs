import { readdir, readFile, stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { storagePaths } from "../hosting/portal-routes.mjs";
import { portalAssets } from "../hosting/portal-assets.mjs";

const IGNORED_DIRECTORIES = new Set([".git", ".github", "node_modules", "vendor"]);
const BASE_URL = "https://veyrost.com";

function decodeAttribute(value) {
  return value.replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
}

function parseAttributes(tag) {
  const attributes = new Map();
  const pattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of tag.matchAll(pattern)) {
    attributes.set(match[1].toLowerCase(), decodeAttribute(match[2] ?? match[3] ?? match[4] ?? ""));
  }
  return attributes;
}

function splitSrcset(value) {
  return value.split(",").map((candidate) => candidate.trim().split(/\s+/, 1)[0]).filter(Boolean);
}

export function extractCssReferences(css) {
  const source = String(css).replace(/\/\*[\s\S]*?\*\//g, "");
  const references = [];
  const seen = new Set();
  const add = (value) => {
    const normalized = decodeAttribute(String(value || "").trim());
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    references.push(normalized);
  };

  for (const match of source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)) {
    add(match[1] ?? match[2] ?? match[3]);
  }
  for (const match of source.matchAll(/@import\s+(?:"([^"]+)"|'([^']+)')/gi)) {
    add(match[1] ?? match[2]);
  }
  return references;
}

// Check static imports, re-exports and literal dynamic imports. Bare package
// names and external URLs are resolved outside the static release.
function extractModuleReferences(source) {
  const declarations = /(?:^|[;\n])\s*(?:import\s*(?:[^"'();]*?\bfrom\s*)?|export\s+(?:\*|\{[^}]*\})[^;"']*?\bfrom\s*)(["'])([^"'\s]+)\1/g;
  const dynamicImports = /\bimport\s*\(\s*(["'])([^"'\s]+)\1/g;
  return [...source.matchAll(declarations), ...source.matchAll(dynamicImports)]
    .map(match => match[2])
    .filter(value => /^(?:\.\.?\/|\/|https?:\/\/)/i.test(value));
}

export function extractHtmlReferences(html, sourcePath = "index.html") {
  const rawHtml = String(html);
  const inlineStyles = [...rawHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map(match => match[1]);
  const source = rawHtml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, "$1")
    .replace(/(<style\b[^>]*>)[\s\S]*?<\/style\s*>/gi, "$1");
  const references = [];
  const add = (value, attribute, tagName) => {
    const normalized = String(value || "").trim();
    if (!normalized) return;
    references.push({ value: normalized, attribute, tagName, source: sourcePath });
  };

  for (const match of source.matchAll(/<([a-z][a-z0-9:-]*)\b[^>]*>/gi)) {
    const tagName = match[1].toLowerCase();
    const attributes = parseAttributes(match[0]);
    const names = tagName === "a" || tagName === "area" || tagName === "link"
      ? ["href"]
      : tagName === "form"
        ? ["action"]
        : tagName === "object"
          ? ["data"]
          : tagName === "video"
            ? ["src", "poster"]
            : ["src", "href", "xlink:href"];

    for (const name of names) {
      if (attributes.has(name)) add(attributes.get(name), name, tagName);
    }
    if (attributes.has("srcset")) {
      for (const candidate of splitSrcset(attributes.get("srcset"))) add(candidate, "srcset", tagName);
    }
    if (attributes.has("style")) {
      for (const value of extractCssReferences(attributes.get("style"))) add(value, "style", tagName);
    }
  }

  for (const match of rawHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (parseAttributes(match[1]).get("type") !== "module") continue;
    for (const value of extractModuleReferences(match[2])) add(value, "module-import", "script");
  }
  for (const style of inlineStyles) {
    for (const value of extractCssReferences(style)) add(value, "inline-css", "style");
  }
  return references;
}

function collectIds(html) {
  const source = String(html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, "$1")
    .replace(/(<style\b[^>]*>)[\s\S]*?<\/style\s*>/gi, "$1");
  const ids = new Set();
  const duplicates = new Set();
  for (const match of source.matchAll(/\bid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const id = decodeAttribute(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (!id) continue;
    if (ids.has(id)) duplicates.add(id);
    ids.add(id);
  }
  return { ids, duplicates };
}

async function walk(root, directory = root) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) continue;
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(root, fullPath));
    else if (entry.isFile() && [".html", ".css", ".js", ".mjs"].includes(extname(entry.name).toLowerCase())) {
      files.push(relative(root, fullPath).split(sep).join("/"));
    }
  }
  return files;
}

function resolveReference(sourcePath, value, baseUrl, root) {
  const raw = String(value || "").trim();
  if (!raw || /^(?:mailto|tel|javascript|data|blob|sms):/i.test(raw)) return null;
  let sourceUrl;
  let targetUrl;
  try {
    sourceUrl = new URL(sourcePath, baseUrl.endsWith("/") ? baseUrl : baseUrl + "/");
    targetUrl = new URL(raw, sourceUrl);
  } catch {
    return { error: "invalid_url", raw };
  }
  if (!["http:", "https:"].includes(targetUrl.protocol) || targetUrl.origin !== new URL(baseUrl).origin) return null;
  if (targetUrl.username || targetUrl.password) return { error: "url_credentials", raw };

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(targetUrl.pathname);
  } catch {
    return { error: "invalid_path_encoding", raw };
  }
  let relativePath = (storagePaths.get(decodedPath) ?? decodedPath).replace(/^\/+/, "");
  if (!relativePath) relativePath = "index.html";
  else if (relativePath.endsWith("/")) relativePath += "index.html";
  const rootPath = resolve(root);
  const targetPath = resolve(rootPath, relativePath);
  const rel = relative(rootPath, targetPath);
  if (rel.startsWith("..") || isAbsolute(rel)) return { error: "path_outside_repository", raw };
  return {
    raw,
    targetPath,
    targetRelativePath: rel.split(sep).join("/"),
    fragment: targetUrl.hash ? (() => {
      try { return decodeURIComponent(targetUrl.hash.slice(1)); }
      catch { return null; }
    })() : ""
  };
}

export async function auditSite({ root = process.cwd(), baseUrl = BASE_URL, publishedOnly = false } = {}) {
  const absoluteRoot = resolve(root);
  const files = await walk(absoluteRoot);
  const published = new Set(portalAssets);
  const auditedFiles = publishedOnly ? files.filter(file => published.has(file)) : files;
  const htmlPaths = auditedFiles.filter((file) => extname(file).toLowerCase() === ".html");
  const cssPaths = auditedFiles.filter((file) => extname(file).toLowerCase() === ".css");
  const htmlDocuments = new Map();
  const cssDocuments = new Map();

  for (const file of htmlPaths) {
    const content = await readFile(resolve(absoluteRoot, file), "utf8");
    htmlDocuments.set(file, { content, ...collectIds(content) });
  }
  for (const file of cssPaths) cssDocuments.set(file, await readFile(resolve(absoluteRoot, file), "utf8"));

  const findings = [];
  const addFinding = (code, source, value, target, message) => findings.push({ code, source, value, target, message });
  for (const [source, document] of htmlDocuments) {
    for (const id of document.duplicates) {
      addFinding("duplicate_id", source, id, source, "HTML id must be unique within a document");
    }
  }

  const checked = new Set();
  const checkReference = async (source, value, attribute) => {
    const key = source + "\u0000" + value;
    if (checked.has(key)) return;
    checked.add(key);
    const resolved = resolveReference(source, value, baseUrl, absoluteRoot);
    if (!resolved) return;
    if (resolved.error) {
      addFinding(resolved.error, source, value, "", "Local reference cannot be resolved safely");
      return;
    }

    if (attribute === "module-import" && publishedOnly && !published.has(resolved.targetRelativePath)) {
      addFinding("unpublished_module", source, value, resolved.targetRelativePath, "Module is missing from the release allowlist");
      return;
    }
    let info;
    try {
      info = await stat(resolved.targetPath);
      if (info.isDirectory()) {
        const indexPath = resolve(resolved.targetPath, "index.html");
        info = await stat(indexPath);
        resolved.targetPath = indexPath;
        resolved.targetRelativePath = relative(absoluteRoot, indexPath).split(sep).join("/");
      }
    } catch {
      addFinding("missing_file", source, value, resolved.targetRelativePath, "Referenced local file does not exist");
      return;
    }
    if (!info.isFile()) {
      addFinding("not_a_file", source, value, resolved.targetRelativePath, "Referenced path is not a file");
      return;
    }

    if (resolved.fragment === null) {
      addFinding("invalid_fragment_encoding", source, value, resolved.targetRelativePath, "Fragment encoding is invalid");
      return;
    }
    if (resolved.fragment && htmlDocuments.has(resolved.targetRelativePath)) {
      if (!htmlDocuments.get(resolved.targetRelativePath).ids.has(resolved.fragment)) {
        addFinding("missing_fragment", source, value, resolved.targetRelativePath, "Referenced HTML fragment does not exist");
      }
    }
  };

  for (const [source, document] of htmlDocuments) {
    for (const reference of extractHtmlReferences(document.content, source)) {
      await checkReference(source, reference.value, reference.attribute);
    }
  }
  for (const [source, content] of cssDocuments) {
    for (const value of extractCssReferences(content)) await checkReference(source, value, "css-url");
  }

  for (const file of auditedFiles.filter(file => /\.m?js$/i.test(file))) {
    const source = await readFile(resolve(absoluteRoot, file), "utf8");
    for (const value of extractModuleReferences(source)) await checkReference(file, value, "module-import");
  }

  findings.sort((a, b) => a.source.localeCompare(b.source) || a.code.localeCompare(b.code) || a.value.localeCompare(b.value));
  return {
    htmlFiles: htmlPaths.length,
    cssFiles: cssPaths.length,
    referencesChecked: checked.size,
    findings
  };
}

async function main() {
  const result = await auditSite({ publishedOnly: true });
  if (result.findings.length) {
    for (const finding of result.findings) {
      console.error(`FAIL ${finding.source} · ${finding.code} · ${finding.value}${finding.target ? " → " + finding.target : ""}`);
    }
    console.error(`FAIL ${result.findings.length} site-integrity issue(s) across ${result.htmlFiles} HTML and ${result.cssFiles} CSS files`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASS ${result.referencesChecked} local references across ${result.htmlFiles} HTML and ${result.cssFiles} CSS files; no missing files, fragments or duplicate IDs`);
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
