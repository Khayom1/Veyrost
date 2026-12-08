import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const pages = ["index.html","company.html","projects.html","contact.html","research.html","request-help.html","services.html"];
const image = "https://veyrost.com/assets/veyrost-emblem.png";
test("core public pages have complete, consistent square brand share cards", async () => {
  const png = await readFile(new URL("../assets/veyrost-emblem.png", import.meta.url));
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
