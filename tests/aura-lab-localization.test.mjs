import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AURA_LAB_COPY,
  AURA_LAB_TEXT_BINDINGS,
  AURA_LAB_ARIA_BINDINGS,
  readAuraLabLanguage,
  mountAuraLabLocale,
  localizeAuraStatus,
  localizeAuraGesture
} from "../aura-lab-locale.mjs";

class FakeElement {
  constructor() {
    this.textContent = "";
    this.value = "";
    this.attributes = new Map();
    this.listeners = new Map();
    this.content = "";
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "content") this.content = String(value);
  }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(callback);
  }
  removeEventListener(name, callback) { this.listeners.get(name)?.delete(callback); }
  dispatch(name, event = {}) {
    for (const callback of this.listeners.get(name) ?? []) callback(event);
  }
}

function createHarness({ language = "en", savedLanguage = language, storageBlocked = false } = {}) {
  const nodes = new Map();
  for (const id of Object.keys(AURA_LAB_TEXT_BINDINGS)) nodes.set("#" + id, new FakeElement());
  for (const id of Object.keys(AURA_LAB_ARIA_BINDINGS)) nodes.set("#" + id, new FakeElement());
  const select = new FakeElement();
  select.value = "en";
  nodes.set("#aura-language", select);
  nodes.set("#aura-language-label", new FakeElement());
  nodes.set("#aura-language-feedback", new FakeElement());
  for (const selector of [
    'meta[name="description"]',
    'meta[property="og:title"]',
    'meta[property="og:description"]',
    'meta[name="twitter:title"]',
    'meta[name="twitter:description"]'
  ]) nodes.set(selector, new FakeElement());

  const values = new Map();
  if (savedLanguage) values.set("veyrost-language", savedLanguage);
  const storageStats = { writes: 0 };
  const localStorage = {
    getItem(key) {
      if (storageBlocked) throw new Error("storage blocked");
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      if (storageBlocked) throw new Error("storage blocked");
      storageStats.writes += 1;
      values.set(key, value);
    }
  };
  const listeners = new Map();
  class FakeCustomEvent {
    constructor(type, init = {}) { this.type = type; this.detail = init.detail; }
  }
  const windowRef = {
    localStorage,
    CustomEvent: FakeCustomEvent,
    addEventListener(name, callback) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(callback);
    },
    removeEventListener(name, callback) { listeners.get(name)?.delete(callback); },
    dispatchEvent(event) {
      for (const callback of listeners.get(event.type) ?? []) callback(event);
      return true;
    },
    dispatch(name, event = {}) {
      for (const callback of listeners.get(name) ?? []) callback(event);
    }
  };
  const documentRef = {
    title: "",
    documentElement: { lang: language === "tj" ? "tg" : language, dataset: {} },
    getElementById(id) { return nodes.get("#" + id) ?? null; },
    querySelector(selector) { return nodes.get(selector) ?? null; }
  };
  return { nodes, select, values, storageStats, listeners, windowRef, documentRef };
}

test("saved locale wins and document locale is the safe fallback", () => {
  const h = createHarness({ language: "en", savedLanguage: "ru" });
  assert.equal(readAuraLabLanguage({ documentRef: h.documentRef, windowRef: h.windowRef }), "ru");
  h.windowRef.localStorage.getItem = () => { throw new Error("storage blocked"); };
  assert.equal(readAuraLabLanguage({ documentRef: h.documentRef, windowRef: h.windowRef }), "en");
  h.documentRef.documentElement.lang = "tg";
  assert.equal(readAuraLabLanguage({ documentRef: h.documentRef, windowRef: h.windowRef }), "tj");
});

test("mount applies the saved locale to visible copy, document metadata and accessible controls", () => {
  const h = createHarness({ language: "en", savedLanguage: "ru" });
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  assert.equal(control.language, "ru");
  assert.equal(h.documentRef.documentElement.lang, "ru");
  assert.equal(h.documentRef.documentElement.dataset.language, "ru");
  assert.equal(h.select.value, "ru");
  assert.equal(h.select.getAttribute("aria-label"), "Язык");
  assert.equal(h.nodes.get("#aura-language-label").textContent, "Язык");
  assert.equal(h.nodes.get("#hero-title-line-one").textContent, AURA_LAB_COPY.ru.text.heroTitleOne);
  assert.equal(h.nodes.get("#privacy-text").textContent, AURA_LAB_COPY.ru.text.privacyText);
  assert.equal(h.nodes.get("#scroll-demo").getAttribute("aria-label"), AURA_LAB_COPY.ru.text.scrollDemoLabel);
  assert.equal(h.documentRef.title, AURA_LAB_COPY.ru.title);
  assert.equal(h.nodes.get('meta[name="description"]').content, AURA_LAB_COPY.ru.description);
  assert.equal(h.nodes.get('meta[property="og:title"]').content, AURA_LAB_COPY.ru.title);
  assert.equal(h.storageStats.writes, 0);
});

test("user language changes persist, update all static copy and dispatch a localized state event", () => {
  const h = createHarness();
  const events = [];
  h.windowRef.addEventListener("veyrost:aura-languagechange", event => events.push(event.detail));
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  h.select.value = "tj";
  h.select.dispatch("change");
  assert.equal(control.language, "tj");
  assert.equal(h.values.get("veyrost-language"), "tj");
  assert.equal(h.documentRef.documentElement.lang, "tg");
  assert.equal(h.nodes.get("#start-aura").textContent, AURA_LAB_COPY.tj.text.startButton);
  assert.equal(h.nodes.get("#footer-copy").textContent, AURA_LAB_COPY.tj.text.footer);
  assert.deepEqual(events, [{ language: "tj", persisted: true }]);
  assert.equal(h.storageStats.writes, 1);
});

test("supported cross-tab locale changes synchronize without writing back", () => {
  const h = createHarness({ language: "en", savedLanguage: "en" });
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  h.windowRef.dispatch("storage", { key: "veyrost-language", oldValue: "en", newValue: "ru" });
  assert.equal(control.language, "ru");
  assert.equal(h.select.value, "ru");
  assert.equal(h.documentRef.documentElement.lang, "ru");
  assert.equal(h.storageStats.writes, 0);
});

test("removing the saved locale in another tab restores the original document locale", () => {
  const h = createHarness({ language: "en", savedLanguage: "ru" });
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  h.values.delete("veyrost-language");
  h.windowRef.dispatch("storage", { key: "veyrost-language", oldValue: "ru", newValue: null });
  assert.equal(control.language, "en");
  assert.equal(h.select.value, "en");
  assert.equal(h.documentRef.documentElement.lang, "en");
  assert.equal(h.storageStats.writes, 0);
});

test("clearing local storage in another tab restores the original document locale", () => {
  const h = createHarness({ language: "tj", savedLanguage: "ru" });
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  h.values.clear();
  h.windowRef.dispatch("storage", { key: null, oldValue: null, newValue: null });
  assert.equal(control.language, "tj");
  assert.equal(h.select.value, "tj");
  assert.equal(h.documentRef.documentElement.lang, "tg");
  assert.equal(h.storageStats.writes, 0);
});

test("storage denial does not block the locale change and exposes localized feedback", () => {
  const h = createHarness({ storageBlocked: true });
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  h.select.value = "ru";
  h.select.dispatch("change");
  assert.equal(control.language, "ru");
  assert.equal(h.documentRef.documentElement.lang, "ru");
  assert.equal(h.nodes.get("#aura-language-feedback").textContent, AURA_LAB_COPY.ru.preferenceNotSaved);
});

test("unsupported locale values are rejected and destroy removes event listeners", () => {
  const h = createHarness();
  const control = mountAuraLabLocale({ documentRef: h.documentRef, windowRef: h.windowRef });
  h.select.value = "fr";
  assert.equal(control.setLanguage("fr"), false);
  assert.equal(h.select.value, "en");
  control.destroy();
  assert.equal(h.select.listeners.get("change").size, 0);
  assert.equal(h.listeners.get("storage").size, 0);
});

test("status errors and gesture states are localized in all three languages", () => {
  for (const language of ["en", "ru", "tj"]) {
    assert.equal(localizeAuraStatus(language, "starting", "Requesting camera permission…"), AURA_LAB_COPY[language].status.permission);
    assert.equal(localizeAuraStatus(language, "error", "NotAllowedError: Permission denied"), AURA_LAB_COPY[language].status.permissionDenied);
    assert.equal(localizeAuraStatus(language, "error", "PermissionDeniedError: permission denied"), AURA_LAB_COPY[language].status.permissionDenied);
    assert.equal(localizeAuraStatus(language, "error", "Hand tracking stopped unexpectedly."), AURA_LAB_COPY[language].status.unexpected);
    assert.equal(localizeAuraStatus(language, "error", "NotFoundError: Requested device not found"), AURA_LAB_COPY[language].status.noCamera);
    assert.equal(localizeAuraStatus(language, "error", "NotReadableError: Could not start video source"), AURA_LAB_COPY[language].status.cameraBusy);
    assert.equal(localizeAuraStatus(language, "error", "Camera access requires HTTPS or localhost."), AURA_LAB_COPY[language].status.insecure);
    assert.equal(localizeAuraStatus(language, "active", "AURA is active."), AURA_LAB_COPY[language].status.active);
    assert.equal(localizeAuraGesture(language, "pinch-start"), AURA_LAB_COPY[language].gestures["pinch-start"]);
    assert.equal(localizeAuraGesture(language, "hand-lost"), AURA_LAB_COPY[language].gestures["hand-lost"]);
  }
});

test("every visible AURA Lab text and accessibility label is bound to all locales", async () => {
  const html = await readFile(new URL("../aura-lab.html", import.meta.url), "utf8");
  for (const id of Object.keys(AURA_LAB_TEXT_BINDINGS)) assert.ok(html.includes('id="' + id + '"'), "missing localized text node: " + id);
  for (const id of Object.keys(AURA_LAB_ARIA_BINDINGS)) assert.ok(html.includes('id="' + id + '"'), "missing localized accessibility node: " + id);
  for (const locale of ["en", "ru", "tj"]) assert.ok(html.includes('<option value="' + locale + '">'));
  assert.ok(html.includes("./aura-lab-locale.mjs"));
  assert.ok(html.includes("localizeAuraStatus"));
  assert.ok(html.includes("localizeAuraGesture"));
  assert.ok(html.includes(".language-select{min-width:88px;min-height:44px"));
  assert.ok(html.includes(".back{font-size:11px;color:#c9d6ea;border:1px solid var(--line);border-radius:9px;padding:8px 12px;min-height:44px"));
  assert.ok(html.includes(".btn{border:1px solid var(--line);border-radius:10px;background:#ffffff08;padding:11px 16px;font-size:11px;font-weight:850;min-height:44px"));
  assert.ok(html.includes(".test-button{border:1px solid #78e9ff6b;background:#71e5ff14;border-radius:11px;padding:12px 14px;font-size:11px;font-weight:850;min-height:44px"));
  assert.ok(html.includes("min-height:44px"));
  assert.ok(html.includes(".language-feedback:empty{display:none}"));
  assert.ok(html.includes("@media(max-width:420px)"));
  const scrollRule = html.slice(html.indexOf(".scroll-demo{"), html.indexOf(".instructions{"));
  assert.ok(scrollRule.includes("overflow-y:auto"));
  assert.equal(scrollRule.includes("overflow:hidden"), false);
  assert.ok(html.includes('id="scroll-demo" aria-label="Scroll gesture test area" tabindex="0"'));
  assert.ok(html.includes("@media(prefers-reduced-motion:reduce)"));
  assert.ok(html.includes('window.addEventListener("veyrost:aura-languagechange", onLanguageChange)'));
  assert.equal(html.includes('window.removeEventListener("veyrost:aura-languagechange"'), false);
  assert.equal(html.includes("locale?.destroy()"), false);
  assert.equal(html.includes('window.addEventListener("pagehide"'), false);
});

test("every locale contains complete static, status and gesture copy", () => {
  const textKeys = Object.values(AURA_LAB_TEXT_BINDINGS);
  const ariaKeys = Object.values(AURA_LAB_ARIA_BINDINGS);
  for (const language of ["en", "ru", "tj"]) {
    const copy = AURA_LAB_COPY[language];
    for (const key of [...textKeys, ...ariaKeys]) {
      assert.equal(typeof copy.text[key], "string", language + " missing " + key);
      assert.ok(copy.text[key].trim().length > 0, language + " has empty " + key);
    }
    for (const value of Object.values(copy.status)) assert.ok(value.trim().length > 0, language + " has empty status");
    for (const value of Object.values(copy.gestures)) assert.ok(value.trim().length > 0, language + " has empty gesture");
  }
});
