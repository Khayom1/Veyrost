import test from "node:test";
import assert from "node:assert/strict";
import { parseLabNote, escapeXml } from "../scripts/generate-lab-notes-feeds.mjs";

const route = "/posts/synthetic.html";
function fixture({headline, description, headingHtml = escapeXml(headline), descriptionHtml = escapeXml(description), locale = "en"}) {
  const lang = locale === "tj" ? "tg" : locale;
  const data = {"@type":"Article",headline,description,inLanguage:lang,datePublished:"2026-12-15",author:{name:"Synthetic author"}};
  return `<html lang="${lang}"><head><link rel="canonical" href="https://veyrost.com/posts/synthetic"><meta name="description" content="${descriptionHtml}"><script type="application/ld+json">${JSON.stringify(data)}</script></head><body><h1>${headingHtml}</h1></body></html>`;
}

for (const [locale, headline, description] of [
  ["en", "Compare <input> & output", "Use <code> as literal text."],
  ["ru", "Пример <тег>", "Сравните &lt; и &amp; буквально."],
  ["tj", "Мисоли <матн>", "Рамзҳои &lt; ва &amp; дар матн."],
]) {
  test(`${locale}: literal angle brackets and entity spellings survive`, () => {
    const note = parseLabNote(fixture({headline,description,locale}),route,locale);
    assert.equal(note.headline,headline);
    assert.equal(note.description,description);
  });
}

test("real heading markup is stripped before decoding literal examples", () => {
  const headline = "Example <tag> and &lt;";
  const description = "Literal &#65; plus &#x41;";
  const html = fixture({headline, description, headingHtml: "<em>Example</em> &lt;tag&gt; and &amp;lt;"});
  assert.equal(parseLabNote(html,route,"en").headline,headline);
});

test("numeric entities decode once, including non-BMP characters", () => {
  const headline = "Symbol 🚀";
  const description = "Letter A; literal &#65;";
  const html = fixture({headline,description,headingHtml:"Symbol &#x1F680;",descriptionHtml:"Letter &#65;; literal &amp;#65;"});
  assert.equal(parseLabNote(html,route,"en").description,description);
});

test("metadata disagreement still fails closed", () => {
  const html = fixture({headline:"Correct",description:"Correct summary",descriptionHtml:"Different summary"});
  assert.throws(()=>parseLabNote(html,route,"en"),/description and meta description differ/);
});
