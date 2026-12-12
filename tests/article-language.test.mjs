import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ARTICLE_LANGUAGE_GROUPS,
  ARTICLE_LANGUAGE_STORAGE_KEY,
  bindArticleLanguage,
  normalizeArticleLocale
} from "../assets/article-language.mjs";

function fakeLink(locale) {
  const attributes = new Map();
  const listeners = new Map();
  return {
    dataset: { articleLocale: locale },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    removeAttribute(name) { attributes.delete(name); },
    getAttribute(name) { return attributes.get(name); },
    addEventListener(name, callback) { listeners.set(name, callback); },
    trigger(name) { listeners.get(name)?.(); }
  };
}

function fakeDocument(lang = "en") {
  const links = ["en", "ru", "tj"].map(fakeLink);
  return {
    links,
    documentRef: {
      documentElement: { lang },
      querySelectorAll(selector) {
        return selector === "[data-article-locale]" ? links : [];
      }
    }
  };
}

test("article locale normalization maps BCP 47 Tajik to the shared storage code", () => {
  assert.equal(normalizeArticleLocale("en"), "en");
  assert.equal(normalizeArticleLocale("ru"), "ru");
  assert.equal(normalizeArticleLocale("tj"), "tj");
  assert.equal(normalizeArticleLocale("tg"), "tj");
  assert.equal(normalizeArticleLocale("fr"), "en");
});

test("article page load marks the URL locale active and persists it for the main site", () => {
  const fake = fakeDocument("tg");
  const values = new Map();
  const storage = { setItem(key, value) { values.set(key, value); } };
  const controller = bindArticleLanguage({ documentRef: fake.documentRef, storage });
  assert.equal(controller.locale, "tj");
  assert.equal(fake.links[2].getAttribute("aria-current"), "page");
  assert.equal(fake.links[0].getAttribute("aria-current"), undefined);
  assert.equal(fake.links[1].getAttribute("aria-current"), undefined);
  assert.equal(values.get(ARTICLE_LANGUAGE_STORAGE_KEY), "tj");
});

test("native language-link clicks persist the selected locale without replacing navigation", () => {
  const fake = fakeDocument("en");
  const values = new Map();
  const storage = { setItem(key, value) { values.set(key, value); } };
  bindArticleLanguage({ documentRef: fake.documentRef, storage });
  fake.links[1].trigger("click");
  assert.equal(values.get(ARTICLE_LANGUAGE_STORAGE_KEY), "ru");
});

test("article language controls remain navigable when local storage is denied", () => {
  const fake = fakeDocument("ru");
  const storage = { setItem() { throw new Error("storage denied"); } };
  assert.doesNotThrow(() => bindArticleLanguage({ documentRef: fake.documentRef, storage }));
  fake.links[2].trigger("click");
});

test("all 12 published article pages expose correct reciprocal locale routes and active state", async () => {
  assert.equal(ARTICLE_LANGUAGE_GROUPS.length, 4);
  const allPaths = ARTICLE_LANGUAGE_GROUPS.flatMap(group => Object.values(group));
  assert.equal(allPaths.length, 12);
  assert.equal(new Set(allPaths).size, 12);
  const labels = { en: "Article languages", ru: "Языки статьи", tj: "Забони мақола" };

  for (const group of ARTICLE_LANGUAGE_GROUPS) {
    for (const [locale, path] of Object.entries(group)) {
      const html = await readFile(new URL("../" + path.slice(1), import.meta.url), "utf8");
      const lang = locale === "tj" ? "tg" : locale;
      assert.ok(html.includes('<html lang="' + lang + '">'), path + " document lang mismatch");
      assert.ok(html.includes('<link rel="canonical" href="https://veyrost.com' + path.replace(/\.html$/, "") + '">'), path + " canonical mismatch");
      assert.ok(html.includes('hreflang="x-default"'), path + " missing x-default");
      assert.ok(html.includes('href="../assets/article-language.css"'), path + " missing touch-target stylesheet");
      assert.ok(html.includes('src="../assets/article-language.mjs"'), path + " missing locale persistence module");
      assert.ok(html.includes('<nav class="article-language-links" aria-label="' + labels[locale] + '">'), path + " missing localized language navigation");
      const nav = html.match(/<nav class="article-language-links"[\s\S]*?<\/nav>/i)?.[0] || "";
      assert.equal((nav.match(/data-article-locale=/g) || []).length, 3, path + " must show all three locales");
      assert.equal((nav.match(/aria-current="page"/g) || []).length, 1, path + " must expose exactly one active locale");
      for (const [targetLocale, targetPath] of Object.entries(group)) {
        const code = targetLocale === "tj" ? "tg" : targetLocale;
        const active = targetLocale === locale ? ' aria-current="page"' : "";
        const marker = 'href="../' + targetPath.slice(1) + '" data-article-locale="' + targetLocale + '" hreflang="' + code + '" lang="' + code + '"' + active;
        assert.ok(nav.includes(marker), path + " has an incorrect " + targetLocale + " counterpart link");
        assert.ok(html.includes('<link rel="alternate" hreflang="' + code + '" href="https://veyrost.com' + targetPath.replace(/\.html$/, "") + '">'), path + " has incorrect " + targetLocale + " alternate metadata");
      }
      assert.ok(html.includes('<link rel="alternate" hreflang="x-default" href="https://veyrost.com' + group.en.replace(/\.html$/, "") + '">'), path + " x-default must target English");
      assert.ok(/<article\b/.test(html) && /<h1\b/.test(html), path + " article content is missing");
    }
  }
});

test("explicit article language is stable despite an unrelated saved preference",()=>{for(const [lang,saved] of [["tg","ru"],["ru","en"],["en","tj"]]){const fake=fakeDocument(lang),writes=[];const windowRef={location:{pathname:ARTICLE_LANGUAGE_GROUPS[0][lang==="tg"?"tj":lang],replace(){throw Error("must not redirect")}}};const control=bindArticleLanguage({documentRef:fake.documentRef,storage:{getItem:()=>saved,setItem:(_k,v)=>writes.push(v)},windowRef});assert.equal(control.locale,lang==="tg"?"tj":lang);assert.equal(control.redirected,false);assert.deepEqual(writes,[]);assert.equal(fake.links.filter(l=>l.getAttribute("aria-current")==="page").length,1);}});
