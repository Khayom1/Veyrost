import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ARTICLE_LANGUAGE_GROUPS } from "../assets/article-language.mjs";
import { LAB_NOTES_FEED_CONFIG, buildLabNotesFeeds, escapeXml } from "../scripts/generate-lab-notes-feeds.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://veyrost.com";

test("locale-specific Atom feeds match every published Lab Note and source metadata", async () => {
  const generated = await buildLabNotesFeeds({ rootPath: ROOT });
  assert.deepEqual(Object.keys(generated).sort(), ["feed-ru.xml", "feed-tg.xml", "feed.xml"]);
  for (const locale of ["en", "ru", "tj"]) {
    const config = LAB_NOTES_FEED_CONFIG[locale];
    const xml = generated[config.file];
    const committed = await readFile(resolve(ROOT, config.file), "utf8");
    assert.equal(committed, xml, config.file + " must be regenerated from current article metadata");
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.ok(xml.includes('<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="' + config.language + '">'));
    assert.ok(xml.includes("<title type=\"text\">" + escapeXml(config.title) + "</title>"));
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(match => match[1]);
    assert.equal(entries.length, ARTICLE_LANGUAGE_GROUPS.length, locale + " feed entry count");
    for (const group of ARTICLE_LANGUAGE_GROUPS) {
      const canonical = ORIGIN + group[locale].replace(/\.html$/, "");
      assert.ok(entries.some(entry => entry.includes("<id>" + escapeXml(canonical) + "</id>")), canonical);
      assert.ok(entries.some(entry => entry.includes('href="' + escapeXml(canonical) + '"')), canonical + " alternate link");
    }
  }
});

test("each Research locale advertises and visibly links to its matching Atom feed", async () => {
  const pages = {
    en: { path: "research.html", file: "feed.xml", label: "SUBSCRIBE TO ATOM FEED ↗" },
    ru: { path: "research-ru.html", file: "feed-ru.xml", label: "ПОДПИСАТЬСЯ НА ЛЕНТУ ATOM ↗" },
    tj: { path: "research-tg.html", file: "feed-tg.xml", label: "ОБУНА ШУДАН БА ЛЕНТАИ ATOM ↗" }
  };
  for (const [locale, page] of Object.entries(pages)) {
    const html = await readFile(resolve(ROOT, page.path), "utf8");
    const title = LAB_NOTES_FEED_CONFIG[locale].title;
    const discovery = '<link rel="alternate" type="application/atom+xml" title="' + escapeXml(title) + '" href="' + ORIGIN + "/" + page.file + '">';
    const visible = '<a class="arrow-link lab-feed-link" href="' + page.file + '" type="application/atom+xml">' + page.label + "</a>";
    assert.ok(html.includes(discovery), page.path + " head feed discovery");
    assert.ok(html.includes(visible), page.path + " visible feed link");
  }
});

test("Atom feed text is XML-escaped before publication", () => {
  const sample = "A&B <C> " + String.fromCharCode(34) + "D" + String.fromCharCode(34) + " " + String.fromCharCode(39) + "E" + String.fromCharCode(39);
  assert.equal(escapeXml(sample), "A&amp;B &lt;C&gt; &quot;D&quot; &apos;E&apos;");
});

test("feed endpoints remain outside the HTML sitemap while staying discoverable", async () => {
  const sitemap = await readFile(resolve(ROOT, "sitemap.xml"), "utf8");
  for (const file of ["feed.xml", "feed-ru.xml", "feed-tg.xml"]) {
    assert.ok(!sitemap.includes(ORIGIN + "/" + file), file + " is a syndication endpoint, not an indexable HTML route");
  }
});

test("every Lab Note article advertises and visibly links to its locale-specific Atom feed", async () => {
  const feedByLocale = {
    en: { file: "feed.xml", language: "en", title: "VEYROST Lab Notes", aria: "Lab Notes subscription", label: "Subscribe to VEYROST Lab Notes (Atom)" },
    ru: { file: "feed-ru.xml", language: "ru", title: "Заметки лаборатории VEYROST", aria: "Подписка на заметки", label: "Подписаться на ленту заметок VEYROST (Atom)" },
    tj: { file: "feed-tg.xml", language: "tg", title: "Қайдҳои лабораторияи VEYROST", aria: "Обуна ба қайдҳои лаборатория", label: "Обуна ба лентаи қайдҳои VEYROST (Atom)" }
  };

  for (const group of ARTICLE_LANGUAGE_GROUPS) {
    for (const [locale, route] of Object.entries(group)) {
      const config = feedByLocale[locale];
      assert.ok(config, route + ": supported feed locale");
      const html = await readFile(resolve(ROOT, route.slice(1)), "utf8");
      const headStart = html.indexOf("<head");
      const headEnd = html.indexOf("</head>", headStart);
      assert.ok(headStart >= 0 && headEnd >= 0, route + ": complete head element");
      const head = html.slice(headStart, headEnd + 7);
      const atomTypeCount = head.split('type="application/atom+xml"').length - 1;
      assert.equal(atomTypeCount, 1, route + ": exactly one Atom autodiscovery link");
      const expectedHead = '<link rel="alternate" type="application/atom+xml" title="' + escapeXml(config.title) + '" href="' + ORIGIN + "/" + config.file + '">';
      assert.ok(head.includes(expectedHead), route + ": matching Atom autodiscovery target");

      const navMarker = '<nav class="article-language-links article-feed-subscribe" aria-label="';
      const navCount = html.split(navMarker).length - 1;
      assert.equal(navCount, 1, route + ": exactly one visible subscription action");
      const navStart = html.indexOf(navMarker);
      const navEnd = html.indexOf("</nav>", navStart);
      assert.ok(navEnd >= 0, route + ": subscription navigation closes");
      const feedNav = html.slice(navStart, navEnd + 6);
      const ariaStart = navStart + navMarker.length;
      const ariaEnd = html.indexOf('">', ariaStart);
      assert.equal(html.slice(ariaStart, ariaEnd), config.aria, route + ": localized accessible label");
      const expectedAnchor = '<a href="../' + config.file + '" rel="alternate" type="application/atom+xml" hreflang="' + config.language + '">' + config.label + "</a>";
      assert.ok(feedNav.includes(expectedAnchor), route + ": matching visible locale feed link");
    }
  }
});
