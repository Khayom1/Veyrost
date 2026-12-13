"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ORIGIN = "https://veyrost.com";
const AVATAR = "https://veyrost.com/assets/veyrost-logo.png";
const PROFILES = ["person.html", "person-ru.html", "person-tg.html"];
const LANGUAGES = { "person.html": "en", "person-ru.html": "ru", "person-tg.html": "tg" };

const NAMES = { en: "Khayom Abdurahmonov", tg: "Хайём Абдураҳмонов", ru: "Абдурахмонов Хайём" };

function read(file) {
  return fs.readFileSync(path.join(process.cwd(), file), "utf8");
}

function structuredProfile(html, file) {
  const match = html.match(/<script\s+type=["']application\/ld\+json["']>([\s\S]*?)<\/script>/i);
  assert.ok(match, file + " must include ProfilePage JSON-LD");
  return JSON.parse(match[1]);
}

test("founder profile pages use the canonical VEYROST domain", () => {
  for (const file of PROFILES) {
    const html = read(file);
    const canonical = ORIGIN + "/" + file.replace(/\.html$/, "");
    assert.ok(html.includes('rel="canonical"'), file + " canonical link");
    assert.ok(html.includes('href="' + canonical + '"'), file + " canonical URL");
    assert.ok(html.includes('property="og:url"'), file + " Open Graph URL");
    assert.ok(html.includes('content="' + canonical + '"'), file + " Open Graph canonical URL");
    assert.ok(!html.includes("khayom1.github.io/Veyrost"), file + " must not retain the retired GitHub Pages origin");
  }
});

test("all three founder profile pages expose reciprocal EN/RU/TJ hreflang links", () => {
  for (const file of PROFILES) {
    const html = read(file);
    for (const [language, route] of [["en","person.html"],["ru","person-ru.html"],["tg","person-tg.html"]]) {
      assert.ok(html.includes('hreflang="' + language + '" href="' + ORIGIN + '/' + route.replace(/\.html$/, '')), file + " " + language + " alternate");
    }
    assert.ok(html.includes('hreflang="x-default" href="' + ORIGIN + '/person'), file + " x-default alternate");
  }
});

test("profile image uses the canonical SVG and social preview uses the compatible PNG", () => {
  for (const file of PROFILES) {
    const html = read(file);
    const imageTag = html.match(/<div class="profile-image">[\s\S]*?<img\b[^>]*>/i);
    assert.ok(imageTag, file + " must include a profile image");
    assert.ok(imageTag[0].includes('src="' + (ORIGIN + "/assets/veyrost-emblem.svg") + '"'), file + " profile image source");
    assert.ok(html.includes('property="og:image"'), file + " Open Graph image");
    assert.ok(html.includes('content="' + AVATAR + '"'), file + " social image URL");
    assert.ok(!html.includes("khayom-abdurahmonov.jpg"), file + " must not reference the missing portrait file");
    assert.ok(!html.includes('og:image:width" content="1200"'), file + " must not publish incorrect image dimensions");
    assert.ok(!html.includes('og:image:height" content="1500"'), file + " must not publish incorrect image dimensions");
  }
});

test("ProfilePage structured data agrees with canonical URLs and organization identity", () => {
  for (const file of PROFILES) {
    const html = read(file);
    const data = structuredProfile(html, file);
    const canonical = ORIGIN + "/" + file.replace(/\.html$/, "");
    assert.equal(data["@type"], "ProfilePage");
    assert.equal(data.url, canonical);
    assert.equal(data["@id"], canonical + "#profile");
    assert.equal(data.inLanguage, LANGUAGES[file]);
    assert.equal(data.mainEntity["@id"], ORIGIN + "/person#person");
    assert.equal(data.mainEntity.name, NAMES[LANGUAGES[file]], file + " localized Person name");
    assert.equal(data.mainEntity.givenName, "Khayom");
    assert.equal(data.mainEntity.familyName, "Abdurahmonov");
    const variants = [data.mainEntity.name, ...data.mainEntity.alternateName];
    assert.deepEqual(variants.sort(), [
      "Khayom Abdurahmonov", "Хайём Абдураҳмонов", "Абдураҳмонов Хайём",
      "Хайём Абдурахмонов", "Абдурахмонов Хайём"
    ].sort(), file + " complete name variants without duplicates");
    assert.notEqual(data.mainEntity.image, AVATAR, "Organization emblem must not be presented as a personal portrait");
    assert.equal(data.mainEntity.image, undefined, "No personal portrait is published");
    assert.ok(data.mainEntity.sameAs.includes("https://github.com/Khayom1"));
    assert.equal(data.mainEntity.worksFor.url, ORIGIN + "/");
  }
});

test("sitemap publishes all three localized profiles with reciprocal language alternates", () => {
  const sitemap = read("sitemap.xml");
  assert.ok(sitemap.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'));
  const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map(match => match[1]);
  for (const route of ["/person.html", "/person-ru.html", "/person-tg.html"]) {
    const entry = entries.find(item => item.includes("<loc>" + ORIGIN + route.replace(/\.html$/, '') + "</loc>"));
    assert.ok(entry, "sitemap must include " + route);
    for (const [language, alternate] of [["en","person.html"],["ru","person-ru.html"],["tg","person-tg.html"]]) {
      assert.ok(entry.includes('hreflang="' + language + '" href="' + ORIGIN + '/' + alternate.replace(/\.html$/, '') + '"'), route + " " + language + " alternate");
    }
    assert.ok(entry.includes('hreflang="x-default" href="' + ORIGIN + '/person"'), route + " x-default alternate");
  }
});

test("profile language dropdown exposes all locales and marks the current page", () => {
  for (const file of PROFILES) {
    const html = read(file);
    const menuStart = html.indexOf('<div id="language-menu" class="language-menu"');
    assert.notEqual(menuStart, -1, file + " must expose a language dropdown");
    const menuEnd = html.indexOf("</div>", menuStart);
    assert.ok(menuEnd > menuStart, file + " language dropdown must close");
    const menu = html.slice(menuStart, menuEnd + "</div>".length);
    const links = menu.match(/<a[^>]*>/g) || [];
    assert.equal(links.length, 3, file + " must expose exactly three locale links");
    for (const [language, route] of [["en","person.html"],["ru","person-ru.html"],["tg","person-tg.html"]]) {
      assert.ok(links.some(tag => tag.includes('href="' + route + '"') && tag.includes('lang="' + language + '"') && tag.includes('hreflang="' + language + '"')), file + " " + language + " dropdown link");
    }
    const current = links.filter(tag => tag.includes('aria-current="page"'));
    assert.equal(current.length, 1, file + " must mark exactly one current locale");
    assert.ok(current[0].includes('href="' + file + '"'), file + " current locale must match its URL");
  }
});

test("each localized founder page visibly connects the three name forms to the same profile", () => {
  for (const file of PROFILES) {
    const html = read(file);
    const data = structuredProfile(html, file);
    const lang = LANGUAGES[file];
    const headings = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
    assert.deepEqual(headings.map(match => match[1].trim()), [data.mainEntity.name], file + " localized heading");
    assert.ok(html.includes("<title>" + NAMES[lang] + " — "), file + " localized title");
    assert.ok(data.name.startsWith(NAMES[lang] + " — "), file + " localized profile name");

    const body = html.split(/<body\b[^>]*>/i)[1]
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>|<!--[\s\S]*?-->|<[^>]+>/gi, " ")
      .replace(/\s+/g, " ");
    for (const name of Object.values(NAMES)) {
      assert.ok(body.includes(name), file + " missing visible name: " + name);
    }
    const personal = "https://khayom1.github.io/Khayom1/";
    assert.ok(data.mainEntity.sameAs.includes(personal), file + " personal identity link");
    const localized = personal + (lang === "en" ? "" : lang + ".html");
    assert.ok(html.includes('href="' + localized + '"'), file + " localized personal link");
  }
});
