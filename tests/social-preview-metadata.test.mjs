import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const pages = ["index.html","company.html","projects.html","contact.html","research.html","request-help.html","services.html"];
const image = "https://veyrost.com/assets/veyrost-logo.png";
test("core public pages have complete, consistent square brand share cards", async () => {
  const png = await readFile(new URL("../assets/veyrost-logo.png", import.meta.url));
  assert.equal(png.readUInt32BE(16), 256);
  assert.equal(png.readUInt32BE(20), 256);
  for (const page of pages) {
    const html = (await readFile(new URL("../" + page, import.meta.url), "utf8")).split(/<\/head>/i)[0];
    const expected = {"og:image": image, "og:image:type": "image/png", "og:image:width": "256", "og:image:height": "256", "og:image:alt": "VEYROST emblem", "twitter:image": image, "twitter:image:alt": "VEYROST emblem", "twitter:card": "summary"};
    for (const [key, value] of Object.entries(expected)) {
      const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]).filter(tag => tag.includes('="' + key + '"'));
      assert.equal(tags.length, 1, page + ": " + key);
      assert.ok(tags[0].includes('content="' + value + '"'), page + ": " + key + " content");
    }
  }
});

test("the new indexed logo is the same official image, with noindex on the old exact URL only", async () => {
  const oldPng = await readFile(new URL("../assets/veyrost-emblem.png", import.meta.url));
  const newPng = await readFile(new URL("../assets/veyrost-logo.png", import.meta.url));
  assert.deepEqual(newPng, oldPng);
  const worker = (await import("../hosting/portal-worker.mjs")).default;
  const env = { ASSETS: { fetch: async () => new Response(null) } };
  for (const path of ["/", "/privacy", "/assets/veyrost-logo.png", "/assets/veyrost-emblem.svg"]) {
    const response = await worker.fetch(new Request("https://veyrost.com" + path), env);
    assert.equal(response.headers.get("X-Robots-Tag"), null, path);
  }
  const old = await worker.fetch(new Request("https://veyrost.com/assets/veyrost-emblem.png"), env);
  assert.equal(old.status, 200);
  assert.equal(old.headers.get("X-Robots-Tag"), "noindex");
});
