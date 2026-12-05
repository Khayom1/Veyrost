import test from "node:test";
import assert from "node:assert/strict";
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

test("all public HTML routes use the canonical VEYROST PNG for favicon and touch icon", async () => {
  const routes = htmlFiles.filter(path => path !== "googlecd88ff81f0b6c527.html");
  for (const path of routes) {
    const html = await read(path);
    const prefix = path.startsWith("3d/") || path.startsWith("posts/") ? "../assets/" : "assets/";
    assert.ok(html.includes(`rel="icon" type="image/png" sizes="256x256" href="${prefix}veyrost-emblem.png"`), path + " favicon");
    assert.ok(html.includes(`rel="apple-touch-icon" href="${prefix}veyrost-emblem.png"`), path + " touch icon");
    assert.doesNotMatch(html, /veyrost-(?:emblem|mark|symbol)\.svg/, path + " must not reference legacy logo artwork");
  }
});

test("the optimized original logo is one valid 256px PNG shared by legacy SVG aliases", async () => {
  const png = await readFile(resolve(root, "assets/veyrost-emblem.png"));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);

  for (const alias of ["veyrost-emblem.svg", "veyrost-mark.svg", "veyrost-symbol.svg"]) {
    const source = await read("assets/" + alias);
    assert.match(source, /<image href="veyrost-emblem\.png"/);
  }
});
