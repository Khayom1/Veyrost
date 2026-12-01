import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SPATIAL_FRAME_DELTA,
  advanceSpatialTime,
  clampSpatialDelta
} from "../spatial-frame.mjs";

test("spatial frame delta is bounded to the 30 FPS simulation step", () => {
  assert.equal(clampSpatialDelta(1), MAX_SPATIAL_FRAME_DELTA);
  assert.equal(clampSpatialDelta(0.01), 0.01);
});

test("negative and non-finite frame deltas cannot move simulation time", () => {
  assert.equal(clampSpatialDelta(-1), 0);
  assert.equal(clampSpatialDelta(Number.NaN), 0);
  assert.equal(clampSpatialDelta(Number.POSITIVE_INFINITY), 0);
});

test("paused simulation time remains frozen while render frames continue", () => {
  assert.equal(advanceSpatialTime(12.5, 1 / 30, true), 12.5);
  assert.equal(advanceSpatialTime(12.5, 1, true), 12.5);
});

test("active simulation time advances by the same bounded delta used by physics", () => {
  assert.equal(advanceSpatialTime(2, 0.01), 2.01);
  assert.equal(advanceSpatialTime(2, 1), 2 + MAX_SPATIAL_FRAME_DELTA);
});
