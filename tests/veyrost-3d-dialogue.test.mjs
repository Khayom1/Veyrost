import test from "node:test";
import assert from "node:assert/strict";
import { createDialogueDirector, getDialogueCue } from "../3d/src/dialogue.mjs";
import { SEQUENCE } from "../3d/src/sequence-contract.mjs";

test("every service stage has a localized dialogue cue in EN, RU and TJ", () => {
  for (const [stage] of SEQUENCE) {
    for (const language of ["en", "ru", "tj"]) {
      const cue = getDialogueCue(stage, language);
      assert.ok(cue, language + " is missing " + stage);
      assert.ok(cue.text.length > 12);
      assert.ok(["assistant", "technician"].includes(cue.actor));
      assert.ok(cue.emotion);
      assert.equal(cue.position.length, 3);
      assert.ok(cue.position.every(Number.isFinite));
    }
  }
});

test("dialogue cue carries a language-specific speech tag and safe English fallback", () => {
  assert.equal(getDialogueCue("VEHICLE_APPROACH", "en").speechLanguage, "en-US");
  assert.equal(getDialogueCue("VEHICLE_APPROACH", "ru").speechLanguage, "ru-RU");
  assert.equal(getDialogueCue("VEHICLE_APPROACH", "tj").speechLanguage, "tg-TJ");
  assert.equal(getDialogueCue("VEHICLE_APPROACH", "xx").language, "en");
  assert.equal(getDialogueCue("UNKNOWN_STAGE", "en"), null);
});

test("dialogue director emits once per running stage and ignores pause snapshots", () => {
  const emitted = [];
  const director = createDialogueDirector(cue => emitted.push(cue));
  assert.equal(director.observe({ stage: "VEHICLE_APPROACH", running: false }, "en"), null);
  const first = director.observe({ stage: "VEHICLE_APPROACH", running: true }, "en");
  assert.equal(first.actor, "assistant");
  assert.equal(director.observe({ stage: "VEHICLE_APPROACH", running: true }, "ru"), null);
  assert.equal(director.observe({ stage: "VEHICLE_APPROACH", running: false }, "ru"), null);
  const next = director.observe({ stage: "SIDE_DOORS_OPEN", running: true }, "ru");
  assert.equal(next.language, "ru");
  assert.equal(emitted.length, 2);
  assert.equal(director.snapshot().stage, "SIDE_DOORS_OPEN");
  assert.equal(director.snapshot().emotion, "ready");
});

test("reset allows the next playback to announce its first stage again", () => {
  const director = createDialogueDirector();
  const first = director.observe({ stage: "VEHICLE_APPROACH", running: true }, "tj");
  director.reset();
  assert.equal(director.snapshot().stage, null);
  const replay = director.observe({ stage: "VEHICLE_APPROACH", running: true }, "tj");
  assert.equal(replay.text, first.text);
});

test("unknown stages do not poison the next valid dialogue transition", () => {
  const director = createDialogueDirector();
  assert.equal(director.observe({ stage: "NOT_A_STAGE", running: true }), null);
  assert.equal(director.observe({ stage: "VEHICLE_APPROACH", running: true }).stage, "VEHICLE_APPROACH");
});
