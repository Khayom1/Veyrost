"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const main = fs.readFileSync("3d/src/main.js", "utf8");
const scene = fs.readFileSync("3d/src/scene.js", "utf8");
const quality = fs.readFileSync("3d/src/quality.mjs", "utf8");
const assetLoader = fs.readFileSync("3d/src/asset-loader.mjs", "utf8");

test("runtime loads Three.js lazily and exposes a graceful startup failure", () => {
  assert.match(main, /import\("three"\)/);
  assert.match(main, /import\("three\/addons\/loaders\/GLTFLoader\.js"\)/);
  assert.match(main, /showStartupFailure/);
  assert.match(main, /webglError/);
});

test("renderer pauses when the page is hidden and handles context loss and recovery", () => {
  assert.match(main, /document\.addEventListener\("visibilitychange", handleVisibilityChange\)/);
  assert.match(main, /webglcontextlost/);
  assert.match(main, /webglcontextrestored/);
  assert.match(main, /world\?\.sequence\.pause\(\)/);
});

test("runtime disposes scene, renderer and resize observers on page exit", () => {
  assert.match(main, /function disposeRuntime\(\)/);
  assert.match(main, /resizeObserver\?\.disconnect\(\)/);
  assert.match(main, /world\?\.dispose\(\)/);
  assert.match(main, /renderer\?\.dispose\(\)/);
});

test("asset loading is abortable, size-bounded and keeps procedural fallbacks", () => {
  assert.match(scene, /new AbortController\(\)/);
  assert.match(assetLoader, /MAX_ASSET_BYTES/);
  assert.match(assetLoader, /ASSET_LOAD_TIMEOUT_MS/);
  assert.match(assetLoader, /controller\.abort\(\)/);
  assert.match(assetLoader, /readBoundedStream/);
  assert.match(scene, /assetControllers\.add\(controller\)/);
  assert.match(scene, /assetStates/);
  assert.match(scene, /procedural fallback/);
});

test("simulation has reduced-motion behavior and no camera permission request", () => {
  assert.match(main, /prefers-reduced-motion/);
  assert.match(scene, /function setReducedMotion/);
  assert.doesNotMatch(main + scene, /getUserMedia/);
});

test("automatic quality changes only after complete frame-time windows", () => {
  assert.match(quality, /windowSize = 30/);
  assert.match(quality, /slowWindows >= 2/);
  assert.match(quality, /fastWindows >= 4/);
});

test("asset readiness gates playback and compressed requests have a bounded timeout", () => {
  assert.match(main, /summarizeAssetStates/);
  assert.match(main, /playButton\.disabled = state\.running \|\| !assetsSettled/);
  assert.match(assetLoader, /ASSET_LOAD_TIMEOUT_MS = 12_000/);
  assert.match(assetLoader, /setTimeout\(/);
  assert.match(assetLoader, /baseUrl \+ filename/);
  assert.doesNotMatch(scene, /loader\.load\(/);
});


test("raw and gzip transports share independent timeouts and byte guards", () => {
  assert.match(assetLoader, /fetchBytes\(baseUrl \+ filename \+ "\.gz"/);
  assert.match(assetLoader, /fetchBytes\(baseUrl \+ filename,/);
  assert.match(assetLoader, /readBoundedResponse/);
  assert.match(assetLoader, /decoded asset/);
  assert.match(scene, /controller\.abort\(\)/);
});
