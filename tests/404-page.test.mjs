import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bindNotFoundPage, normalizeNotFoundLocale } from "../assets/veyrost-404.mjs";
import {storagePaths} from "../hosting/portal-routes.mjs";
import {allowedPortalAsset} from "../hosting/portal-assets.mjs";

function fakeElement(dataset = {}) {
  const attributes = new Map();
  const listeners = new Map();
  const classes = new Set();
  return {
    dataset,
    textContent: "",
    content: "",
    disabled: true,
    attributes,
    classList: {
      toggle(name, enabled) {
        if (enabled) classes.add(name);
        else classes.delete(name);
      },
      contains(name) { return classes.has(name); }
    },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    addEventListener(name, callback) { listeners.set(name, callback); },
    trigger(name) { listeners.get(name)?.(); },
    getAttribute(name) { return attributes.get(name); }
  };
}

function fakeDocument() {
  const text = [fakeElement({ en: "ERROR / 404", ru: "ОШИБКА / 404", tj: "ХАТО / 404" })];
  const aria = [fakeElement({
    ariaEn: "VEYROST home",
    ariaRu: "Главная VEYROST",
    ariaTj: "Саҳифаи асосии VEYROST"
  })];
  const hrefs = [fakeElement({
    hrefEn: "/research",
    hrefRu: "/research-ru",
    hrefTj: "/research-tg"
  })];
  const buttons = ["en", "ru", "tj"].map(lang => fakeElement({ lang }));
  const group = fakeElement();
  const languageStatus = fakeElement();
  const description = fakeElement({
    descriptionEn: "Page not found on VEYROST.",
    descriptionRu: "Страница VEYROST не найдена.",
    descriptionTj: "Саҳифаи VEYROST ёфт нашуд."
  });
  const documentRef = {
    documentElement: { lang: "" },
    title: "",
    querySelectorAll(selector) {
      if (selector === "[data-locale-text]") return text;
      if (selector === "[data-locale-aria]") return aria;
      if (selector === "[data-locale-href]") return hrefs;
      if (selector === "[data-lang]") return buttons;
      return [];
    },
    querySelector(selector) {
      if (selector === "[data-language-group]") return group;
      if (selector === "[data-language-status]") return languageStatus;
      if (selector === 'meta[name="description"]') return description;
      return null;
    }
  };
  return { documentRef, text, aria, hrefs, buttons, group, languageStatus, description };
}

test("not-found locale normalization accepts the site's Tajik code and falls back safely", () => {
  assert.equal(normalizeNotFoundLocale("en"), "en");
  assert.equal(normalizeNotFoundLocale("ru"), "ru");
  assert.equal(normalizeNotFoundLocale("tj"), "tj");
  assert.equal(normalizeNotFoundLocale("tg"), "tj");
  assert.equal(normalizeNotFoundLocale("fr"), "en");
  assert.equal(normalizeNotFoundLocale(null), "en");
});

test("saved locale initializes localized copy, document language, route and accessible state", () => {
  const fake = fakeDocument();
  const values = new Map([["veyrost-language", "tj"]]);
  const storage = {
    getItem(key) { return values.get(key); },
    setItem(key, value) { values.set(key, value); }
  };
  const controller = bindNotFoundPage({ documentRef: fake.documentRef, storage });
  assert.equal(controller.locale, "tj");
  assert.equal(fake.documentRef.documentElement.lang, "tg");
  assert.equal(fake.documentRef.title, "Саҳифа ёфт нашуд · VEYROST");
  assert.equal(fake.text[0].textContent, "ХАТО / 404");
  assert.equal(fake.aria[0].getAttribute("aria-label"), "Саҳифаи асосии VEYROST");
  assert.equal(fake.hrefs[0].getAttribute("href"), "/research-tg");
  assert.equal(fake.group.getAttribute("aria-label"), "Забони интерфейс");
  assert.equal(fake.description.content, "Саҳифаи VEYROST ёфт нашуд.");
  assert.equal(fake.buttons[2].getAttribute("aria-pressed"), "true");
  assert.equal(fake.buttons[0].getAttribute("aria-pressed"), "false");
  assert.equal(fake.buttons[2].disabled, false);
  assert.equal(fake.languageStatus.textContent, "", "initial locale restoration must not announce a user-triggered change");
});

test("language buttons update copy, localized route mapping and saved preference", () => {
  const fake = fakeDocument();
  const values = new Map();
  const storage = {
    getItem(key) { return values.get(key) || null; },
    setItem(key, value) { values.set(key, value); }
  };
  const controller = bindNotFoundPage({ documentRef: fake.documentRef, storage });
  fake.buttons[1].trigger("click");
  assert.equal(controller.locale, "ru");
  assert.equal(fake.documentRef.documentElement.lang, "ru");
  assert.equal(fake.documentRef.title, "Страница не найдена · VEYROST");
  assert.equal(fake.text[0].textContent, "ОШИБКА / 404");
  assert.equal(fake.hrefs[0].getAttribute("href"), "/research-ru");
  assert.equal(fake.buttons[1].getAttribute("aria-pressed"), "true");
  assert.equal(fake.buttons[0].classList.contains("active"), false);
  assert.equal(values.get("veyrost-language"), "ru");
  assert.equal(fake.languageStatus.textContent, "Язык интерфейса изменён: русский.");

  fake.buttons[0].trigger("click");
  assert.equal(fake.languageStatus.textContent, "Language changed to English.");
  fake.buttons[2].trigger("click");
  assert.equal(fake.languageStatus.textContent, "Забон ба тоҷикӣ иваз шуд.");
  assert.equal(controller.locale, "tj");
  assert.equal(values.get("veyrost-language"), "tj");
});

test("storage denial does not prevent the not-found page from initializing or switching", () => {
  const fake = fakeDocument();
  const storage = {
    getItem() { throw new Error("storage denied"); },
    setItem() { throw new Error("storage denied"); }
  };
  const controller = bindNotFoundPage({ documentRef: fake.documentRef, storage });
  assert.equal(controller.locale, "en");
  assert.doesNotThrow(() => fake.buttons[2].trigger("click"));
  assert.equal(controller.locale, "tj");
  assert.equal(fake.documentRef.documentElement.lang, "tg");
});

test("not-found binding safely handles an unavailable document", () => {
  const controller = bindNotFoundPage({ documentRef: null, storage: null });
  assert.equal(controller.locale, "en");
  assert.equal(controller.apply("ru"), "en");
});

test("404 page is localized, root-safe, noindex and excluded from the sitemap", async () => {
  const html = await readFile(new URL("../404.html", import.meta.url), "utf8");
  const sitemap = await readFile(new URL("../sitemap.xml", import.meta.url), "utf8");
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /href="\/assets\/veyrost-404\.css"/);
  assert.match(html, /src="\/assets\/veyrost-404\.mjs"/);
  assert.match(html, /id="main"/);
  assert.match(html, /data-language-status role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(await readFile(new URL("../assets/veyrost-404.css", import.meta.url), "utf8"), /\.not-found-visually-hidden/);
  for (const locale of ["en", "ru", "tj"]) assert.match(html, new RegExp('data-lang="' + locale + '"'));
  assert.match(html, /data-en="THIS ROUTE DOESN'T EXIST\."/);
  assert.match(html, /data-ru="ЭТОЙ СТРАНИЦЫ НЕТ\."/);
  assert.match(html, /data-tj="ИН САҲИФА ВУҶУД НАДОРАД\."/);
  assert.match(html, /data-href-ru="\/research-ru"/);
  assert.match(html, /data-href-tj="\/request-help-tg"/);
  for (const path of ["/", "/projects", "/contact", "/request-help", "/help"]) {
    assert.ok(html.includes('href="' + path + '"'), "missing destination " + path);
  }
  assert.doesNotMatch(sitemap, /404\.html|__veyrost_404_probe__/);
});

test("every not-found document destination remains valid from a nested missing route",async()=>{
 const html=await readFile(new URL("../404.html",import.meta.url),"utf8");
 const base=new URL("https://veyrost.com/unknown/deep/path");
 const references=[...html.matchAll(/\b(?:href|src|data-href-(?:en|ru|tj))="([^"]+)"/g)];
 assert.ok(references.length>20);
 for(const [,value] of references){
  if(value.startsWith("#"))continue;
  assert.match(value,/^\/(?!\/)/,"root-relative reference");
  const target=new URL(value,base);
  assert.equal(target.origin,base.origin);
  assert.doesNotMatch(target.pathname,/\.html$/i);
  assert.ok(storagePaths.has(target.pathname)||allowedPortalAsset(target.pathname),target.pathname);
 }
});
