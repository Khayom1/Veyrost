"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const home = fs.readFileSync("index.html", "utf8");
const studio = fs.readFileSync("studio.html", "utf8");
const spatial = fs.readFileSync("spatial.html", "utf8");

test("homepage prioritizes digital products instead of promoting experimental simulations", () => {
  assert.doesNotMatch(home, /feature-service-simulation|INTERACTIVE EXPERIENCES/);
  assert.doesNotMatch(home, /href="(?:3d\/|spatial\.html)"/);
  assert.match(home, /data-service-guide href="services\.html"/);
  assert.match(home, /href="\/products"/);
  assert.doesNotMatch(home, /href="orders\.html#order-form"/);
});

test("the public workspace does not promote the Spatial Lab or service simulation", () => {
  assert.doesNotMatch(studio, /href="(?:spatial\.html|3d\/)"/);
});

test("Spatial Lab keeps its existing controls and adds a separate service route", () => {
  for (const id of ["spatial-diagnostics-toggle", "aura-toggle", "simulation-toggle", "reset-layout", "exit-3d"]) {
    assert.match(spatial, new RegExp('id="' + id + '"'));
  }
  assert.match(spatial, /id="service-simulation" href="3d\//);
});

test("3D service simulation is absent from the public XML sitemap", () => {
  const sitemap = fs.readFileSync("sitemap.xml", "utf8");
  assert.doesNotMatch(sitemap, /<loc>https:\/\/veyrost\.com\/(?:spatial|3d\/)/);
  assert.match(sitemap, /xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/);
});
