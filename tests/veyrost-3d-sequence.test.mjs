import test from "node:test";
import assert from "node:assert/strict";
import {
  SEQUENCE, SEQUENCE_DURATION, stageAt, wireProgress, createSequenceController
} from "../3d/src/sequence-contract.mjs";

test("service timeline is immutable, contiguous and ends at 46 seconds", () => {
  assert.equal(SEQUENCE[0][1], 0);
  for (let index = 1; index < SEQUENCE.length; index += 1) {
    assert.equal(SEQUENCE[index - 1][2], SEQUENCE[index][1]);
  }
  assert.equal(SEQUENCE_DURATION, 46);
  assert.ok(Object.isFrozen(SEQUENCE));
  assert.ok(SEQUENCE.every(Object.isFrozen));
});

test("all major service stages resolve at their exact boundaries", () => {
  assert.equal(stageAt(0), "VEHICLE_APPROACH");
  assert.equal(stageAt(3), "SIDE_DOORS_OPEN");
  assert.equal(stageAt(11), "INDIVIDUAL_WIRE_CONNECTIONS");
  assert.equal(stageAt(31), "MENU_REINSTALL");
  assert.equal(stageAt(46), "VEHICLE_DEPARTURE");
  assert.equal(stageAt(999), "VEHICLE_DEPARTURE");
  assert.equal(stageAt(-10), "VEHICLE_APPROACH");
});

test("seven cable connectors progress independently and monotonically", () => {
  for (let index = 0; index < 7; index += 1) {
    const start = 14 + index * 1.8;
    assert.equal(wireProgress(start, index), 0);
    assert.ok(wireProgress(start + 0.55, index) > 0.49);
    assert.equal(wireProgress(start + 1.1, index), 1);
  }
});

test("wire progress rejects invalid time and unsupported connector indices", () => {
  assert.throws(() => wireProgress(Number.NaN, 0), /finite number/);
  assert.throws(() => wireProgress(0, 7), RangeError);
  assert.throws(() => wireProgress(0, -1), RangeError);
});

test("sequence controller starts, pauses, resumes and resets deterministically", () => {
  const changes = [];
  const sequence = createSequenceController(state => changes.push(state));
  assert.equal(sequence.snapshot().running, false);
  assert.equal(sequence.play().running, true);
  sequence.advance(1);
  assert.equal(sequence.snapshot().time, 0.1);
  assert.equal(sequence.pause().running, false);
  sequence.advance(0.1);
  assert.equal(sequence.snapshot().time, 0.1);
  sequence.resume();
  sequence.advance(0.1);
  assert.equal(sequence.snapshot().time, 0.2);
  const reset = sequence.reset();
  assert.equal(reset.time, 0);
  assert.equal(reset.progress, 0);
  assert.equal(reset.completed, false);
  assert.ok(changes.length >= 5);
});

test("sequence controller completes exactly once and cannot resume after completion", () => {
  const sequence = createSequenceController();
  sequence.play();
  for (let index = 0; index < 460; index += 1) sequence.advance(0.1);
  const completed = sequence.snapshot();
  assert.equal(completed.time, SEQUENCE_DURATION);
  assert.equal(completed.progress, 1);
  assert.equal(completed.running, false);
  assert.equal(completed.completed, true);
  assert.equal(sequence.resume().running, false);
});

test("sequence controller rejects invalid time deltas", () => {
  const sequence = createSequenceController();
  for (const delta of [-1, Number.NaN, Number.POSITIVE_INFINITY, "1"]) {
    assert.throws(() => sequence.advance(delta), RangeError);
  }
});
