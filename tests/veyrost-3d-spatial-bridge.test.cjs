"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const read = file => fs.readFileSync(file, "utf8");
const spatial = read("spatial.html");
const world = read("spatial-world.mjs");
const page = read("spatial-page.mjs");
const crew = read("spatial-service-crew.mjs");
const scene = read("3d/src/scene.js");
const serviceMain = read("3d/src/main.js");
const serviceHtml = read("3d/index.html");
const serviceCss = read("3d/scene.css");
const bridge = read("service-bridge.mjs");
const protectedControl = read("protected-control.mjs");

function methodBody(source, name, nextName) {
  const start = source.indexOf(name);
  assert.notEqual(start, -1, "missing method " + name);
  const end = nextName ? source.indexOf(nextName, start + name.length) : source.length;
  assert.ok(end > start, "missing method boundary after " + name);
  return source.slice(start, end);
}

test("Spatial Lab exposes an accessible same-scene repair dialog and Three.js import map", () => {
  assert.match(spatial, /type="importmap"/);
  assert.match(spatial, /three\/addons\//);
  assert.match(spatial, /id="service-repair-dialog"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(spatial, /id="service-repair-progress"[^>]*max="100"/);
  assert.match(spatial, /id="service-repair-dialogue"[^>]*aria-live="polite"/);
  assert.match(spatial, /id="service-repair-close"/);
  assert.match(spatial, /id="service-repair-status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(spatial, /id="service-repair-frame"/);
});

test("repair starts only for detached controls and loads the rigged crew into the parent renderer", () => {
  const start = methodBody(world, "  async startProtectedRepair() {", "  cancelServiceRepair(");
  assert.match(start, /!this\._hasDetachedProtectedControl\(\)/);
  assert.match(start, /this\.maintenanceLock = true/);
  assert.match(start, /import\("three\/addons\/loaders\/GLTFLoader\.js"\)/);
  assert.match(start, /import\("\.\/3d\/src\/scene\.js\?v=/);
  assert.match(start, /new SpatialServiceCrew\(/);
  assert.match(start, /parentScene: this\.scene/);
  assert.match(start, /createServiceScene\(THREE, loader, notice, options\)/);
  assert.match(start, /new URL\("3d\/assets\//);
  assert.match(start, /this\.serviceCrew\.start\(\)/);
  assert.doesNotMatch(start, /serviceFrame|buildServiceEmbedUrl/);
});

test("panel manipulation is blocked while the same-scene repair transaction holds the maintenance lock", () => {
  assert.match(world, /!this\.running \|\| this\.paused \|\| this\.maintenanceLock \|\| this\.activeDrag/);
  assert.match(world, /this\.maintenanceLock/);
  assert.equal((world.match(/this\._onServiceClose = this\._onServiceClose\.bind\(this\)/g) ?? []).length, 1);
  assert.equal((world.match(/this\._onServiceDialogFocusIn = this\._onServiceDialogFocusIn\.bind\(this\)/g) ?? []).length, 1);
});

test("only a completed robot sequence can enter the protected-control repair transaction", () => {
  const update = methodBody(world, "  _updateServiceCrew(delta) {", "  _completeServiceRepair() {");
  assert.match(update, /snapshot\.state === SERVICE_CREW_STATES\.COMPLETE/);
  assert.match(update, /this\._completeServiceRepair\(\)/);
  const complete = methodBody(world, "  _completeServiceRepair() {", "  async startProtectedRepair() {");
  const repaired = complete.indexOf("this.repairDetachedControls()");
  const stillDetached = complete.indexOf("this._hasDetachedProtectedControl()");
  assert.ok(repaired >= 0 && stillDetached > repaired);
  assert.match(complete, /!repaired \|\| this\._hasDetachedProtectedControl\(\)/);
});

test("cancellation resets the same-scene crew and leaves detached controls unrepaired", () => {
  const cancel = methodBody(world, "  cancelServiceRepair(", "  _onServiceClose()");
  assert.match(cancel, /this\.serviceCrew\?\.cancel\(\)/);
  assert.match(cancel, /this\.serviceSession = null/);
  assert.match(cancel, /this\.maintenanceLock = false/);
  assert.match(cancel, /this\._hasDetachedProtectedControl\(\) \? "block" : "none"/);
  assert.doesNotMatch(cancel, /repairDetachedControls\(/);
  assert.doesNotMatch(world, /serviceFrame/);
});

test("dialog keyboard handling traps focus and restores background inert state", () => {
  assert.match(world, /this\.serviceCloseButton\?\.focus\(\)/);
  assert.match(world, /event\.key === "Escape"/);
  assert.match(world, /event\.key === "Tab"/);
  assert.match(world, /this\.serviceDialog\.contains\(event\.target\)/);
  assert.match(world, /child\.inert = true/);
  assert.match(world, /element\.inert = wasInert/);
});

test("same-scene readiness waits for every rigged asset or an explicit procedural fallback", () => {
  assert.match(world, /SERVICE_CREW_LOAD_TIMEOUT_MS/);
  assert.match(world, /snapshot\?\.ready/);
  assert.match(world, /this\.serviceSession\.ready = true/);
  assert.match(world, /this\.serviceCrew\.update\(delta\)/);
  assert.match(crew, /areServiceAssetsSettled/);
  assert.match(crew, /SERVICE_CREW_ASSET_KEYS/);
  assert.match(crew, /this\.runtime\.sequence\.play\(\)/);
});

test("pause, resume, viewport resize and reduced-motion settings propagate to the service crew", () => {
  const pause = methodBody(world, "  setPaused(paused) {", "  cancelActiveInteraction()");
  assert.match(pause, /this\.serviceCrew\?\.pause\(\)/);
  assert.match(pause, /this\.serviceCrew\?\.resume\(\)/);
  assert.doesNotMatch(pause, /cancelServiceRepair/);
  assert.match(world, /this\.serviceCrew\?\.resize\(width, height\)/);
  assert.match(world, /this\.serviceCrew\?\.setReducedMotion\(next\)/);
  assert.match(world, /this\._updateServiceCrew\(delta\)/);
});

test("repair progress and robot dialogue captions follow the localized time-coded service sequence", () => {
  assert.match(world, /getDialogueCueAtTime\(snapshot\.time, this\.language\)/);
  assert.match(world, /cue\.id !== this\.serviceLastCue/);
  assert.match(world, /speakerAssistant/);
  assert.match(world, /speakerTechnician/);
  assert.match(world, /repairPaused/);
  assert.match(world, /repairFallback/);
  assert.match(world, /this\.serviceDialogProgress\.value/);
  assert.match(spatial, /id="service-repair-progress"/);
  assert.match(spatial, /id="service-repair-dialogue"/);
});

test("same-scene service uses the exact existing vehicle and two rigged robot assets", () => {
  assert.match(scene, /options\.assetBaseUrl/);
  assert.match(scene, /service-vehicle\.glb/);
  assert.match(scene, /robot-technician\.glb/);
  assert.match(scene, /robot-assistant\.glb/);
  assert.match(world, /new URL\("3d\/assets\//);
});

test("the optional standalone service bridge still rejects wrong origin, source, token and target", () => {
  assert.match(bridge, /event\?\.origin !== expected\.origin/);
  assert.match(bridge, /event\?\.source !== expected\.source/);
  assert.match(bridge, /data\.token === expected\.token/);
  assert.match(bridge, /data\.targetId === expected\.targetId/);
  assert.match(bridge, /data\.version === VERSION/);
});

test("standalone embedded mode still starts only after all assets settle", () => {
  assert.match(serviceMain, /readServiceEmbedConfig\(new URLSearchParams\(window\.location\.search\)\)/);
  assert.match(serviceMain, /assetsSettled && !embedAutoStarted/);
  assert.match(serviceMain, /world\.sequence\.play\(\);\s*embedAutoStarted = true/);
  assert.match(serviceMain, /playButton\.hidden = true/);
  assert.match(serviceMain, /resetButton\.hidden = true/);
});

test("standalone completion is sent once and only after the sequence reports completion", () => {
  assert.match(serviceMain, /serviceEmbed\.embedded && state\.completed && !completionNotified/);
  assert.match(serviceMain, /SERVICE_BRIDGE_MESSAGES\.COMPLETE/);
  assert.match(serviceMain, /completionNotified = notifyServiceBridge/);
});

test("standalone startup and runtime failures notify the parent without false completion", () => {
  assert.match(serviceMain, /notifyServiceFailure\("startup"\)/);
  assert.match(serviceMain, /notifyServiceFailure\("runtime"\)/);
  assert.match(serviceMain, /function showRuntimeFailure\(/);
  assert.match(serviceMain, /runtimeFailed = true/);
});

test("standalone pause control resumes a paused sequence and cannot replay completed repair", () => {
  assert.match(serviceMain, /if \(state\.running\) pauseSequence\(\)/);
  assert.match(serviceMain, /else if \(state\.time > 0 && !state\.completed\) resumeSequence\(\)/);
  assert.match(serviceMain, /function pauseSequence\(\)/);
  assert.match(serviceMain, /function resumeSequence\(\)/);
  assert.match(serviceMain, /serviceEmbed\.embedded && world\?\.getSnapshot\(\)\?\.completed/);
  assert.match(serviceMain, /pauseButton\.textContent = state\.running/);
});

test("standalone service retains the two robot models and responsive controls", () => {
  assert.match(serviceMain, /createServiceScene\(THREE, new loaderModule\.GLTFLoader\(\), notice\)/);
  assert.match(serviceHtml, /Two VEYROST technicians/);
  assert.match(serviceCss, /body\.is-embedded \.topbar\{display:none\}/);
  assert.match(serviceCss, /@media\(max-height:560px\)/);
  assert.match(serviceCss, /body\.is-embedded \.controls #play/);
});

test("standalone service skip navigation lands on a focusable control section", () => {
  assert.match(serviceHtml, /href="#service-controls"/);
  assert.match(serviceHtml, /id="service-controls" tabindex="-1"/);
});

test("protected-control repair rollback returns an interrupted transaction to detached", () => {
  assert.match(protectedControl, /cancelRepair\(\)/);
  assert.match(protectedControl, /this\.state = PROTECTED_CONTROL_STATES\.DETACHED/);
  assert.match(world, /records\.some\(record => !record\.body \|\| !record\.depthBody\)/);
  assert.match(world, /for \(const control of started\) control\.cancelRepair\(\)/);
});

test("Spatial Lab reports service lifecycle states in the selected language", () => {
  assert.match(page, /"maintenance-started": "repairing"/);
  assert.match(page, /"service-cancelled": "repairCancelled"/);
  assert.match(page, /"service-failed": "repairFailed"/);
  assert.match(page, /"protected-interface-restored": "repairComplete"/);
});

test("successful repair never restores focus to the now-hidden repair button", () => {
  assert.match(world, /previous\.style\?\.display !== "none"/);
  assert.match(world, /this\.document\.getElementById\("simulation-toggle"\)/);
});

test("repair preflights every detached control before beginning its transaction", () => {
  const repair = methodBody(world, "  repairDetachedControls() {", "  _hasDetachedProtectedControl()");
  const preflight = repair.indexOf("records.some(record => !record.body || !record.depthBody)");
  const begin = repair.indexOf("record.control.beginRepair()");
  const physics = repair.indexOf("this.physics.repair(record.id)");
  const commit = repair.indexOf("record.control.completeRepair()");
  assert.ok(preflight >= 0 && begin > preflight && physics > begin && commit > physics);
  assert.match(repair, /for \(const control of started\) control\.cancelRepair\(\)/);
});
