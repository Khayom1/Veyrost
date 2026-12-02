import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { WIRE_CONNECTIONS, SEQUENCE_DURATION } from "../3d/src/sequence-contract.mjs";
import { getServiceDiagnostics } from "../3d/src/service-diagnostics.mjs";
import { serviceTranslations } from "../3d/src/i18n.mjs";

test("the shared service contract defines seven ordered, immutable cable windows", () => {
  assert.equal(WIRE_CONNECTIONS.length, 7);
  assert.ok(Object.isFrozen(WIRE_CONNECTIONS));
  assert.ok(WIRE_CONNECTIONS.every(Object.isFrozen));
  for (let index = 0; index < WIRE_CONNECTIONS.length; index += 1) {
    assert.equal(WIRE_CONNECTIONS[index].index, index);
    assert.equal(WIRE_CONNECTIONS[index].start, 14 + index * 1.8);
    assert.equal(WIRE_CONNECTIONS[index].duration, 1.1);
  }
});
test("initial diagnostics show seven pending cables and a secured MENU control", () => {
  const result = getServiceDiagnostics(0);
  assert.equal(result.connectedCount, 0);
  assert.equal(result.totalCables, 7);
  assert.equal(result.activeCable, null);
  assert.equal(result.menuState, "secured");
  assert.ok(result.cables.every(cable => cable.status === "pending" && cable.progress === 0));
});
test("cable progress is timeline-aligned and each connector completes independently", () => {
  const start = getServiceDiagnostics(14);
  assert.equal(start.cables[0].status, "connecting");
  assert.equal(start.cables[0].progress, 0);
  assert.equal(start.activeCable, 1);
  const halfway = getServiceDiagnostics(14.55);
  assert.ok(Math.abs(halfway.cables[0].progress - 0.5) < 1e-9);
  assert.equal(halfway.cables[0].status, "connecting");
  assert.equal(halfway.cables[1].status, "pending");
  const firstDone = getServiceDiagnostics(15.1);
  assert.equal(firstDone.cables[0].status, "connected");
  assert.equal(firstDone.cables[0].progress, 1);
  assert.equal(firstDone.connectedCount, 1);
  assert.equal(firstDone.cables[1].status, "pending");
  const allDone = getServiceDiagnostics(26);
  assert.equal(allDone.connectedCount, 7);
  assert.equal(allDone.activeCable, null);
  assert.ok(allDone.cables.every(cable => cable.status === "connected" && cable.progress === 1));
});
test("reduced motion preserves cable state but snaps its visual progress at completion", () => {
  const inProgress = getServiceDiagnostics(14.55, { reducedMotion: true });
  assert.equal(inProgress.cables[0].status, "connecting");
  assert.equal(inProgress.cables[0].progress, 0);
  const complete = getServiceDiagnostics(15.1, { reducedMotion: true });
  assert.equal(complete.cables[0].status, "connected");
  assert.equal(complete.cables[0].progress, 1);
});
test("MENU diagnostics match the repair and reinstallation timeline", () => {
  assert.equal(getServiceDiagnostics(10.99).menuState, "secured");
  assert.equal(getServiceDiagnostics(11).menuState, "under-repair");
  assert.equal(getServiceDiagnostics(30.99).menuState, "under-repair");
  assert.equal(getServiceDiagnostics(31).menuState, "reinstalled");
  assert.equal(getServiceDiagnostics(35).menuState, "verified");
});
test("diagnostics clamp finite time to the actual sequence and reject non-finite input", () => {
  assert.equal(getServiceDiagnostics(-50).time, 0);
  assert.equal(getServiceDiagnostics(500).time, SEQUENCE_DURATION);
  assert.throws(() => getServiceDiagnostics(Number.NaN), TypeError);
  assert.throws(() => getServiceDiagnostics(Number.POSITIVE_INFINITY), TypeError);
});
test("all diagnostics labels are translated in English, Russian and Tajik", () => {
  const keys = ["diagnosticsTitle","wireListLabel","wireLabel","wireProgressLabel","wirePending","wireConnecting","wireConnected","wireSummary","menuLabel","menuSecured","menuUnderRepair","menuReinstalled","menuVerified"];
  for (const language of ["en", "ru", "tj"]) {
    for (const key of keys) assert.ok(serviceTranslations[language][key], language + " is missing " + key);
  }
});
test("standalone page exposes seven accessible diagnostic rows and responsive styles", async () => {
  const html = await readFile(new URL("../3d/index.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../3d/scene.css", import.meta.url), "utf8");
  const main = await readFile(new URL("../3d/src/main.js", import.meta.url), "utf8");
  assert.equal((html.match(/data-wire-index=/g) ?? []).length, 7);
  assert.ok(html.includes('id="diagnostics-panel"'));
  assert.ok(html.includes('data-i18n-aria="wireListLabel"'));
  assert.ok(css.includes(".wire-grid"));
  assert.ok(css.includes("@media (max-width: 760px)"));
  assert.ok(css.includes("@media (max-width: 390px)"));
  assert.ok(main.includes('import { getServiceDiagnostics } from "./service-diagnostics.mjs"'));
  assert.ok(main.includes("updateServiceDiagnostics(state)"));
});
