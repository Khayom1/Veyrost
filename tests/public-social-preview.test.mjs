import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const pages = ["press.html","portfolio.html","project-aura.html","privacy.html","terms.html","reports.html","brief.html"];
test("public press, legal, portfolio and brief share cards use the brand emblem", async () => {
  for (const page of pages) {
    const html = (await readFile(new URL("../" + page, import.meta.url), "utf8")).split(/<\/head>/i)[0];
    const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
    for (const [key, value] of Object.entries({"og:image":"https://veyrost.com/assets/veyrost-emblem.png", "og:image:type":"image/png","og:image:width":"256","og:image:height":"256","og:image:alt":"VEYROST emblem","twitter:image":"https://veyrost.com/assets/veyrost-emblem.png","twitter:image:alt":"VEYROST emblem","twitter:card":"summary"})) {
      const matched = tags.filter(tag => tag.includes('="' + key + '"'));
      assert.equal(matched.length, 1, page + ": " + key);
      assert.ok(matched[0].includes('content="' + value + '"'), page + ": " + key);
    }
  }
});
