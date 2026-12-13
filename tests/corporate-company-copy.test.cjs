"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const read = file => readFileSync(file, "utf8");
const company = "digital technology and software development company";
const obsolete = /digital technology and software development brand|бренд[а-яё]* цифровых технологий и разработки ПО|бренди технологияҳои рақамӣ ва таҳияи нармафзор/i;
const paths = ["index.html", "company.html", "press.html", "person.html", "person-ru.html", "person-tg.html"];
function meta(html, field, attribute = "name") {
  const match = [...html.matchAll(/<meta\b[^>]*>/gi)].filter(([tag]) => tag.includes(attribute + '="' + field + '"'));
  assert.equal(match.length, 1, field);
  return match[0][0].match(/\bcontent="([^"]+)"/)[1];
}
function structured(html) {
  return JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)[1]);
}
const source = read("assets/veyrost-i18n.js");
const dictionaries = new Function(source.replace("export const dictionaries = { en, ru, tj };", "return { en, ru, tj };"))();

test("corporate descriptions use company terminology and preserve the product-first direction", () => {
  for (const file of [...paths, "README.md", "llms.txt", "press-kit.md"]) {
    const raw = read(file);
    assert.doesNotMatch(raw, obsolete, file);
    if (file === "person-ru.html") assert.match(raw, /компанию в сфере цифровых технологий и разработки ПО/);
    else if (file === "person-tg.html") assert.match(raw, /ширкати технологияҳои рақамӣ ва таҳияи нармафзор/);
    else assert.ok(raw.includes(company), file);
  }
  assert.match(read("README.md"), /Custom development services and new orders are postponed/);
  assert.match(read("llms.txt"), /Custom development services and new orders are postponed/);
  assert.match(read("company.html"), /new custom orders are paused/);
  assert.match(read("press-kit.md"), /компанию в сфере цифровых технологий и разработки ПО/);
  assert.match(read("press-kit.md"), /ширкати технологияҳои рақамӣ ва таҳияи нармафзор/);
});

test("current corporate description keys have explicit semantically consistent EN/RU/TJ translations", () => {
  const keys = [
    meta(read("index.html"), "description"),
    meta(read("company.html"), "description"),
    meta(read("press.html"), "description"),
    "Khayom Abdurahmonov founded and directs VEYROST, a digital technology and software development company from Tajikistan. VEYROST develops projects including SHAHRVAND, Bozorcha and AURA.",
    "Official first-party information for journalists. Khayom Abdurahmonov founded and directs VEYROST, a digital technology and software development company from Tajikistan. VEYROST develops projects including SHAHRVAND, Bozorcha and AURA."
  ];
  for (const key of keys) {
    assert.equal(dictionaries.en[key], key);
    for (const [lang, pattern] of [["ru", /компани[яюи] в сфере цифровых технологий и разработки ПО/], ["tj", /ширкати технологияҳои рақамӣ ва таҳияи нармафзор/]]) {
      assert.ok(Object.hasOwn(dictionaries[lang], key), lang + ": " + key);
      assert.match(dictionaries[lang][key], pattern);
      assert.doesNotMatch(dictionaries[lang][key], obsolete);
    }
  }
});

test("canonical, social descriptions and structured data agree on all six corporate pages", () => {
  const sitemap = read("sitemap.xml");
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(m => m[1]);
  for (const file of paths) {
    const html = read(file);
    const route = file === "index.html" ? "/" : "/" + file.replace(/\.html$/, "");
    const canonical = "https://veyrost.com" + route;
    const description = meta(html, "description");
    const canonicals = [...html.matchAll(/<link\b[^>]*\brel="canonical"[^>]*>/g)];
    assert.equal(canonicals.length, 1, file);
    assert.ok(canonicals[0][0].includes('href="' + canonical + '"'), file);
    assert.equal(meta(html, "og:url", "property"), canonical);
    assert.equal(meta(html, "og:description", "property"), description);
    assert.equal(meta(html, "twitter:description"), description);
    const data = structured(html);
    if (file === "index.html") {
      for (const type of ["Organization", "WebSite"]) {
        const node = data["@graph"].find(x => x["@type"] === type);
        assert.equal(node.url, canonical);
        assert.equal(node.description, description);
      }
    } else {
      assert.equal(data.url, canonical);
      assert.equal(data.description, description);
    }
    const matches = entries.filter(entry => entry.includes("<loc>" + canonical + "</loc>"));
    assert.equal(matches.length, 1, file);
    assert.match(matches[0], /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    if (file.startsWith("person")) {
      for (const [lang, path] of [["en", "/person"], ["ru", "/person-ru"], ["tg", "/person-tg"], ["x-default", "/person"]]) {
        const link = 'hreflang="' + lang + '" href="https://veyrost.com' + path + '"';
        assert.ok(html.includes(link), file + " HTML " + lang);
        assert.ok(matches[0].includes(link), file + " sitemap " + lang);
      }
    }
  }
});
