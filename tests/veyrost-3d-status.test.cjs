"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const projectStatus = fs.readFileSync("scripts/project-status.mjs", "utf8");
const report = fs.readFileSync("PROJECT-STATUS.md", "utf8");

test("project evidence inventory contains thirteen unique 3D simulation criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(SIM-\d{2})"/g)].map(match => match[1]);
  assert.equal(ids.length, 13);
  assert.equal(new Set(ids).size, 13);
  assert.deepEqual(ids, Array.from({ length: 13 }, (_, index) => "SIM-" + String(index + 1).padStart(2, "0")));
});

test("Spatial Lab service bridge has nine independently auditable integration criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(SRI-\d{2})"/g)].map(match => match[1]);
  assert.equal(ids.length, 9);
  assert.equal(new Set(ids).size, 9);
  assert.deepEqual(ids, Array.from({ length: 9 }, (_, index) => "SRI-" + String(index + 1).padStart(2, "0")));
});

test("dialogue and spatial audio has five independently auditable source criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(AUD-\d{2})"/g)].map(match => match[1]);
  assert.deepEqual(ids, ["AUD-01", "AUD-02", "AUD-03", "AUD-04", "AUD-05"]);
  assert.match(report, /Dialogue and spatial audio\s*\|\s*5\s*\|\s*5/);
  assert.match(report, /109 \/ 122/);
  assert.match(report, /HRTF/);
  assert.match(report, /Tajik.*tg/);
});

test("project status distinguishes route-level repair integration from same-scene crew work", () => {
  assert.match(report, /3D Service Simulation\s*\|\s*13\s*\|\s*13/);
  assert.match(report, /Spatial Lab service bridge integration\s*\|\s*9\s*\|\s*9/);
  assert.match(report, /Same-scene Spatial Lab Service Crew\s*\|\s*0\s*\|\s*8/);
  assert.match(report, /109 \/ 122/);
  assert.match(report, /same-origin iframe/);
});
