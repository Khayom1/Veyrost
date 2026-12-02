import test from "node:test";
import assert from "node:assert/strict";
import {
  QUALITY_MODES, chooseAutoQuality, createQualityGovernor, normalizeQualityMode
} from "../3d/src/quality.mjs";

test("automatic quality chooses low power for data-saving and constrained devices", () => {
  assert.equal(chooseAutoQuality({ saveData: true, deviceMemory: 8, hardwareConcurrency: 8 }), "low");
  assert.equal(chooseAutoQuality({ deviceMemory: 2, hardwareConcurrency: 8 }), "low");
  assert.equal(chooseAutoQuality({ deviceMemory: 8, hardwareConcurrency: 2 }), "low");
});

test("automatic quality selects balanced for mobile and mid-range devices", () => {
  assert.equal(chooseAutoQuality({ width: 390, deviceMemory: 8, hardwareConcurrency: 8 }), "balanced");
  assert.equal(chooseAutoQuality({ width: 1200, deviceMemory: 4, hardwareConcurrency: 8 }), "balanced");
  assert.equal(chooseAutoQuality({ width: 1200, deviceMemory: 8, hardwareConcurrency: 6 }), "balanced");
});

test("automatic quality allows cinematic settings only on capable wide devices", () => {
  assert.equal(chooseAutoQuality({ width: 1600, deviceMemory: 8, hardwareConcurrency: 8 }), "cinematic");
  assert.equal(chooseAutoQuality({ width: 1600, deviceMemory: 16, hardwareConcurrency: 12 }), "cinematic");
});

test("quality mode validation rejects unsupported values", () => {
  assert.deepEqual(QUALITY_MODES, ["auto", "low", "balanced", "cinematic"]);
  assert.equal(normalizeQualityMode("balanced"), "balanced");
  assert.throws(() => normalizeQualityMode("ultra"), RangeError);
});

test("manual quality selection remains fixed despite frame-time observations", () => {
  const governor = createQualityGovernor({ mode: "low" });
  for (let index = 0; index < 20; index += 1) assert.equal(governor.observe(8), null);
  assert.equal(governor.snapshot().tier, "low");
  assert.equal(governor.setMode("cinematic").tier, "cinematic");
});

test("auto governor downshifts after sustained slow frames with hysteresis", () => {
  const governor = createQualityGovernor({
    mode: "auto",
    capabilities: { width: 1600, deviceMemory: 16, hardwareConcurrency: 12 }
  });
  let change = null;
  for (let index = 0; index < 60; index += 1) change = governor.observe(45) ?? change;
  assert.equal(change, "balanced");
  assert.equal(governor.snapshot().tier, "balanced");
});

test("auto governor recovers one tier only after sustained fast frames", () => {
  const governor = createQualityGovernor({
    mode: "auto",
    initialTier: "low",
    capabilities: { width: 1600, deviceMemory: 16, hardwareConcurrency: 12 }
  });
  let change = null;
  for (let index = 0; index < 120; index += 1) change = governor.observe(10) ?? change;
  assert.equal(change, "balanced");
  assert.equal(governor.snapshot().tier, "balanced");
});

test("governor ignores invalid and background-tab-sized frame deltas", () => {
  const governor = createQualityGovernor({ mode: "auto", initialTier: "cinematic" });
  for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 101, "16"]) {
    assert.equal(governor.observe(value), null);
  }
  assert.equal(governor.snapshot().tier, "cinematic");
});
