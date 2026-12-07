import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditSite, extractCssReferences, extractHtmlReferences } from "../scripts/site-integrity.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "veyrost-site-integrity-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "assets"), { recursive: true });
  await mkdir(join(root, "nested"), { recursive: true });
  await writeFile(join(root, "index.html"), '<!doctype html><html><body><main id="home"><a href="nested/">Nested</a><a href="#home">Top</a><img src="assets/logo.svg" alt="Logo"></main></body></html>');
  await writeFile(join(root, "nested", "index.html"), '<!doctype html><html><body><h1 id="details">Details</h1><a href="../index.html#home">Home</a></body></html>');
  await writeFile(join(root, "assets", "logo.svg"), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  await writeFile(join(root, "assets", "site.css"), 'body{background:url("./logo.svg")}');
  return root;
}

test("HTML reference extraction ignores script text and retains real local resource attributes", () => {
  const references = extractHtmlReferences('<script>const href = "missing.html";</script><a href="ok.html">ok</a><img srcset="small.webp 1x, large.webp 2x" src="logo.svg" alt="Logo">');
  assert.deepEqual(references.map(item => item.value), ["ok.html", "logo.svg", "small.webp", "large.webp"]);
});

test("CSS reference extraction handles url() and quoted @import without duplicates", () => {
  assert.deepEqual(extractCssReferences('/* url(fake.png) */ @import "theme.css"; .a{background:url("image.webp")} .b{mask:url(image.webp)}'), ["image.webp", "theme.css"]);
});

test("site audit accepts valid relative, root and fragment links", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<!doctype html><html><body><main id="home"><a href="nested/">Nested</a><a href="#home">Top</a><img src="/assets/logo.svg" alt="Logo"></main></body></html>');
  const result = await auditSite({ root });
  assert.deepEqual(result.findings, []);
  assert.equal(result.htmlFiles, 2);
  assert.equal(result.cssFiles, 1);
  assert.ok(result.referencesChecked >= 5);
});

test("site audit reports missing files and missing fragments with source paths", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<html><body><main id="home"><a href="missing.html">Missing</a><a href="nested/#absent">Bad fragment</a></main></body></html>');
  const result = await auditSite({ root });
  assert.deepEqual(result.findings.map(item => item.code).sort(), ["missing_file", "missing_fragment"]);
  assert.ok(result.findings.every(item => item.source === "index.html"));
});

test("site audit reports duplicate IDs but does not parse IDs inside scripts", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<html><body><div id="same"></div><section id="same"></section><script>const html = \'<div id="same">\';</script></body></html>');
  const result = await auditSite({ root });
  assert.equal(result.findings.filter(item => item.code === "duplicate_id").length, 1);
});

test("site audit resolves the site root and absolute root URLs to index.html", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<html><body><main id="home"><a href="/">Root</a><a href="https://veyrost.is-a.dev/">Absolute root</a></main></body></html>');
  const result = await auditSite({ root, baseUrl: "https://veyrost.is-a.dev" });
  assert.deepEqual(result.findings, []);
});

test("site audit follows same-origin absolute URLs and ignores external resources", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<html><body><main id="home"><a href="https://veyrost.is-a.dev/nested/#details">Local</a><a href="https://example.com/missing">External</a></main></body></html>');
  const result = await auditSite({ root, baseUrl: "https://veyrost.is-a.dev" });
  assert.deepEqual(result.findings, []);
});

test("site audit detects missing CSS url() resources", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "assets", "site.css"), 'body{background:url("./missing.webp")}');
  const result = await auditSite({ root });
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].code, "missing_file");
  assert.equal(result.findings[0].source, "assets/site.css");
});

test("site audit ignores non-HTTP schemes and rejects invalid local URL encoding", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<html><body><main id="home"><a href="mailto:hello@example.com">Mail</a><img src="data:image/png;base64,AA=="><a href="%E0%A4%A">Bad</a></main></body></html>');
  const result = await auditSite({ root });
  assert.deepEqual(result.findings.map(item => item.code), ["invalid_path_encoding"]);
});

test("site audit catches missing dependencies inside published scripts and inline modules", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "index.html"), '<script type="module">import "./assets/veyrost-site.js";</script>');
  await writeFile(join(root, "assets", "veyrost-site.js"), 'import "../matter-engine.js?v=old";\nexport { value } from "./missing.mjs";\nawait import("./missing-dynamic.mjs");');
  await writeFile(join(root, "matter-engine.js"), 'export const legacy = true;');
  const report = await auditSite({ root, publishedOnly: true });
  assert.deepEqual(report.findings.map(item => item.target).sort(), [
    "assets/missing-dynamic.mjs", "assets/missing.mjs", "matter-engine.js"
  ]);
  assert.ok(report.findings.every(item => item.code === "unpublished_module"));
});
