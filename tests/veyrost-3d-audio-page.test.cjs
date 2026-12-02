"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("3d/index.html", "utf8");
const css = fs.readFileSync("3d/scene.css", "utf8");
const main = fs.readFileSync("3d/src/main.js", "utf8");
const robotDialogue = fs.readFileSync("3d/src/robot-dialogue.mjs", "utf8");
const audio = fs.readFileSync("3d/src/spatial-audio.mjs", "utf8");

test("audio is explicitly opt-in through a native toggle with a pressed state", () => {
  assert.match(html, /<button id="audio-toggle"[^>]*aria-pressed="false"[^>]*data-i18n="audioEnable"/);
  assert.match(main, /audioButton\.addEventListener\("click", \(\) => \{ void toggleAudio\(\); \}\)/);
  assert.match(main, /await audioEngine\.enable\(\)/);
  assert.match(main, /audioButton\.setAttribute\("aria-pressed", String\(audioEnabled\)\)/);
});

test("embedded playback can auto-start without automatically enabling audio", () => {
  const boot = main.match(/async function boot\(\) \{([\s\S]*?)\n\}/)?.[1] || "";
  assert.match(main, /serviceEmbed\.embedded && assetsSettled && !embedAutoStarted/);
  assert.match(main, /audioEnabled = false/);
  assert.doesNotMatch(boot, /audioEngine\.enable\(\)/);
});

test("dialogue captions and audio state have separate polite status regions", () => {
  assert.match(html, /id="audio-status" class="audio-status" role="status" aria-live="polite"/);
  assert.match(html, /id="dialogue-caption" class="dialogue-caption" role="status" aria-live="polite"/);
  assert.match(main, /dialogueDirector\.observe\(state, language\)/);
  assert.match(main, /getDialogueCueAtTime\(state\.time, language\)/);
  assert.match(robotDialogue, /SCRIPT = Object\.freeze\(\[/);
  assert.match(main, /audioEnabled && cue\.speak/);
  assert.match(main, /if \(cue\.speak\)/);
  assert.match(main, /setDialogueCaption\(cue\)/);
});

test("spatial listener follows the Three.js camera position and viewing direction", () => {
  assert.match(main, /const camera = world\.camera/);
  assert.match(main, /new THREE\.Vector3\(0, 1, 0\)\.sub\(camera\.position\)\.normalize\(\)/);
  assert.match(main, /audioEngine\.setListener\(/);
});

test("sound events follow sequence time and respect pause, reset, visibility and disposal", () => {
  assert.match(main, /audioTimeline\.advance\(state\.time\)/);
  assert.match(main, /audioEngine\.playEffect\(event\)/);
  assert.match(main, /audioEngine\.playCharacterCue\(cue\)/);
  assert.match(main, /audioEngine\.pause\(\)/);
  assert.match(main, /audioTimeline\.reset\(\)/);
  assert.match(main, /audioEngine\.dispose\(\)/);
});

test("audio is playback-only and never requests camera or microphone permission", () => {
  assert.doesNotMatch(audio, /getUserMedia|mediaDevices|enumerateDevices/);
  assert.doesNotMatch(main, /getUserMedia/);
});

test("audio captions and controls remain responsive and meet touch target sizing", () => {
  assert.match(css, /controls button, \.quality-control, \.motion-control[\s\S]*min-height: 44px/);
  assert.match(css, /\.dialogue-caption[\s\S]*overflow-wrap: anywhere/);
  assert.match(css, /@media \(max-width: 760px\)[\s\S]*\.dialogue-caption/);
  assert.match(css, /#audio-toggle\[aria-pressed="true"\]/);
});
