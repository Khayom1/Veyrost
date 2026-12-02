import test from "node:test";
import assert from "node:assert/strict";
import { createSpatialAudio, selectSpeechVoice } from "../3d/src/spatial-audio.mjs";

class FakeParam {
  constructor() { this.value = 0; this.events = []; }
  setValueAtTime(value, time) { this.value = value; this.events.push([value, time]); }
  linearRampToValueAtTime(value, time) { this.value = value; this.events.push([value, time]); }
  exponentialRampToValueAtTime(value, time) { this.value = value; this.events.push([value, time]); }
}

class FakeNode {
  constructor() { this.connections = []; this.disconnected = false; }
  connect(node) { this.connections.push(node); }
  disconnect() { this.disconnected = true; }
}

class FakeOscillator extends FakeNode {
  constructor() { super(); this.frequency = new FakeParam(); this.started = null; this.stopped = null; }
  start(time) { this.started = time; }
  stop(time) { this.stopped = time; }
}

class FakeGain extends FakeNode {
  constructor() { super(); this.gain = new FakeParam(); }
}

class FakePanner extends FakeNode {
  constructor() {
    super();
    this.positionX = new FakeParam();
    this.positionY = new FakeParam();
    this.positionZ = new FakeParam();
  }
}

class FakeListener {
  constructor() {
    this.positionX = new FakeParam();
    this.positionY = new FakeParam();
    this.positionZ = new FakeParam();
    this.forwardX = new FakeParam();
    this.forwardY = new FakeParam();
    this.forwardZ = new FakeParam();
    this.upX = new FakeParam();
    this.upY = new FakeParam();
    this.upZ = new FakeParam();
  }
}

class FakeAudioContext {
  constructor() {
    this.state = "suspended";
    this.currentTime = 10;
    this.destination = {};
    this.listener = new FakeListener();
    this.oscillators = [];
    this.panners = [];
    this.resumes = 0;
    this.suspends = 0;
    this.closes = 0;
  }
  createOscillator() { const node = new FakeOscillator(); this.oscillators.push(node); return node; }
  createGain() { return new FakeGain(); }
  createPanner() { const node = new FakePanner(); this.panners.push(node); return node; }
  async resume() { this.resumes += 1; this.state = "running"; }
  async suspend() { this.suspends += 1; this.state = "suspended"; }
  async close() { this.closes += 1; this.state = "closed"; }
}

class FakeUtterance {
  constructor(text) { this.text = text; this.lang = ""; this.voice = null; this.rate = 1; this.pitch = 1; }
}

function createSpeech(voices) {
  return {
    voices,
    utterances: [],
    cancelCount: 0,
    getVoices() { return this.voices; },
    cancel() { this.cancelCount += 1; },
    speak(utterance) { this.utterances.push(utterance); }
  };
}

test("speech voice selection requires an exact language family and never guesses a substitute", () => {
  const voices = [{ lang: "en-GB" }, { lang: "ru-RU" }, { lang: "tg-TJ" }];
  assert.equal(selectSpeechVoice(voices, "en"), voices[0]);
  assert.equal(selectSpeechVoice(voices, "ru"), voices[1]);
  assert.equal(selectSpeechVoice(voices, "tj"), voices[2]);
  assert.equal(selectSpeechVoice([{ lang: "ru-RU" }], "tj"), null);
});

test("audio context is created only after explicit enable and spatial effects use HRTF positions", async () => {
  let instance;
  class Context extends FakeAudioContext { constructor(options) { super(); instance = this; this.options = options; } }
  const audio = createSpatialAudio({ AudioContextCtor: Context });
  assert.equal(instance, undefined);
  const result = await audio.enable();
  assert.deepEqual(result, { enabled: true, spatialAvailable: true, speechAvailable: false });
  assert.equal(instance.resumes, 1);
  assert.equal(instance.options.latencyHint, "interactive");
  assert.equal(audio.playEffect({ kind: "door-open", position: [-2, 1, 3] }), true);
  assert.equal(audio.playCharacterCue({ emotion: "complete", position: [2, 1, -1] }), true);
  assert.equal(instance.panners.length, 2);
  assert.equal(instance.panners[0].panningModel, "HRTF");
  assert.equal(instance.panners[0].positionX.value, -2);
  assert.equal(instance.panners[0].positionY.value, 1);
  assert.equal(instance.panners[0].positionZ.value, 3);
  assert.equal(instance.oscillators.length, 2);
  assert.ok(instance.oscillators.every(node => node.started === 10 && node.stopped > 10));
});

test("listener transform is stored before activation and applied in camera-relative coordinates", async () => {
  let instance;
  class Context extends FakeAudioContext { constructor() { super(); instance = this; } }
  const audio = createSpatialAudio({ AudioContextCtor: Context });
  assert.equal(audio.setListener([8, 6.2, 11], [-0.55, -0.36, -0.75], [0, 1, 0]), true);
  assert.equal(audio.setListener([NaN, 0, 0]), false);
  await audio.enable();
  assert.equal(instance.listener.positionX.value, 8);
  assert.equal(instance.listener.positionY.value, 6.2);
  assert.equal(instance.listener.positionZ.value, 11);
  assert.equal(instance.listener.forwardX.value, -0.55);
  assert.equal(instance.listener.forwardY.value, -0.36);
  assert.equal(instance.listener.forwardZ.value, -0.75);
  assert.equal(instance.listener.upY.value, 1);
});

test("audio context can resume after a sequence pause", async () => {
  const audio = createSpatialAudio({ AudioContextCtor: FakeAudioContext });
  await audio.enable();
  await audio.pause();
  assert.equal(audio.snapshot().enabled, true);
  assert.equal(await audio.resume(), true);
});

test("localized speech uses a matching installed device voice", async () => {
  const speech = createSpeech([{ lang: "en-US" }, { lang: "ru-RU" }, { lang: "tg-TJ" }]);
  const audio = createSpatialAudio({ AudioContextCtor: FakeAudioContext, speechSynthesis: speech, SpeechSynthesisUtteranceCtor: FakeUtterance });
  await audio.enable();
  const result = audio.speak({ text: "Салом", emotion: "focused" }, "tj");
  assert.deepEqual(result, { spoken: true, reason: null });
  assert.equal(speech.utterances[0].text, "Салом");
  assert.equal(speech.utterances[0].lang, "tg-TJ");
  assert.equal(speech.utterances[0].voice.lang, "tg-TJ");
});

test("missing language voice returns a caption-safe fallback instead of speaking the wrong language", async () => {
  const speech = createSpeech([{ lang: "ru-RU" }]);
  const audio = createSpatialAudio({ speechSynthesis: speech, SpeechSynthesisUtteranceCtor: FakeUtterance });
  await audio.enable();
  assert.deepEqual(audio.speak({ text: "Салом" }, "tj"), { spoken: false, reason: "voice-unavailable" });
  assert.equal(speech.utterances.length, 0);
});

test("mute cancels speech, suspends effects and prevents further output", async () => {
  let instance;
  class Context extends FakeAudioContext { constructor() { super(); instance = this; } }
  const speech = createSpeech([{ lang: "en-US" }]);
  const audio = createSpatialAudio({ AudioContextCtor: Context, speechSynthesis: speech, SpeechSynthesisUtteranceCtor: FakeUtterance });
  await audio.enable();
  assert.equal(audio.speak({ text: "Ready" }, "en").spoken, true);
  await audio.mute();
  assert.equal(audio.snapshot().enabled, false);
  assert.equal(instance.suspends, 1);
  assert.ok(speech.cancelCount >= 2);
  assert.equal(audio.playEffect({ kind: "wire-connect", position: [0, 1, 0] }), false);
});

test("a suspended audio context is not reported as spatial playback when resume is denied", async () => {
  class LockedContext extends FakeAudioContext {
    async resume() { this.resumes += 1; this.state = "suspended"; }
  }
  const audio = createSpatialAudio({ AudioContextCtor: LockedContext });
  assert.deepEqual(await audio.enable(), { enabled: false, spatialAvailable: false, speechAvailable: false });
  assert.equal(audio.playEffect({ kind: "footstep", position: [0, 0, 0] }), false);
});

test("speech-only browsers remain usable when Web Audio is unavailable", async () => {
  const speech = createSpeech([{ lang: "en-US" }]);
  const audio = createSpatialAudio({ AudioContextCtor: null, speechSynthesis: speech, SpeechSynthesisUtteranceCtor: FakeUtterance });
  const result = await audio.enable();
  assert.deepEqual(result, { enabled: true, spatialAvailable: false, speechAvailable: true });
  assert.equal(audio.speak({ text: "Ready" }, "en").spoken, true);
  assert.equal(audio.playEffect({ kind: "footstep", position: [0, 0, 0] }), false);
});

test("unsupported audio remains a safe no-op and disposal closes the context", async () => {
  const unsupported = createSpatialAudio({ AudioContextCtor: null, speechSynthesis: null, SpeechSynthesisUtteranceCtor: null });
  assert.equal((await unsupported.enable()).enabled, false);
  assert.equal(unsupported.playCharacterCue({ emotion: "alert", position: [0, 0, 0] }), false);

  let instance;
  class Context extends FakeAudioContext { constructor() { super(); instance = this; } }
  const audio = createSpatialAudio({ AudioContextCtor: Context });
  await audio.enable();
  await audio.dispose();
  assert.equal(instance.closes, 1);
  assert.equal(audio.snapshot().disposed, true);
  assert.equal((await audio.enable()).enabled, false);
});
