"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("3d/index.html", "utf8");
const css = fs.readFileSync("3d/scene.css", "utf8");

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
