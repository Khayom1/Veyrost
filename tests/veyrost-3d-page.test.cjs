"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("3d/index.html", "utf8");
const css = fs.readFileSync("3d/scene.css", "utf8");
const main = fs.readFileSync("3d/src/main.js", "utf8");

test("3D service route is canonical, discoverable and independent of the Spatial Lab", () => {
  assert.match(html, /rel="canonical" href="https:\/\/veyrost\.is-a\.dev\/3d\//);
  assert.match(html, /href="\.\.\/spatial\.html"/);
  assert.match(html, /href="\.\.\/index\.html"/);
  assert.match(html, /src="\.\/src\/main\.js(?:\?v=[^"]+)?"/);
  assert.match(html, /three@0\.180\.0/);
});

test("scene has a text alternative and a keyboard skip path", () => {
  assert.match(html, /class="skip-link" href="#service-controls"/);
  assert.match(html, /<canvas id="scene" role="img" aria-label=/);
  assert.match(html, /class="sr-only" data-i18n="description"/);
  assert.match(html, /id="state" role="status" aria-live="polite"/);
});

test("all playback, quality and motion controls have native accessible semantics", () => {
  for (const id of ["play", "pause", "reset", "quality", "reduced-motion", "progress"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /<label class="quality-control" for="quality">/);
  assert.match(html, /<label class="motion-control" for="reduced-motion">/);
  assert.match(html, /<progress id="progress" max="100"/);
});

test("responsive controls preserve touch targets and visible keyboard focus", () => {
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("skip link, route landmarks and navigation names are localized", () => {
  assert.match(html, /class="skip-link"[^>]*data-i18n="skipControls"/);
  assert.match(html, /class="brand"[^>]*data-i18n-aria="homeAria"/);
  assert.match(html, /class="route-links"[^>]*data-i18n-aria="relatedPages"/);
  assert.match(html, /class="eyebrow" data-i18n="eyebrow"/);
  assert.match(html, /id="service-controls"[^>]*data-i18n-aria="controlsLabel"/);
});

test("Three.js import map is valid JSON and pins one consistent release", () => {
  const match = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(match, "import map must be present");
  const map = JSON.parse(match[1]);
  assert.match(map.imports.three, /three@0\.180\.0\/build\/three\.module\.js$/);
  assert.match(map.imports["three/addons/"], /three@0\.180\.0\/examples\/jsm\/$/);
});

test("standalone service route exposes an accessible EN/RU/TJ language selector", () => {
  assert.match(html, /class="service-language-switch" role="group"[^>]*data-i18n-aria="languageLabel"/);
  for (const language of ["en", "ru", "tj"]) {
    assert.match(html, new RegExp('data-service-language="' + language + '"'));
  }
  assert.match(main, /normalizeServiceLanguage\(requestedLanguage\)/);
  assert.match(main, /storageWrite\("veyrost-language", language\)/);
  assert.match(main, /document\.documentElement\.lang = language === "tj" \? "tg" : language/);
  assert.match(main, /getDialogueCueAtTime\(state\.time, language\)/);
});

test("short and landscape viewports keep the complete service overlay scroll-reachable", () => {
  assert.match(css, /min-height:\s*min\(360px,\s*100dvh\)/);
  assert.match(css, /@media\s*\(max-height:\s*680px\)/);
  const shortViewport = css.match(/@media\s*\(max-height:\s*680px\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(shortViewport, "short-height media query must exist");
  assert.match(shortViewport[1], /overflow-y:\s*auto/);
  assert.match(shortViewport[1], /overscroll-behavior:\s*contain/);
  assert.match(shortViewport[1], /touch-action:\s*pan-y pinch-zoom/);
  assert.match(shortViewport[1], /pointer-events:\s*auto/);
  assert.match(shortViewport[1], /justify-content:\s*flex-start/);
  assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.route-links a\s*\{\s*min-height:\s*44px/);
  assert.match(css, /\.service-language-switch button\s*\{[\s\S]*?min-width:\s*44px;[\s\S]*?min-height:\s*44px;/);
});


test("robot transcript is localized, native, keyboard accessible and independently scrollable", () => {
  assert.match(html, /<details class="transcript-panel" id="transcript-panel">/);
  assert.match(html, /<span data-i18n="transcriptTitle">ROBOT DIALOGUE TRANSCRIPT<\/span>/);
  assert.match(html, /<p class="transcript-hint" data-i18n="transcriptHint">/);
  assert.match(html, /<ol class="transcript-list" id="dialogue-transcript" data-i18n-aria="transcriptLabel"><\/ol>/);
  assert.match(main, /getDialogueScript\(language\)/);
  assert.match(main, /getActiveDialogueCue\(state, language\)/);
  assert.match(main, /setAttribute\("aria-current", "step"\)/);
  assert.match(main, /removeAttribute\("aria-current"\)/);
  assert.match(main, /dialogue\.textContent = cue\.text/);
  assert.doesNotMatch(main, /transcriptList\.innerHTML/);
  assert.doesNotMatch(main, /scrollIntoView/);
  assert.match(css, /\.transcript-panel summary[\s\S]*?min-height:\s*44px/);
  assert.match(css, /\.transcript-panel summary:focus-visible/);
  assert.match(css, /\.transcript-list[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.transcript-entry\[aria-current="step"\]/);
});
