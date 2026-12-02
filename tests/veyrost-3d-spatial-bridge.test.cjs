"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const read = file => fs.readFileSync(file, "utf8");
const spatial = read("spatial.html");
const world = read("spatial-world.mjs");
const page = read("spatial-page.mjs");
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

test("Spatial Lab exposes an accessible, same-origin sandboxed repair dialog", () => {
  assert.match(spatial, /id="service-repair-dialog"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(spatial, /id="service-repair-frame"[^>]*sandbox="allow-scripts allow-same-origin"/);
  assert.match(spatial, /referrerpolicy="same-origin"/);
  assert.match(spatial, /id="service-repair-close"/);
  assert.match(spatial, /id="service-repair-status"[^>]*aria-live="polite"/);
});

test("repair can start only for detached controls and creates a scoped iframe session", () => {
  const start = methodBody(world, "  startProtectedRepair() {", "  _onServiceMessage(event) {");
  assert.match(start, /!this\._hasDetachedProtectedControl\(\)/);
  assert.match(start, /this\._createServiceToken\(\)/);
  assert.match(start, /buildServiceEmbedUrl\(/);
  assert.match(start, /this\.maintenanceLock = true/);
  assert.match(start, /this\.serviceFrame\.src = url/);
});

test("panel manipulation is blocked while the robot repair session holds the maintenance lock", () => {
  assert.match(world, /!this\.running \|\| this\.paused \|\| this\.maintenanceLock \|\| this\.activeDrag/);
  assert.match(world, /this\.cancelServiceRepair\(\{ reason: "cancelled" \}\)/);
});

test("parent restores protected controls only after validating the iframe completion message", () => {
  const handler = methodBody(world, "  _onServiceMessage(event) {", "  cancelServiceRepair(");
  const trusted = handler.indexOf("isTrustedServiceBridgeMessage");
  const restore = handler.indexOf("this.repairDetachedControls()");
  assert.ok(trusted >= 0 && restore > trusted);
  assert.match(handler, /event\.data\.type === SERVICE_BRIDGE_MESSAGES\.FAILED/);
  assert.match(handler, /this\._hasDetachedProtectedControl\(\)/);
});

test("closing or failing the iframe leaves detached controls unrepaired", () => {
  const cancel = methodBody(world, "  cancelServiceRepair(", "  _onServiceClose()");
  assert.match(cancel, /this\.serviceSession = null/);
  assert.match(cancel, /this\.maintenanceLock = false/);
  assert.match(cancel, /this\._hasDetachedProtectedControl\(\) \? "block" : "none"/);
  assert.doesNotMatch(cancel, /repairDetachedControls\(/);
  assert.match(world, /this\.serviceFrame\.src = "about:blank"/);
});

test("dialog keyboard handling, focus containment and background inert state are present", () => {
  assert.match(world, /this\.serviceCloseButton\.focus\(\)/);
  assert.match(world, /event\.key === "Escape"/);
  assert.match(world, /event\.key !== "Tab"/);
  assert.match(world, /this\.serviceDialog\.contains\(event\.target\)/);
  assert.match(world, /child\.inert = true/);
  assert.match(world, /element\.inert = wasInert/);
});

test("service bridge rejects messages from the wrong origin, iframe, token or target", () => {
  assert.match(bridge, /event\?\.origin !== expected\.origin/);
  assert.match(bridge, /event\?\.source !== expected\.source/);
  assert.match(bridge, /data\.token === expected\.token/);
  assert.match(bridge, /data\.targetId === expected\.targetId/);
  assert.match(bridge, /data\.version === VERSION/);
});

test("embedded mode reads the explicit session and starts only after all assets settle", () => {
  assert.match(serviceMain, /readServiceEmbedConfig\(new URLSearchParams\(window\.location\.search\)\)/);
  assert.match(serviceMain, /assetsSettled && !embedAutoStarted/);
  assert.match(serviceMain, /world\.sequence\.play\(\);\s*embedAutoStarted = true/);
  assert.match(serviceMain, /playButton\.hidden = true/);
  assert.match(serviceMain, /resetButton\.hidden = true/);
});

test("completion is sent once and only after the service sequence reports completion", () => {
  assert.match(serviceMain, /serviceEmbed\.embedded && state\.completed && !completionNotified/);
  assert.match(serviceMain, /SERVICE_BRIDGE_MESSAGES\.COMPLETE/);
  assert.match(serviceMain, /completionNotified = notifyServiceBridge/);
});

test("startup and runtime failures notify the parent without falsely restoring controls", () => {
  assert.match(serviceMain, /notifyServiceFailure\("startup"\)/);
  assert.match(serviceMain, /notifyServiceFailure\("runtime"\)/);
  assert.match(serviceMain, /function showRuntimeFailure\(/);
  assert.match(serviceMain, /runtimeFailed = true/);
});

test("embedded pause control can resume a paused sequence and cannot replay a completed repair", () => {
  assert.match(serviceMain, /if \(state\.running\) pauseSequence\(\)/);
  assert.match(serviceMain, /else if \(state\.time > 0 && !state\.completed\) resumeSequence\(\)/);
  assert.match(serviceMain, /function pauseSequence\(\)/);
  assert.match(serviceMain, /function resumeSequence\(\)/);
  assert.match(serviceMain, /serviceEmbed\.embedded && world\?\.getSnapshot\(\)\?\.completed/);
  assert.match(serviceMain, /pauseButton\.textContent = state\.running/);
});

test("embedded mode keeps the two robot service scene and adapts controls for small screens", () => {
  assert.match(serviceMain, /createServiceScene\(THREE, new loaderModule\.GLTFLoader\(\), notice\)/);
  assert.match(serviceHtml, /Two VEYROST technicians/);
  assert.match(serviceCss, /body\.is-embedded \.topbar\{display:none\}/);
  assert.match(serviceCss, /@media\(max-height:560px\)/);
  assert.match(serviceCss, /body\.is-embedded \.controls #play/);
});

test("skip navigation lands on a focusable service control section", () => {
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


test("the parent waits for a trusted READY handshake and bounds bootstrap waiting", () => {
  assert.match(world, /ready: false/);
  assert.match(world, /}, 30000\)/);
  assert.match(world, /event\.data\.type === SERVICE_BRIDGE_MESSAGES\.READY/);
  assert.match(world, /session\.ready = true/);
  assert.match(world, /clearTimeout\(this\.serviceTimer\)/);
  assert.match(world, /if \(!session\.ready \|\| event\.data\.type !== SERVICE_BRIDGE_MESSAGES\.COMPLETE\) return/);
});


test("protected repair preflights every detached control before beginning the transaction", () => {
  const repair = methodBody(world, "  repairDetachedControls() {", "  _hasDetachedProtectedControl()");
  const preflight = repair.indexOf("records.some(record => !record.body || !record.depthBody)");
  const begin = repair.indexOf("record.control.beginRepair()");
  const physics = repair.indexOf("this.physics.repair(record.id)");
  const commit = repair.indexOf("record.control.completeRepair()");
  assert.ok(preflight >= 0 && begin > preflight && physics > begin && commit > physics);
  assert.match(repair, /for \(const control of started\) control\.cancelRepair\(\)/);
});


test("parent distinguishes iframe readiness from the actual robot repair sequence start", () => {
  assert.match(world, /SERVICE_BRIDGE_MESSAGES\.READY[\s\S]*SERVICE_BRIDGE_MESSAGES\.STARTED/);
  assert.match(world, /repairReady: "SERVICE CREW READY — PREPARING ASSETS"/);
  assert.match(world, /repairSequenceRunning: "ROBOT REPAIR SEQUENCE RUNNING"/);
  assert.match(serviceMain, /SERVICE_BRIDGE_MESSAGES\.STARTED/);
  assert.match(serviceMain, /startNotified = notifyServiceBridge/);
  assert.match(serviceMain, /if \(serviceEmbed\.embedded && state\.running && !startNotified\)\s*\{\s*startNotified = notifyServiceBridge\(SERVICE_BRIDGE_MESSAGES\.STARTED\);\s*\}/);
  assert.match(serviceMain, /if \(serviceEmbed\.embedded\) notifyServiceBridge\(SERVICE_BRIDGE_MESSAGES\.READY\);\s*refreshUi\(\)/);
});
