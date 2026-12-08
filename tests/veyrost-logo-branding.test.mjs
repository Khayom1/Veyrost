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
    // The 404 body also serves at missing nested URLs; its assets must resolve from the origin.
    const prefix = path === "404.html" ? "/assets/" : "../".repeat(path.split("/").length-1)+"assets/";
    assert.ok(html.includes(`rel="icon" type="image/png" sizes="256x256" href="${prefix}veyrost-emblem.png"`), path + " favicon");
    assert.ok(html.includes(`rel="apple-touch-icon" href="${prefix}veyrost-emblem.png"`), path + " touch icon");
    assert.ok(html.includes(`rel="icon" type="image/svg+xml" sizes="any" href="${prefix}veyrost-emblem.svg"`), path + " SVG favicon");
    assert.doesNotMatch(html, /<img\b[^>]*src="[^"]*veyrost-emblem\.png"/, path + " must use SVG for visible emblem");
  }
});

test("PNG compatibility icon and self-contained SVG aliases", async () => {
  const png = await readFile(resolve(root, "assets/veyrost-emblem.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);
  assert.equal(createHash("sha256").update(png).digest("hex"),"1f2b18f143c2688053e978b643dc132396161f3551c631b1cfc0dc744425b76b");

  for (const alias of ["veyrost-emblem.svg", "veyrost-mark.svg", "veyrost-symbol.svg"]) {
    const source = await read("assets/" + alias);
    assert.match(source, /<image\b[^>]*href="data:image\/png;base64,/);
    assert.equal(source, await read("assets/veyrost-emblem.svg"));
  }
});


test("official emblem embeds the complete owner-approved source rather than a redrawn mark",async()=>{const source=await read("assets/veyrost-emblem.svg");const encoded=source.match(/href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/)?.[1];assert.ok(encoded);const png=Buffer.from(encoded,"base64");assert.equal(png.toString("ascii",1,4),"PNG");assert.equal(png.readUInt32BE(16),1536);assert.equal(png.readUInt32BE(20),1024);assert.equal(createHash("sha256").update(png).digest("hex"),"f76fdbe9c9ab1a0427d090562e4a20be21e9195833441529a84050597fbc8015");assert.match(source,/viewBox="400 100 736 736"/);});

test("home Organization identifies the verified VEYROST social profiles", async () => {
  const { readFile } = await import("node:fs/promises");
  const home = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const blocks = Array.from(home.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g), match => JSON.parse(match[1]));
  const organization = blocks.flatMap(block => block["@graph"] ?? [block]).find(node => node["@type"] === "Organization");
  assert.equal(organization?.name, "VEYROST");
  assert.ok(organization.sameAs.includes("https://www.instagram.com/veyrost/"));
  assert.ok(organization.sameAs.includes("https://www.youtube.com/@veyrost"));
});
