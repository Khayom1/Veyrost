"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("spatial-world.mjs", "utf8");

test("spatial renderer is pinned to Three.js r187", () => {
  assert.match(source, /three@0\.187\.0\/build\/three\.module\.js/);
});

test("3D runtime uses a WebGL renderer and responsive perspective camera", () => {
  assert.match(source, /new THREE\.WebGLRenderer/);
  assert.match(source, /new THREE\.PerspectiveCamera/);
  assert.match(source, /camera\.fov/);
  assert.match(source, /userData\.depth/);
  assert.match(source, /ResizeObserver/);
});

test("3D panels use lit physical materials and point lighting", () => {
  assert.match(source, /new THREE\.MeshPhysicalMaterial/);
  assert.match(source, /new THREE\.PointLight/);
});

test("3D panels are backed by Matter Engine collision physics", () => {
  assert.match(source, /new Matter\.MatterWorld/);
  assert.match(source, /this\.physics\.step\(delta\)/);
  assert.match(source, /body\.compression/);
});

test("raycasting connects mouse, touch and AURA hand input", () => {
  assert.match(source, /new THREE\.Raycaster/);
  assert.match(source, /beginHandPress\(x, y\)/);
  assert.match(source, /endHandPress\(x, y\)/);
  assert.match(source, /onHandMove\(x, y\)/);
  assert.match(source, /onHandLost\(\)/);
});

test("3D renderer caps pixel ratio for mobile performance", () => {
  assert.match(source, /setPixelRatio\(Math\.min/);
  assert.match(source, /width < 680 \? 1\.2 : 1\.5/);
});

test("render loop and GPU resources are disposed", () => {
  assert.match(source, /setAnimationLoop\(null\)/);
  assert.match(source, /renderer\?\.dispose/);
  assert.match(source, /geometry\?\.dispose/);
});

test("selected panels expose depth slider and accessible step buttons", () => {
  assert.match(source, /_buildDepthControl\(\)/);
  assert.match(source, /type = "range"/);
  assert.match(source, /setAttribute\("aria-label", "Selected panel depth"\)/);
  assert.match(source, /adjustSelectedDepth\(-0\.05, true\)/);
  assert.match(source, /adjustSelectedDepth\(0\.05, true\)/);
});

test("mouse wheel adjusts selected panel depth with fine-control modifier", () => {
  assert.match(source, /addEventListener\("wheel", this\._wheel, \{ passive: false \}\)/);
  assert.match(source, /event\.preventDefault\(\)/);
  assert.match(source, /event\.shiftKey \? 0\.01 : 0\.035/);
  assert.match(source, /setPanelDepth\(id, body\.z \+ direction \* fine, true\)/);
});

test("depth manipulation is bounded and anchored controls cannot move", () => {
  assert.match(source, /if \(!body \|\| body\.anchored \|\| !Number\.isFinite/);
  assert.match(source, /Math\.max\(-1\.25, Math\.min\(1\.25/);
});

test("custom depth is serialized and restored with legacy layout compatibility", () => {
  assert.match(source, /z: Number\(\(depthBody\?\.z \?\? 0\)\.toFixed\(4\)\)/);
  assert.match(source, /if \(depthBody && Number\.isFinite\(item\.z\)\) depthBody\.z = item\.z/);
  assert.match(source, /this\.depthControl\?\.remove\(\)/);
});

test("depth HUD stays clear of repair action and AURA pinches bypass its canvas raycast", () => {
  assert.match(source, /repairButton\?\.style\.display === "block"[\s\S]*max\(132px, env\(safe-area-inset-bottom\)\)/);
  assert.match(source, /elementFromPoint[\s\S]*spatial-depth-control[\s\S]*spatial-repair-control/);
});

test("AURA emergency pause freezes physics and simulation time while rendering remains active", () => {
  const animateStart = source.indexOf("  _animate() {");
  const stepStart = source.indexOf("  _stepSimulation(delta, elapsed) {", animateStart);
  const languageStart = source.indexOf("  setLanguage(language) {", stepStart);
  assert.ok(animateStart >= 0 && stepStart > animateStart && languageStart > stepStart);

  const animate = source.slice(animateStart, stepStart);
  const step = source.slice(stepStart, languageStart);
  assert.match(animate, /advanceSpatialTime\(this\.simulationElapsed, delta, this\.paused \|\| this\.reducedMotion\)/);
  assert.match(animate, /if \(!this\.paused\) this\._stepSimulation\(delta, this\.simulationElapsed\)/);
  assert.match(animate, /this\.renderer\.render\(this\.scene, this\.camera\)/);
  assert.match(step, /this\.physics\.step\(delta\)/);
  assert.match(source, /setPaused\(paused\)[\s\S]*this\.paused = Boolean\(paused\)/);
});

test("Spatial Lab honors system motion settings and an explicit full-motion override", () => {
  assert.match(source, /applyMotionPreference\(this\.window\)/);
  assert.match(source, /isReducedMotion\(this\.window\)/);
  assert.match(source, /veyrost:motionpreferencechange/);
  assert.match(source, /this\.paused \|\| this\.reducedMotion/);
  assert.match(source, /if \(!this\.reducedMotion\)[\s\S]*this\.core\.rotation/);
  assert.match(source, /removeEventListener\("change", this\._onMotionPreferenceChange\)/);
  assert.match(source, /removeEventListener\("veyrost:motionpreferencechange", this\._onMotionPreferenceChange\)/);
});

test("Spatial Lab measures the rendered viewport and follows mobile browser viewport changes", () => {
  assert.match(source, /_getViewportSize\(\)/);
  assert.match(source, /getBoundingClientRect/);
  assert.match(source, /visualViewport\?\.addEventListener\("resize"/);
  assert.match(source, /visualViewport\?\.addEventListener\("scroll"/);
  assert.match(source, /visualViewport\?\.removeEventListener\("resize"/);
});

test("default spatial panels are recomputed after orientation and viewport changes", () => {
  assert.match(source, /const useDefaultLayout = !this\.hasCustomLayout/);
  assert.match(source, /body\.x = definition\.x/);
  assert.match(source, /body\.y = definition\.y/);
});


test("Spatial Lab mounts the service crew into the existing Three.js scene graph", () => {
  assert.match(source, /SpatialServiceCrew/);
  assert.match(source, /parentScene: this\.scene/);
  assert.match(source, /createServiceScene\(THREE, loader, notice, options\)/);
  assert.doesNotMatch(source, /serviceFrame/);
});

test("Spatial Lab captions use the same time-coded robot dialogue as the standalone scene", () => {
  assert.match(source, /getDialogueCueAtTime\(snapshot\.time, this\.language\)/);
  assert.match(source, /cue\.id !== this\.serviceLastCue/);
  assert.match(source, /this\.serviceLastCue = null/);
  assert.match(source, /robot-dialogue2/);
});

test("service sequence advances only inside the existing simulation step", () => {
  const stepStart = source.indexOf("  _stepSimulation(delta, elapsed) {");
  const languageStart = source.indexOf("  setLanguage(language) {", stepStart);
  assert.ok(stepStart >= 0 && languageStart > stepStart);
  assert.match(source.slice(stepStart, languageStart), /this\._updateServiceCrew\(delta\)/);
});

test("service crew lifecycle is disposed before the parent renderer releases its scene", () => {
  const destroyStart = source.indexOf("  destroy() {");
  const destroyEnd = source.indexOf("this.renderer?.dispose()", destroyStart);
  assert.ok(destroyStart >= 0 && destroyEnd > destroyStart);
  const destroy = source.slice(destroyStart, destroyEnd);
  assert.match(destroy, /this\.serviceCrew\?\.dispose\(\)/);
  assert.match(destroy, /this\.serviceCrew = null/);
});
