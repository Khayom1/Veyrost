import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const pages = ["services-ru.html","services-tg.html","help.html","help-ru.html","help-tg.html","brief-ru.html","brief-tg.html"];
test("localized service, help and brief share cards expose correct brand images", async () => {
  for (const page of pages) {
    const alt = page.endsWith("-ru.html") ? "Эмблема VEYROST" : page.endsWith("-tg.html") ? "Нишони VEYROST" : "VEYROST emblem";
    const html = (await readFile(new URL("../" + page, import.meta.url), "utf8")).split(/<\/head>/i)[0];
    const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
    for (const [key, value] of Object.entries({"og:image":"https://veyrost.com/assets/veyrost-emblem.png", "og:image:type":"image/png","og:image:width":"256","og:image:height":"256","og:image:alt":alt,"twitter:image":"https://veyrost.com/assets/veyrost-emblem.png","twitter:image:alt":alt,"twitter:card":"summary"})) {
      const matched = tags.filter(tag => tag.includes('="' + key + '"'));
      assert.equal(matched.length, 1, page + ": " + key);
      assert.ok(matched[0].includes('content="' + value + '"'), page + ": " + key);
    }
  }
});
