"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const page = fs.readFileSync("spatial.html", "utf8");
const runtime = fs.readFileSync("spatial-page.mjs", "utf8");

test("spatial workspace is an explicit standalone route with an exit path", () => {
  assert.match(page, /id="spatial-world"/);
  assert.match(page, /href="studio\.html"/);
  assert.match(page, /id="reset-layout"/);
  assert.match(page, /id="aura-toggle"/);
  assert.match(page, /id="service-simulation" href="3d\//);
});

test("spatial route mounts the existing engine without replacing corporate pages", () => {
  assert.match(runtime, /new SpatialWorldController/);
  assert.match(runtime, /\.start\(\)/);
  assert.match(runtime, /world\?\.destroy\(\)/);
});

test("AURA gestures are connected to spatial pointer lifecycle", () => {
  assert.match(runtime, /beginHandPress\(detail\.x, detail\.y\)/);
  assert.match(runtime, /endHandPress\(detail\.x, detail\.y\)/);
  assert.match(runtime, /world\.onHandMove\(x, y\)/);
  assert.match(runtime, /world\.onHandLost\(\)/);
  assert.match(runtime, /setAuraPaused\(true\)/);
  assert.match(runtime, /setAuraPaused\(false\)/);
});

test("camera activation remains explicit and is stopped on route exit", () => {
  assert.match(runtime, /auraButton\.addEventListener\("click"/);
  assert.match(runtime, /aura\.start\(\)/);
  assert.match(runtime, /aura\?\.stop\(\{ notify: false \}\)/);
});

test("Spatial Lab provides a main landmark and focus-revealed keyboard destinations", () => {
  assert.match(page, /<main id="spatial-world"/);
  assert.match(page, /<nav id="spatial-keyboard-nav" class="spatial-keyboard-nav" aria-label="Keyboard navigation for Spatial Lab">/);
  assert.match(page, /href="index\.html"/);
  assert.match(page, /href="projects\.html"/);
  assert.match(page, /href="research\.html"/);
  assert.match(page, /href="matter-lab\.html"/);
  assert.match(page, /href="company\.html"/);
  assert.match(page, /href="contact\.html"/);
  assert.match(page, /\.spatial-keyboard-nav:focus-within/);
});
test("Spatial Lab restores the saved language and binds localized page controls", () => {
  const world = fs.readFileSync("spatial-world.mjs", "utf8");
  assert.match(runtime, /localStorage\?\.getItem\("veyrost-language"\)/);
  assert.match(runtime, /document\.documentElement\.dataset\.language = language/);
  assert.match(page, /id="spatial-title"/);
  assert.match(page, /id="spatial-help"/);
  assert.match(page, /id="exit-3d"/);
  assert.match(world, /setText\("reset-layout", copy\.reset\)/);
  assert.match(world, /setText\("exit-3d", copy\.exit\)/);
  assert.match(world, /copy\.auraOn[\s\S]*copy\.auraOff/);
});

test("manual pause control is wired to both the button and AURA emergency state", () => {
  assert.match(page, /id="simulation-toggle"/);
  assert.match(runtime, /createSpatialPauseControl/);
  assert.match(runtime, /setAuraPaused\(state === "paused"\)/);
  assert.match(runtime, /setAuraPaused\(true\)/);
  assert.match(runtime, /setAuraPaused\(false\)/);
  assert.match(runtime, /pauseControl\?\.destroy\(\)/);
});

test("keyboard navigation labels and accessible name follow EN, RU and TJ language copy", () => {
  const world = fs.readFileSync("spatial-world.mjs", "utf8");
  assert.match(page, /id="spatial-keyboard-nav"/);
  for (const id of ["home", "projects", "ai-systems", "matter", "founder", "contact"]) {
    assert.match(page, new RegExp('id="spatial-nav-' + id + '"'));
  }
  for (const label of [
    "Keyboard navigation for Spatial Lab",
    "Клавиатурная навигация по Spatial Lab",
    "Навигатсия бо клавиатура дар Spatial Lab"
  ]) assert.ok(world.includes(label), "missing localized navigation name: " + label);
  assert.match(world, /keyboardNav\.setAttribute\("aria-label", copy\.navLabel\)/);
  assert.match(world, /Object\.entries\(copy\.nav\)/);
});

test("startup failure and watchdog timeout select localized recovery messages", () => {
  const bootstrap = fs.readFileSync("spatial-bootstrap.mjs", "utf8");
  assert.match(runtime, /showSpatialFallback\(\{ kind: "startup", language \}\)/);
  assert.match(bootstrap, /fallbackKind = timedOutError \? "timeout" : startupFailed \? "startup" : "unavailable"/);
});

test("static route copy is localized before WebGL startup can fail", () => {
  const localization = runtime.indexOf("controller.setLanguage(language)");
  const startup = runtime.indexOf("world = controller.start()");
  assert.ok(localization >= 0, "route must localize static controls before engine startup");
  assert.ok(startup > localization, "WebGL startup must run after static localization");
});

test("device readiness diagnostics initialize before the optional 3D engine import", () => {
  const bootstrap = fs.readFileSync("spatial-bootstrap.mjs", "utf8");
  assert.match(page, /id="spatial-diagnostics-toggle"/);
  assert.match(page, /id="spatial-diagnostics"/);
  assert.match(page, /id="spatial-diagnostics-results"/);
  assert.match(bootstrap, /import \{ mountSpatialDiagnostics \} from "\.\/spatial-diagnostics\.mjs/);
  const diagnostics = bootstrap.indexOf("mountSpatialDiagnostics({ documentRef, windowRef })");
  const engineImport = bootstrap.indexOf("const pagePromise = Promise.resolve().then(loadPage)");
  assert.ok(diagnostics >= 0, "diagnostics must mount during bootstrap");
  assert.ok(engineImport > diagnostics, "diagnostics must be available before Three.js startup");
});

test("device diagnostics panel clears the wrapped action row on narrow screens", () => {
  assert.ok(page.includes("@media(max-width:600px){"));
  assert.ok(page.includes(".spatial-diagnostics{top:max(96px"));
});
