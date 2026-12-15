import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";

const root = resolve(new URL("..", import.meta.url).pathname);
const read = path => readFile(resolve(root, path), "utf8");
const htmlFiles = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (entry.isFile() && entry.name.endsWith(".html")) {
      htmlFiles.push(relative(root, full).split(sep).join("/"));
    }
  }
}
await walk(root);

test("all public HTML routes use the canonical self-contained SVG favicon and keep PNG compatibility icons", async () => {
  const routes = htmlFiles.filter(path => path !== "googlecd88ff81f0b6c527.html");
  for (const path of routes) {
    const html = await read(path);
    // The 404 body and project profiles can serve at nested canonical URLs.
    // The DEVKIT public directory is a separate deployed origin, not a nested corporate URL.
    const prefix = (path === "404.html" || path === "hosting/account-center-pilot.html" || path.startsWith("hosting/devkit-site/public/") || /^project-[a-z0-9-]+\.html$/.test(path)) ? "/assets/" : "../".repeat(path.split("/").length-1)+"assets/";
    // The canonical home must advertise the crawlable PNG, not the retired noindex image URL.
    const png = path === "index.html" ? "veyrost-logo.png" : "veyrost-emblem.png";
    assert.ok(html.includes(`rel="icon" type="image/png" sizes="256x256" href="${prefix}${png}"`), path + " favicon");
    assert.ok(html.includes(`rel="apple-touch-icon" href="${prefix}${png}"`), path + " touch icon");
    if (path === "index.html") assert.doesNotMatch(html, /<link\b[^>]*href="[^"]*veyrost-emblem\.png"[^>]*>/i, "homepage must not advertise a retired PNG");
    assert.ok(html.includes(`rel="icon" type="image/svg+xml" sizes="any" href="${prefix}veyrost-emblem.svg"`), path + " SVG favicon");
    assert.doesNotMatch(html, /<img\b[^>]*src="[^"]*veyrost-emblem\.png"/, path + " must use SVG for visible emblem");
  }
});

test("PNG compatibility icon and self-contained SVG aliases", async () => {
  const png = await readFile(resolve(root, "assets/veyrost-emblem.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);
  assert.equal(png[25], 6, "PNG compatibility icon must retain an alpha channel");
  assert.equal(createHash("sha256").update(png).digest("hex"),"1dcf6309c0b7cacde0e8fa33a472a73ffe68dd0a04a22d886428e85c44015736");

  for (const alias of ["veyrost-emblem.svg", "veyrost-mark.svg", "veyrost-symbol.svg"]) {
    const source = await read("assets/" + alias);
    assert.match(source, /<image\b[^>]*href="data:image\/png;base64,/);
    assert.equal(source, await read("assets/veyrost-emblem.svg"));
  }
});


test("official SVG embeds the approved transparent mark",async()=>{const source=await read("assets/veyrost-emblem.svg");const encoded=source.match(/href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/)?.[1];assert.ok(encoded);const png=Buffer.from(encoded,"base64");assert.equal(png.toString("ascii",1,4),"PNG");assert.equal(png.readUInt32BE(16),512);assert.equal(png.readUInt32BE(20),512);assert.equal(png[25],6);assert.equal(createHash("sha256").update(png).digest("hex"),"79abed243ed45cb3c2fa440ac80c4af312a55f951e6182d713c8a629344e5572");assert.match(source,/viewBox="0 0 512 512"/);});

test("home Organization identifies the verified VEYROST social profiles", async () => {
  const { readFile } = await import("node:fs/promises");
  const home = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const blocks = Array.from(home.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g), match => JSON.parse(match[1]));
  const organization = blocks.flatMap(block => block["@graph"] ?? [block]).find(node => node["@type"] === "Organization");
  assert.equal(organization?.name, "VEYROST");
  assert.ok(organization.sameAs.includes("https://www.instagram.com/veyrost/"));
  assert.ok(organization.sameAs.includes("https://www.youtube.com/@veyrost"));
});

test("repository social artwork uses the same official mark", async () => {
  const extract = svg => svg.match(/href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/)?.[1];
  const emblem = extract(await read("assets/veyrost-emblem.svg"));
  assert.ok(emblem);
  const cover = await read("assets/veyrost-social-preview.svg");
  assert.equal(extract(cover), emblem);
  assert.doesNotMatch(cover, /engineering group/i);
});


test("the independent DEVKIT origin retains exact approved company emblem assets", async () => {
  for (const file of ["veyrost-emblem.png", "veyrost-emblem.svg"]) {
    const [company, product] = await Promise.all([
      readFile(resolve(root, "assets", file)),
      readFile(resolve(root, "hosting/devkit-site/public/assets", file))
    ]);
    assert.deepEqual(product, company, file + " must preserve the exact existing brand asset");
  }
});
