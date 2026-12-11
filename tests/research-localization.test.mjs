import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const origin = "https://veyrost.com";
const variants = [
  { lang: "en", file: "research.html", title: "Research and engineering domains · VEYROST", heading: "UNDERSTAND." },
  { lang: "ru", file: "research-ru.html", title: "Исследования и инженерные направления · VEYROST", heading: "ИЗУЧАТЬ." },
  { lang: "tg", file: "research-tg.html", title: "Таҳқиқот ва самтҳои муҳандисӣ · VEYROST", heading: "ФАҲМЕД." }
];
const alternates = [
  ["en", "research.html"],
  ["ru", "research-ru.html"],
  ["tg", "research-tg.html"],
  ["x-default", "research.html"]
];
const articleRoutes = [
  "posts/counterfactual-adversarial-self-critique-prompt-en.html",
  "posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
  "posts/counterfactual-adversarial-self-critique-prompt-tg.html",
  "posts/three-phase-verification-prompt-en.html",
  "posts/trehfaznaya-verifikaciya-prompt-ru.html",
  "posts/three-phase-verification-prompt-tg.html",
  "posts/chain-of-contradiction-prompt-technique-en.html",
  "posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
  "posts/chain-of-contradiction-prompt-technique-tg.html",
  "posts/devils-advocate-prompt-ai-self-critique-en.html",
  "posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
  "posts/devils-advocate-prompt-ai-self-critique-tg.html"
];

test("Research locale variants expose self-canonicals and reciprocal hreflang links", async () => {
  for (const variant of variants) {
    const html = await readFile(new URL("../" + variant.file, import.meta.url), "utf8");
    assert.ok(html.includes('<html lang="' + variant.lang + '">'), variant.file + " language");
    assert.ok(html.includes("<title>" + variant.title + "</title>"), variant.file + " title");
    assert.ok(html.includes('<link rel="canonical" href="' + origin + "/" + variant.file.replace(/\.html$/, "") + '">'), variant.file + " canonical");
    for (const [language, file] of alternates) {
      assert.ok(html.includes('<link rel="alternate" hreflang="' + language + '" href="' + origin + "/" + file.replace(/\.html$/, "") + '">'), variant.file + " alternate " + language);
    }
    for (const [language, file] of alternates.slice(0, 3)) {
      assert.ok(html.includes('href="' + file + '" hreflang="' + language + '"'), variant.file + " visible route " + language);
    }
    assert.ok(html.includes('class="language-switch research-language-switch"'), variant.file + " route switcher");
    assert.ok(html.includes('aria-current="page"'), variant.file + " current locale state");
    assert.ok(html.includes("assets/research-locales.css"), variant.file + " locale link styling");
    assert.ok(html.includes("assets/research-locales.mjs"), variant.file + " locale preference bootstrap");
    assert.ok(html.indexOf("assets/research-locales.mjs") < html.indexOf("assets/veyrost-site.js"), variant.file + " bootstrap order");
    assert.ok(html.includes('<a href="' + variant.file + '" data-close-menu data-label="research" aria-current="page">'), variant.file + " same-locale navigation");
    assert.ok(html.includes('id="lab-notes"'), variant.file + " Lab Notes section");
    assert.ok(html.includes(variant.heading), variant.file + " localized hero");
    for (const route of articleRoutes) assert.ok(html.includes('href="' + route + '"'), variant.file + " article route " + route);
  }
});

test("Russian and Tajik Research pages use the maintained locale dictionary copy", async () => {
  const source = await readFile(new URL("../assets/veyrost-i18n.js", import.meta.url), "utf8");
  const dictionaries = new Function(source.replace(
    "export const dictionaries = { en, ru, tj };",
    "return { en, ru, tj };"
  ))();
  const englishCopy = [
    "Research at VEYROST is tied to concrete repositories and experiments. The domains below connect active projects, documented methods and future development objectives without presenting planned capabilities as completed products.",
    "Questions connected to real builds.",
    "Evidence and limitations",
    "OPEN PROJECT DIRECTORY ↗"
  ];
  for (const lang of ["ru", "tj"]) {
    const file = lang === "ru" ? "research-ru.html" : "research-tg.html";
    const html = await readFile(new URL("../" + file, import.meta.url), "utf8");
    for (const key of englishCopy) {
      assert.ok(dictionaries[lang][key], lang + " dictionary entry " + key);
      assert.ok(html.includes(dictionaries[lang][key]), file + " translated copy for " + key);
      assert.ok(!html.includes(key), file + " should not retain " + key);
    }
  }
});

test("Research locale bootstrap sets the site language before shared localization runs", async () => {
  const html = await readFile(new URL("../research-ru.html", import.meta.url), "utf8");
  const bootstrap = await readFile(new URL("../assets/research-locales.mjs", import.meta.url), "utf8");
  assert.ok(bootstrap.includes("document.documentElement.lang"));
  assert.ok(bootstrap.includes('localStorage.setItem("veyrost-language"'));
  assert.ok(html.indexOf("assets/research-locales.mjs") < html.indexOf("assets/veyrost-site.js"));
});

test("Research and founder route bootstraps never redirect a shared locale URL",async()=>{for(const file of ["research-locales.mjs","route-language.mjs"]){const source=await readFile(new URL("../assets/"+file,import.meta.url),"utf8");assert.doesNotMatch(source,/location\.replace/);for(const lang of ["en","ru","tg"]){let writes=0;const document={documentElement:{lang,dataset:{localeGroup:"person",pageLocale:lang}},addEventListener(){}};new Function("document","localStorage","location",source)(document,{getItem:()=>lang==="en"?"ru":"en",setItem(){writes++}},{replace(){throw Error("unexpected redirect")}});assert.equal(document.documentElement.lang,lang);assert.equal(writes,0);}}});
