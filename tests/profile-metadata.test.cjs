"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ORIGIN = "https://veyrost.is-a.dev";
const AVATAR = "https://avatars.githubusercontent.com/u/142344499?v=4";
const PROFILES = [
  { file: "person.html", language: "en" },
  { file: "person-ru.html", language: "ru" }
];

function read(file) {
  return fs.readFileSync(path.join(process.cwd(), file), "utf8");
}

function structuredProfile(html, file) {
  const match = html.match(/<script\\s+type=["']application\\/ld\\+json["']>([\\s\\S]*?)<\\/script>/i);
  assert.ok(match, file + " must include ProfilePage JSON-LD");
  return JSON.parse(match[1]);
}

test("founder profile pages use the canonical VEYROST domain", () => {
  for (const profile of PROFILES) {
    const html = read(profile.file);
    const canonical = ORIGIN + "/" + profile.file;
    assert.ok(html.includes('rel="canonical"'), profile.file + " canonical link");
    assert.ok(html.includes('href="' + canonical + '"'), profile.file + " canonical URL");
    assert.ok(html.includes('property="og:url"'), profile.file + " Open Graph URL");
    assert.ok(html.includes('content="' + canonical + '"'), profile.file + " Open Graph canonical URL");
    assert.ok(!html.includes("khayom1.github.io/Veyrost"), profile.file + " must not retain the retired GitHub Pages origin");
  }
});

test("English and Russian profile pages expose reciprocal hreflang links", () => {
  for (const profile of PROFILES) {
    const html = read(profile.file);
    assert.ok(html.includes('hreflang="en" href="' + ORIGIN + '/person.html"'), profile.file + " English alternate");
    assert.ok(html.includes('hreflang="ru" href="' + ORIGIN + '/person-ru.html"'), profile.file + " Russian alternate");
    assert.ok(html.includes('hreflang="x-default" href="' + ORIGIN + '/person.html"'), profile.file + " x-default alternate");
  }
});

test("profile image and social preview use the available account avatar", () => {
  for (const profile of PROFILES) {
    const html = read(profile.file);
    assert.match(html, new RegExp('<img\\\\b[^>]*\\\\bsrc=["\\\\']' + AVATAR.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")));
    assert.ok(html.includes('property="og:image"'), profile.file + " Open Graph image");
    assert.ok(html.includes('content="' + AVATAR + '"'), profile.file + " social image URL");
    assert.ok(!html.includes("khayom-abdurahmonov.jpg"), profile.file + " must not reference the missing portrait file");
    assert.ok(!html.includes('og:image:width" content="1200"'), profile.file + " must not publish incorrect image dimensions");
    assert.ok(!html.includes('og:image:height" content="1500"'), profile.file + " must not publish incorrect image dimensions");
  }
});

test("ProfilePage structured data agrees with canonical URLs and organization identity", () => {
  for (const profile of PROFILES) {
    const html = read(profile.file);
    const data = structuredProfile(html, profile.file);
    const canonical = ORIGIN + "/" + profile.file;
    assert.equal(data["@type"], "ProfilePage");
    assert.equal(data.url, canonical);
    assert.equal(data["@id"], canonical + "#profile");
    assert.equal(data.mainEntity["@id"], ORIGIN + "/person.html#person");
    assert.equal(data.mainEntity.image, AVATAR);
    assert.equal(data.mainEntity.worksFor.url, ORIGIN + "/");
  }
});

test("sitemap publishes both localized profiles with reciprocal language alternates", () => {
  const sitemap = read("sitemap.xml");
  assert.ok(sitemap.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'));
  const entries = [...sitemap.matchAll(/<url>([\\s\\S]*?)<\\/url>/g)].map(match => match[1]);
  for (const route of ["/person.html", "/person-ru.html"]) {
    const entry = entries.find(item => item.includes("<loc>" + ORIGIN + route + "</loc>"));
    assert.ok(entry, "sitemap must include " + route);
    assert.ok(entry.includes('hreflang="en" href="' + ORIGIN + '/person.html"'), route + " English alternate");
    assert.ok(entry.includes('hreflang="ru" href="' + ORIGIN + '/person-ru.html"'), route + " Russian alternate");
    assert.ok(entry.includes('hreflang="x-default" href="' + ORIGIN + '/person.html"'), route + " x-default alternate");
  }
});
