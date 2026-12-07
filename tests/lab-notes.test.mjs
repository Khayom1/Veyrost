import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = "https://veyrost.com";
const groups = [
  {
    en: "posts/counterfactual-adversarial-self-critique-prompt-en.html",
    ru: "posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
    tg: "posts/counterfactual-adversarial-self-critique-prompt-tg.html"
  },
  {
    en: "posts/three-phase-verification-prompt-en.html",
    ru: "posts/trehfaznaya-verifikaciya-prompt-ru.html",
    tg: "posts/three-phase-verification-prompt-tg.html"
  },
  {
    en: "posts/chain-of-contradiction-prompt-technique-en.html",
    ru: "posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
    tg: "posts/chain-of-contradiction-prompt-technique-tg.html"
  },
  {
    en: "posts/devils-advocate-prompt-ai-self-critique-en.html",
    ru: "posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
    tg: "posts/devils-advocate-prompt-ai-self-critique-tg.html"
  }
];

test("all Lab Notes have reciprocal EN/RU/TJ metadata and visible evidence limitations", async () => {
  const sitemap = await readFile(new URL("../sitemap.xml", import.meta.url), "utf8");
  for (const group of groups) {
    const expectedAlternates = new Map([
      ["en", base + "/" + group.en.replace(/\.html$/, "")],
      ["ru", base + "/" + group.ru.replace(/\.html$/, "")],
      ["tg", base + "/" + group.tg.replace(/\.html$/, "")],
      ["x-default", base + "/" + group.en.replace(/\.html$/, "")]
    ]);
    for (const [language, path] of Object.entries(group)) {
      const html = await readFile(new URL("../" + path, import.meta.url), "utf8");
      assert.match(html, new RegExp('<html lang="' + language + '">'), path + " language");
      assert.match(html, /class="evidence-note"/, path + " evidence disclosure");
      assert.match(html, /<pre><code>/, path + " reusable prompt");
      assert.doesNotMatch(html, /Verified &amp; Published|Verified & Published/);
      for (const [hreflang, href] of expectedAlternates) {
        assert.ok(
          html.includes('hreflang="' + hreflang + '" href="' + href + '"'),
          path + " missing " + hreflang + " alternate"
        );
      }
      assert.ok(sitemap.includes("<loc>" + base + "/" + path.replace(/\.html$/, "") + "</loc>"), path + " sitemap location");
      assert.ok(sitemap.includes('<xhtml:link rel="alternate" hreflang="tg" href="' + base + "/" + group.tg.replace(/\.html$/, "") + '"/>'), path + " sitemap Tajik alternate");
    }
  }
});

test("Tajik Lab Notes use Tajik document language and link to both other versions", async () => {
  for (const group of groups) {
    const html = await readFile(new URL("../" + group.tg, import.meta.url), "utf8");
    assert.match(html, /<html lang="tg">/);
    assert.ok(html.includes('href="../' + group.en + '"'));
    assert.ok(html.includes('href="../' + group.ru + '"'));
    assert.match(html, /dateModified/);
    assert.match(html, /"inLanguage":"tg"/);
  }
});
test("every Lab Note version exposes all three locales and marks the current language", async () => {
  for (const group of groups) {
    for (const [language, path] of Object.entries(group)) {
      const html = await readFile(new URL("../" + path, import.meta.url), "utf8");
      const nav = html.match(/<nav class="article-language-links"[\s\S]*?<\/nav>/i)?.[0] || "";
      assert.ok(nav, path + " must expose visible language navigation");
      for (const [otherLanguage, otherPath] of Object.entries(group)) {
        if (otherLanguage === language) continue;
        assert.ok(nav.includes('href="../' + otherPath + '"'), path + " missing visible " + otherLanguage + " link");
      }
      assert.equal((nav.match(/<a\b/gi) || []).length, 3, path + " must expose all three published locales");
      assert.equal((nav.match(/aria-current="page"/g) || []).length, 1, path + " must mark exactly one current locale");
      const currentLocale = language === "tg" ? "tj" : language;
      assert.ok(nav.includes('data-article-locale="' + currentLocale + '"') && nav.includes('aria-current="page"'), path + " must mark its own locale current");
    }
  }
});
test("Lab Note narratives distinguish archived examples from controlled testing", async () => {
  for (const group of groups) {
    for (const path of Object.values(group)) {
      const html = await readFile(new URL("../" + path, import.meta.url), "utf8");
      const narrative = html
        .replace(/<pre[\s\S]*?<\/pre>/gi, " ")
        .replace(/<code[\s\S]*?<\/code>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .toLowerCase();
      assert.doesNotMatch(narrative, /we tested|we compared|мы протестировали|мы сравнили|точный промпт, который мы тестировали|exact prompt we tested/, path);
      assert.doesNotMatch(narrative, /verified &amp; published|verified & published|the ai cannot skip|ии не может пропустить/, path);
    }
  }
});
