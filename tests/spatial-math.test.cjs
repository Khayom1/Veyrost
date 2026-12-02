"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const apiPromise = import("../spatial-math.mjs");

test("screen and world coordinate conversion are inverse operations", async () => {
  const { screenToWorld, worldToScreen } = await apiPromise;
  const point = { x: 713, y: 248 };
  const world = screenToWorld(point.x, point.y, 1440, 900);
  const screen = worldToScreen(world.x, world.y, 1440, 900);
  assert.ok(Math.abs(screen.x - point.x) < 1e-9);
  assert.ok(Math.abs(screen.y - point.y) < 1e-9);
});

test("viewport center maps to the spatial origin", async () => {
  const { screenToWorld, worldToScreen } = await apiPromise;
  assert.deepEqual(screenToWorld(200, 400, 400, 800), { x: 0, y: 0 });
  assert.deepEqual(worldToScreen(0, 0, 400, 800), { x: 200, y: 400 });
});

test("compact layout uses six panels in two columns", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(390, 844);
  assert.equal(layout.compact, true);
  assert.equal(layout.panels.length, 6);
  assert.equal(layout.panels[0].centerY, layout.panels[1].centerY);
  assert.notEqual(layout.panels[0].centerX, layout.panels[1].centerX);
});

test("desktop layout uses six panels in three columns", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(1440, 900);
  assert.equal(layout.compact, false);
  assert.equal(layout.panels.length, 6);
  assert.ok(layout.panels[0].centerX < layout.panels[1].centerX);
  assert.ok(layout.panels[1].centerX < layout.panels[2].centerX);
});

test("all panels have unique stable IDs and valid navigation targets", async () => {
  const { SPATIAL_PANELS } = await apiPromise;
  assert.equal(new Set(SPATIAL_PANELS.map(panel => panel.id)).size, 6);
  for (const panel of SPATIAL_PANELS) {
    assert.ok(panel.title.length > 0);
    assert.ok(panel.target.startsWith("#") || panel.target.endsWith(".html"));
  }
});

test("compact panel bounds remain inside a narrow mobile viewport", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(320, 720);
  for (const panel of layout.panels) {
    assert.ok(panel.x >= 0);
    assert.ok(panel.x + panel.width <= 320);
  }
});

test("saved spatial layouts reject invalid records and unknown panel IDs", async () => {
  const { validateSavedLayout } = await apiPromise;
  assert.deepEqual(validateSavedLayout({ version: 1, panels: [
    { id: "home", x: 0.2, y: 0.3 },
    { id: "unknown", x: 0.1, y: 0.1 },
    { id: "projects", x: Infinity, y: 0.2 }
  ] }), [{ id: "home", x: 0.2, y: 0.3 }]);
  assert.equal(validateSavedLayout({ version: 2, panels: [{ id: "home", x: 0, y: 0 }] }), null);
});

test("responsive layout scaling preserves normalized panel positions", async () => {
  const { scalePanelLayout } = await apiPromise;
  const scaled = scalePanelLayout([{ id: "home", x: 100, y: 200, width: 120, height: 50 }], 400, 800, 800, 400);
  assert.deepEqual(scaled, [{ id: "home", x: 200, y: 100, width: 240, height: 25 }]);
});

test("saved spatial layouts preserve validated depth and remain backward compatible", async () => {
  const { validateSavedLayout } = await apiPromise;
  assert.deepEqual(validateSavedLayout({ version: 1, panels: [
    { id: "home", x: 0.2, y: 0.3, z: 0.85 },
    { id: "projects", x: 0.4, y: 0.5, z: 9 }
  ] }), [{ id: "home", x: 0.2, y: 0.3, z: 0.85 }]);
  assert.deepEqual(validateSavedLayout({ version: 1, panels: [
    { id: "home", x: 0.2, y: 0.3 }
  ] }), [{ id: "home", x: 0.2, y: 0.3 }]);
});

test("mobile portrait layout keeps all six panels clear of the centered title area", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(390, 844);
  assert.equal(layout.landscapeCompact, false);
  assert.equal(layout.panels.length, 6);
  assert.ok(layout.panels[0].y > 160);
  assert.ok(layout.panels[2].centerY > layout.panels[0].centerY);
  assert.ok(layout.panels[5].y + layout.panels[5].height < 844 - 60);
});

test("short phone viewports keep panel rows inside the status-safe area", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(320, 400);
  assert.equal(layout.panelHeight, 52);
  for (const panel of layout.panels) {
    assert.ok(panel.x >= 0 && panel.y >= 0);
    assert.ok(panel.x + panel.width <= 320);
    assert.ok(panel.y + panel.height <= 360);
  }
});

test("compact landscape layout uses three columns and two rows", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(640, 360);
  assert.equal(layout.landscapeCompact, true);
  assert.equal(layout.panelHeight, 52);
  assert.equal(layout.panels[0].centerY, layout.panels[1].centerY);
  assert.equal(layout.panels[1].centerY, layout.panels[2].centerY);
  assert.ok(layout.panels[0].centerX < layout.panels[1].centerX);
  assert.ok(layout.panels[1].centerX < layout.panels[2].centerX);
  for (const panel of layout.panels) {
    assert.ok(panel.x >= 0 && panel.x + panel.width <= 640);
    assert.ok(panel.y >= 0 && panel.y + panel.height <= 320);
  }
});

test("very short compact landscape remains bounded without forcing a 400px viewport", async () => {
  const { computeSpatialLayout } = await apiPromise;
  const layout = computeSpatialLayout(640, 300);
  assert.equal(layout.height, 300);
  assert.equal(layout.panelHeight, 42);
  for (const panel of layout.panels) assert.ok(panel.y + panel.height <= 260);
});
