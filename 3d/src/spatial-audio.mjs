const EFFECTS = Object.freeze({
  "engine-approach": Object.freeze({ frequency: 72, endFrequency: 112, duration: 0.68, gain: 0.035, type: "sawtooth" }),
  "door-open": Object.freeze({ frequency: 185, endFrequency: 360, duration: 0.22, gain: 0.025, type: "triangle" }),
  footstep: Object.freeze({ frequency: 112, endFrequency: 76, duration: 0.095, gain: 0.032, type: "sine" }),
  "tool-ready": Object.freeze({ frequency: 620, endFrequency: 900, duration: 0.15, gain: 0.024, type: "sine" }),
  "wire-connect": Object.freeze({ frequency: 920, endFrequency: 680, duration: 0.075, gain: 0.022, type: "square" }),
  "menu-lock": Object.freeze({ frequency: 320, endFrequency: 660, duration: 0.28, gain: 0.034, type: "triangle" }),
  "door-close": Object.freeze({ frequency: 285, endFrequency: 92, duration: 0.24, gain: 0.03, type: "triangle" }),
  "engine-departure": Object.freeze({ frequency: 108, endFrequency: 48, duration: 0.9, gain: 0.038, type: "sawtooth" })
});

const CHARACTER_TONES = Object.freeze({
  alert: 520,
  ready: 620,
  confident: 720,
  focused: 440,
  careful: 540,
  satisfied: 780,
  relieved: 680,
  calm: 500,
  complete: 880
});

const LANGUAGE_TAGS = Object.freeze({ en: "en-US", ru: "ru-RU", tj: "tg-TJ" });

export function selectSpeechVoice(voices, language = "en") {
  const prefix = language === "tj" ? "tg" : language === "ru" ? "ru" : "en";
  return (Array.isArray(voices) ? voices : []).find(voice =>
    typeof voice?.lang === "string" && voice.lang.toLowerCase().split("-")[0] === prefix
  ) ?? null;
}

function setAudioParam(param, value, time) {
  if (!param) return;
  if (typeof param.setValueAtTime === "function") param.setValueAtTime(value, time);
  else param.value = value;
}

function setPannerPosition(panner, position, time) {
  if (!panner) return;
  const [x, y, z] = Array.isArray(position) && position.length === 3 ? position : [0, 1, 0];
  if (panner.positionX && panner.positionY && panner.positionZ) {
    setAudioParam(panner.positionX, x, time);
    setAudioParam(panner.positionY, y, time);
    setAudioParam(panner.positionZ, z, time);
  } else if (typeof panner.setPosition === "function") {
    panner.setPosition(x, y, z);
  }
}

export function createSpatialAudio(environment = {}) {
  const AudioContextCtor = environment.AudioContextCtor
    ?? globalThis.AudioContext
    ?? globalThis.webkitAudioContext
    ?? null;
  const speechSynthesis = environment.speechSynthesis ?? globalThis.speechSynthesis ?? null;
  const UtteranceCtor = environment.SpeechSynthesisUtteranceCtor
    ?? globalThis.SpeechSynthesisUtterance
    ?? null;

  let context = null;
  let enabled = false;
  let disposed = false;
  let listenerConfig = Object.freeze({
    position: Object.freeze([0, 0, 0]),
    forward: Object.freeze([0, 0, -1]),
    up: Object.freeze([0, 1, 0])
  });

  const getVoices = () => {
    try { return speechSynthesis?.getVoices?.() ?? []; } catch { return []; }
  };

  function cancelSpeech() {
    try { speechSynthesis?.cancel?.(); } catch { /* Speech output is optional. */ }
  }

  function applyListener() {
    const listener = context?.listener;
    if (!listener) return false;
    const time = Number.isFinite(context.currentTime) ? context.currentTime : 0;
    const { position, forward, up } = listenerConfig;
    if (listener.positionX && listener.positionY && listener.positionZ) {
      setAudioParam(listener.positionX, position[0], time);
      setAudioParam(listener.positionY, position[1], time);
      setAudioParam(listener.positionZ, position[2], time);
    } else if (typeof listener.setPosition === "function") {
      listener.setPosition(...position);
    }
    if (listener.forwardX && listener.forwardY && listener.forwardZ &&
        listener.upX && listener.upY && listener.upZ) {
      setAudioParam(listener.forwardX, forward[0], time);
      setAudioParam(listener.forwardY, forward[1], time);
      setAudioParam(listener.forwardZ, forward[2], time);
      setAudioParam(listener.upX, up[0], time);
      setAudioParam(listener.upY, up[1], time);
      setAudioParam(listener.upZ, up[2], time);
    } else if (typeof listener.setOrientation === "function") {
      listener.setOrientation(...forward, ...up);
    }
    return true;
  }

  function setListener(position, forward = [0, 0, -1], up = [0, 1, 0]) {
    const valid = value => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
    if (!valid(position) || !valid(forward) || !valid(up)) return false;
    listenerConfig = Object.freeze({
      position: Object.freeze([...position]),
      forward: Object.freeze([...forward]),
      up: Object.freeze([...up])
    });
    applyListener();
    return true;
  }

  function playTone(spec, position) {
    if (!enabled || !context || context.state !== "running" || disposed) return false;
    let oscillator;
    let envelope;
    let panner;
    try {
      const start = Number.isFinite(context.currentTime) ? context.currentTime : 0;
      oscillator = context.createOscillator();
      envelope = context.createGain();
      panner = typeof context.createPanner === "function" ? context.createPanner() : null;
      oscillator.type = spec.type || "sine";
      setAudioParam(oscillator.frequency, spec.frequency, start);
      if (typeof oscillator.frequency?.linearRampToValueAtTime === "function") {
        oscillator.frequency.linearRampToValueAtTime(spec.endFrequency ?? spec.frequency, start + spec.duration);
      }
      setAudioParam(envelope.gain, 0.0001, start);
      if (typeof envelope.gain?.linearRampToValueAtTime === "function") {
        envelope.gain.linearRampToValueAtTime(spec.gain ?? 0.02, start + 0.018);
      }
      if (typeof envelope.gain?.exponentialRampToValueAtTime === "function") {
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + spec.duration);
      }
      if (panner) {
        panner.panningModel = "HRTF";
        panner.distanceModel = "inverse";
        panner.refDistance = 1;
        panner.maxDistance = 20;
        panner.rolloffFactor = 1;
        setPannerPosition(panner, position, start);
      }
      oscillator.connect(envelope);
      envelope.connect(panner || context.destination);
      if (panner) panner.connect(context.destination);
      oscillator.onended = () => {
        try { oscillator.disconnect(); } catch {}
        try { envelope.disconnect(); } catch {}
        try { panner?.disconnect?.(); } catch {}
      };
      oscillator.start(start);
      oscillator.stop(start + spec.duration + 0.025);
      return true;
    } catch {
      try { oscillator?.disconnect?.(); } catch {}
      try { envelope?.disconnect?.(); } catch {}
      try { panner?.disconnect?.(); } catch {}
      return false;
    }
  }

  async function enable() {
    if (disposed) return Object.freeze({ enabled: false, spatialAvailable: false, speechAvailable: false });
    if (!context && typeof AudioContextCtor === "function") {
      try {
        context = new AudioContextCtor({ latencyHint: "interactive" });
      } catch {
        try { context = new AudioContextCtor(); } catch { context = null; }
      }
    }
    if (context && context.state !== "running" && context.state !== "closed") {
      try { await context.resume(); } catch { /* Speech or captions can still work. */ }
    }
    applyListener();
    const spatialAvailable = Boolean(context && context.state === "running");
    const speechAvailable = Boolean(speechSynthesis && typeof UtteranceCtor === "function");
    enabled = spatialAvailable || speechAvailable;
    return Object.freeze({ enabled, spatialAvailable, speechAvailable });
  }

  function speak(cue, language = "en") {
    if (!enabled || disposed || !speechSynthesis || typeof UtteranceCtor !== "function" || !cue?.text) {
      return Object.freeze({ spoken: false, reason: "unavailable" });
    }
    const voice = selectSpeechVoice(getVoices(), language);
    if (!voice) return Object.freeze({ spoken: false, reason: "voice-unavailable" });
    try {
      cancelSpeech();
      const utterance = new UtteranceCtor(cue.text);
      utterance.lang = LANGUAGE_TAGS[language] || LANGUAGE_TAGS.en;
      utterance.voice = voice;
      utterance.rate = cue.emotion === "alert" ? 1.02 : 0.94;
      utterance.pitch = cue.emotion === "complete" || cue.emotion === "satisfied" ? 1.08 : 0.98;
      speechSynthesis.speak(utterance);
      return Object.freeze({ spoken: true, reason: null });
    } catch {
      return Object.freeze({ spoken: false, reason: "speech-error" });
    }
  }

  function playEffect(event) {
    if (!event || typeof event.kind !== "string") return false;
    const spec = EFFECTS[event.kind];
    return spec ? playTone(spec, event.position) : false;
  }

  function playCharacterCue(cue) {
    if (!cue || typeof cue.emotion !== "string") return false;
    const frequency = CHARACTER_TONES[cue.emotion];
    if (!frequency) return false;
    return playTone({ frequency, endFrequency: frequency * 1.12, duration: 0.12, gain: 0.018, type: "sine" }, cue.position);
  }

  async function mute() {
    enabled = false;
    cancelSpeech();
    if (context && context.state !== "closed" && typeof context.suspend === "function") {
      try { await context.suspend(); } catch {}
    }
    return true;
  }

  async function pause() {
    cancelSpeech();
    if (context && context.state !== "closed" && typeof context.suspend === "function") {
      try { await context.suspend(); } catch {}
    }
  }

  async function resume() {
    if (!enabled || disposed || !context || context.state === "closed" || context.state === "running") return false;
    try { await context.resume(); return context.state === "running"; } catch { return false; }
  }

  async function dispose() {
    if (disposed) return;
    disposed = true;
    enabled = false;
    cancelSpeech();
    if (context && context.state !== "closed" && typeof context.close === "function") {
      try { await context.close(); } catch {}
    }
    context = null;
  }

  function snapshot() {
    return Object.freeze({
      enabled,
      spatialAvailable: Boolean(context && context.state === "running"),
      speechAvailable: Boolean(speechSynthesis && typeof UtteranceCtor === "function"),
      disposed
    });
  }

  return Object.freeze({ enable, speak, playEffect, playCharacterCue, setListener, mute, pause, resume, dispose, snapshot });
}
