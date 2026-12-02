"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const projectStatus = fs.readFileSync("scripts/project-status.mjs", "utf8");
const report = fs.readFileSync("PROJECT-STATUS.md", "utf8");

test("project evidence inventory contains eleven unique 3D simulation criteria", () => {
  const ids = [...projectStatus.matchAll(/\["(SIM-\d{2})"/g)].map(match => match[1]);
  assert.equal(ids.length, 11);
  assert.equal(new Set(ids).size, 11);
  assert.deepEqual(ids, Array.from({ length: 11 }, (_, index) => "SIM-" + String(index + 1).padStart(2, "0")));
});

test("project status distinguishes the standalone simulation from Spatial Lab integration", () => {
  assert.match(report, /3D Service Simulation\s*\|\s*11\s*\|\s*11/);
  assert.match(report, /not integrated into the Spatial Lab protected-control lifecycle/);
  assert.match(report, /93 \/ 111/);
});
