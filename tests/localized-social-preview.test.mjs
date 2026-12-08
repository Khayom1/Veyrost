import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const pages = ["research-ru.html","research-tg.html","request-help-ru.html","request-help-tg.html","person.html","person-ru.html","person-tg.html"];
test("localized research, request and profile previews use the verified brand emblem, not a portrait", async () => {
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
