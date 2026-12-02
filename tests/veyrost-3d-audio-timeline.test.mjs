import test from "node:test";
import assert from "node:assert/strict";
import {
  AUDIO_EVENTS, AUDIO_TIMELINE_DURATION, createAudioTimeline
} from "../3d/src/audio-timeline.mjs";

test("sound schedule is ordered and includes seven independent wire connection cues", () => {
  assert.equal(AUDIO_TIMELINE_DURATION, 46);
  assert.deepEqual(AUDIO_EVENTS.map(item => item.time), [...AUDIO_EVENTS.map(item => item.time)].sort((a, b) => a - b));
  const wires = AUDIO_EVENTS.filter(item => item.kind === "wire-connect");
  assert.equal(wires.length, 7);
  assert.deepEqual(wires.map(item => item.wire), [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(wires.every(item => item.position.length === 3));
});

test("timeline returns only events crossed by each time interval", () => {
  const timeline = createAudioTimeline();
  assert.deepEqual(timeline.advance(1.19), []);
  assert.equal(timeline.advance(1.2)[0].kind, "engine-approach");
  assert.deepEqual(timeline.advance(1.2), []);
  const doors = timeline.advance(3.7);
  assert.deepEqual(doors.map(item => item.kind), ["door-open", "door-open"]);
  assert.equal(timeline.snapshot(), 3.7);
});

test("large frame gaps return all crossed effects in deterministic order", () => {
  const timeline = createAudioTimeline();
  const events = timeline.advance(32);
  assert.equal(events.filter(item => item.kind === "wire-connect").length, 7);
  assert.equal(events.at(-1).kind, "menu-lock");
  assert.equal(events.length, 14);
});

test("rewinding does not replay cues and explicit reset makes a new run repeatable", () => {
  const timeline = createAudioTimeline();
  const firstRun = timeline.advance(16).map(item => item.kind);
  assert.ok(firstRun.includes("wire-connect"));
  assert.deepEqual(timeline.advance(0), []);
  assert.equal(timeline.advance(1.2)[0].kind, "engine-approach");
  timeline.reset();
  assert.equal(timeline.snapshot(), 0);
  assert.equal(timeline.advance(1.2)[0].kind, "engine-approach");
});

test("invalid timeline times are rejected", () => {
  const timeline = createAudioTimeline();
  for (const value of [NaN, Infinity, -1, "2", null]) {
    assert.throws(() => timeline.advance(value), RangeError);
  }
});
