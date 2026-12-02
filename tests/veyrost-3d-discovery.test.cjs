"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const home = fs.readFileSync("index.html", "utf8");
const studio = fs.readFileSync("studio.html", "utf8");
const spatial = fs.readFileSync("spatial.html", "utf8");

test("homepage presents the service simulation as a distinct engineering system", () => {
  assert.match(home, /feature-service-simulation/);
  assert.match(home, /Two technicians\. Seven cable connections/);
  assert.match(home, /href="3d\/">OPEN 3D SERVICE SIMULATION/);
});

test("Workspace links to both the Spatial Lab and the service simulation", () => {
  assert.match(studio, /href="spatial\.html">OPEN 3D SPATIAL LAB/);
  assert.match(studio, /href="3d\/">OPEN SERVICE SIMULATION/);
});

test("Spatial Lab keeps its existing controls and adds a separate service route", () => {
  for (const id of ["spatial-diagnostics-toggle", "aura-toggle", "simulation-toggle", "reset-layout", "exit-3d"]) {
    assert.match(spatial, new RegExp('id="' + id + '"'));
  }
  assert.match(spatial, /id="service-simulation" href="3d\//);
});

test("3D service simulation is included in the canonical XML sitemap", () => {
  const sitemap = fs.readFileSync("sitemap.xml", "utf8");
  assert.match(sitemap, /<loc>https:\/\/veyrost\.is-a\.dev\/3d\//);
  assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/);
});
