"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const projectStatus = fs.readFileSync("scripts/project-status.mjs", "utf8");
const report = fs.readFileSync("PROJECT-STATUS.md", "utf8");
const threeDReadme = fs.readFileSync("3d/README.md", "utf8");

test("the published status total matches every unique source-evidence criterion", () => {
  const ids = projectStatus.split("\n")
    .map(line => line.trim())
    .filter(line => line.startsWith('["'))
    .map(line => line.slice(2).split('"')[0])
    .filter(id => /^[A-Z0-9]+-[0-9]{2}$/.test(id));
  assert.equal(ids.length, 123);
  assert.equal(new Set(ids).size, 123);
  assert.ok(report.includes("**117 / 123**"));
});
test("project evidence inventory contains thirteen unique 3D simulation criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(SIM-\d{2})"/g)].map(match => match[1]);
  assert.equal(ids.length, 13);
  assert.equal(new Set(ids).size, 13);
  assert.deepEqual(ids, Array.from({ length: 13 }, (_, index) => "SIM-" + String(index + 1).padStart(2, "0")));
});

test("cable evidence criteria follow the shared seven-connector timing contract", () => {
  assert.match(projectStatus, /CREW-06[^\\n]*WIRE_CONNECTIONS/);
  assert.match(projectStatus, /SIM-03[^\\n]*WIRE_CONNECTIONS/);
});

test("Spatial Lab same-scene service integration has ten independently auditable criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(SRI-\d{2})"/g)].map(match => match[1]);
  assert.equal(ids.length, 10);
  assert.equal(new Set(ids).size, 10);
  assert.deepEqual(ids, Array.from({ length: 10 }, (_, index) => "SRI-" + String(index + 1).padStart(2, "0")));
  assert.match(report, /Spatial Lab same-scene service integration\s*\|\s*10\s*\|\s*10/);
});

test("same-scene service crew has seven implemented criteria and one physical acceptance gate", () => {
  const ids = [...projectStatus.matchAll(/\["(CREW-\d{2})"/g)].map(match => match[1]);
  assert.equal(ids.length, 8);
  assert.equal(new Set(ids).size, 8);
  assert.deepEqual(ids, Array.from({ length: 8 }, (_, index) => "CREW-" + String(index + 1).padStart(2, "0")));
  assert.match(report, /Same-scene Spatial Lab Service Crew\s*\|\s*7\s*\|\s*8/);
  assert.match(report, /physical Android, tablet and desktop acceptance/i);
});

test("dialogue and spatial audio has five independently auditable source criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(AUD-\d{2})"/g)].map(match => match[1]);
  assert.deepEqual(ids, ["AUD-01", "AUD-02", "AUD-03", "AUD-04", "AUD-05"]);
  assert.match(report, /Dialogue and spatial audio\s*\|\s*5\s*\|\s*5/);
  assert.match(report, /117 \/ 123/);
  assert.match(report, /HRTF/);
  assert.match(report, /Tajik.*tg/);
});

test("project status distinguishes the same-scene integration from the optional standalone bridge", () => {
  assert.match(report, /3D Service Simulation\s*\|\s*13\s*\|\s*13/);
  assert.match(report, /Spatial Lab same-scene service integration\s*\|\s*10\s*\|\s*10/);
  assert.match(report, /Same-scene Spatial Lab Service Crew\s*\|\s*7\s*\|\s*8/);
  assert.match(report, /117 \/ 123/);
  assert.match(report, /mounts the existing service scene directly into the Spatial Lab's current Three[.]js scene graph and WebGL renderer/);
  assert.match(report, /optional versioned same-origin message bridge/);
  assert.doesNotMatch(report, /same-origin iframe dialog/);
});

test("standalone 3D documentation no longer describes Spatial Lab as an iframe embed", () => {
  assert.match(threeDReadme, /Spatial Lab imports the shared scene factory/);
  assert.match(threeDReadme, /does not embed this page in an iframe/);
  assert.match(threeDReadme, /optional message bridge remains available for other hosts/);
  assert.doesNotMatch(threeDReadme, /separate iframe renderer rather than sharing the Spatial Lab canvas/);
});

test("full regression evidence is owned by site validation, not specialist AURA checks", () => {
  const siteWorkflow = fs.readFileSync(".github/workflows/site-validation.yml", "utf8");
  const auraWorkflow = fs.readFileSync(".github/workflows/aura-engine-tests.yml", "utf8");
  const fullSuite = "node --test tests/*.test.cjs tests/*.test.mjs";
  assert.ok(siteWorkflow.includes(fullSuite));
  assert.ok(!auraWorkflow.includes(fullSuite));
  assert.ok(auraWorkflow.includes("tests/aura-engine.test.cjs"));
});
