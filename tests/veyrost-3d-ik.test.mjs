import test from "node:test";
import assert from "node:assert/strict";
import { solvePlanarTwoBone } from "../3d/src/ik.mjs";

test("IK returns finite shoulder and elbow angles for a reachable target", () => {
  const result = solvePlanarTwoBone(0.35, -0.55);
  assert.ok(Number.isFinite(result.shoulder));
  assert.ok(Number.isFinite(result.elbow));
  assert.equal(result.reachable, true);
  assert.ok(Object.isFrozen(result));
});

test("IK clamps targets beyond the combined arm length", () => {
  const result = solvePlanarTwoBone(8, 0);
  assert.ok(Number.isFinite(result.shoulder));
  assert.equal(result.reachable, false);
  assert.ok(result.distance < 0.5 + 0.43);
});

test("IK clamps targets inside the minimum reach without producing NaN", () => {
  const result = solvePlanarTwoBone(0, 0);
  assert.ok(Number.isFinite(result.shoulder));
  assert.ok(Number.isFinite(result.elbow));
  assert.equal(result.reachable, false);
});

test("IK accepts exact reach boundaries as reachable", () => {
  const result = solvePlanarTwoBone(0, -(0.5 + 0.43));
  assert.equal(result.reachable, true);
  assert.ok(Number.isFinite(result.elbow));
});

test("IK rejects non-finite coordinates and invalid bone lengths", () => {
  assert.throws(() => solvePlanarTwoBone(Number.NaN, 0), /dx must be a finite number/);
  assert.throws(() => solvePlanarTwoBone(0, Number.POSITIVE_INFINITY), /dy must be a finite number/);
  assert.throws(() => solvePlanarTwoBone(0, 0, 0, 0.4), RangeError);
  assert.throws(() => solvePlanarTwoBone(0, 0, -0.5, 0.4), RangeError);
});
