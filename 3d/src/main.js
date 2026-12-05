import { createServiceScene } from "./scene.js?v=20261202-robot-dialogue2";
import { readServiceEmbedConfig, sendServiceBridgeMessage, SERVICE_BRIDGE_MESSAGES } from "../../service-bridge.mjs";
import { createQualityGovernor, QUALITY_MODES } from "./quality.mjs";
import { createDialogueDirector, getDialogueCueAtTime, getDialogueScript, getActiveDialogueCue } from "./robot-dialogue.mjs?v=20261202-transcript1";
import { createAudioTimeline } from "./audio-timeline.mjs";
import { createSpatialAudio } from "./spatial-audio.mjs";
import { summarizeAssetStates } from "./asset-state.mjs";
import { getServiceDiagnostics } from "./service-diagnostics.mjs";
import {
  applyServiceTranslations,
  readServiceLanguage,
  normalizeServiceLanguage,
  translateService
} from "./i18n.mjs";

const byId = id => document.getElementById(id);
const stage = byId("stage");
const canvas = byId("scene");
const stateLabel = byId("state");
const loading = byId("loading");
const notice = byId("notice");
const errorMessage = byId("error-message");
const progress = byId("progress");
const playButton = byId("play");
const pauseButton = byId("pause");
const resetButton = byId("reset");
const qualitySelect = byId("quality");
const reducedMotionInput = byId("reduced-motion");
const audioButton = byId("audio-toggle");
const audioStatus = byId("audio-status");
const dialogueCaption = byId("dialogue-caption");
const transcriptList = byId("dialogue-transcript");
const transcriptCount = byId("transcript-count");
let transcriptEntries = [];
const wireSummary = byId("wire-summary");
const wireRows = Array.from(document.querySelectorAll("[data-wire-index]"));
const menuState = byId("menu-state");

const serviceEmbed = readServiceEmbedConfig(new URLSearchParams(window.location.search));
const safeStorage = (() => {
  try { return window.localStorage; } catch (_) { return null; }
})();
let language = serviceEmbed.embedded
  ? serviceEmbed.language
  : readServiceLanguage(safeStorage, document.documentElement.lang || "en");
const languageButtons = Array.from(document.querySelectorAll("[data-service-language]"));
function syncLanguageButtons() {
  for (const button of languageButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.serviceLanguage === language));
  }
  const current = document.querySelector("#language-current");
  if (current) current.textContent = language.toUpperCase();
}
document.documentElement.lang = language === "tj" ? "tg" : language;
document.documentElement.dataset.language = language;
applyServiceTranslations(document, language);
syncLanguageButtons();
document.title = translateService(language, "pageTitle") + " · VEYROST";
canvas?.setAttribute("aria-label", translateService(language, "canvasLabel"));
if (serviceEmbed.embedded) {
  document.body.classList.add("is-embedded");
  document.documentElement.classList.add("is-embedded");
  document.title = translateService(language, "embedTitle") + " · VEYROST";
  const title = byId("page-title");
  const subtitle = document.querySelector(".scene-intro .subtitle");
  const description = document.querySelector(".scene-intro .sr-only");
  if (title) title.textContent = translateService(language, "embedTitle");
  if (subtitle) subtitle.textContent = translateService(language, "embedSubtitle");
  if (description) description.textContent = translateService(language, "embedDescription");
  if (playButton) playButton.hidden = true;
  if (resetButton) resetButton.hidden = true;
}

const storageRead = key => {
  try { return safeStorage?.getItem(key) ?? null; } catch (_) { return null; }
};
const storageWrite = (key, value) => {
  try { safeStorage?.setItem(key, value); return Boolean(safeStorage); } catch (_) { return false; }
};
const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? { matches: false };
const savedMotion = storageRead("veyrost:3d-reduced-motion:v1");
let reducedMotion = savedMotion === "true" ? true : savedMotion === "false" ? false : mediaQuery.matches;
if (reducedMotionInput) reducedMotionInput.checked = reducedMotion;
stateLabel.textContent = translateService(language, "initializing");
notice.textContent = translateService(language, "loadingAssets");

let renderer = null;
let world = null;
let qualityGovernor = null;
let qualityMode = QUALITY_MODES.includes(storageRead("veyrost:3d-quality:v1"))
  ? storageRead("veyrost:3d-quality:v1")
  : "auto";
let currentTier = "balanced";
let frameId = 0;
let lastFrame = 0;
let lastUiUpdate = 0;
let loopActive = false;
let contextLost = false;
let disposed = false;
let resizeObserver = null;
let lastStatus = "";
let embedAutoStarted = false;
let startNotified = false;
let completionNotified = false;
let serviceFailureNotified = false;
let runtimeFailed = false;
const audioEngine = createSpatialAudio();
const audioTimeline = createAudioTimeline();
const dialogueDirector = createDialogueDirector();
let audioEnabled = false;
let audioTransition = false;

function notifyServiceBridge(type, reason) {
  if (!serviceEmbed.embedded || window.parent === window) return false;
  return sendServiceBridgeMessage(window.parent, window.location.origin, serviceEmbed, type, reason);
}

function notifyServiceFailure(reason) {
  if (serviceFailureNotified) return false;
  serviceFailureNotified = notifyServiceBridge(SERVICE_BRIDGE_MESSAGES.FAILED, reason);
  return serviceFailureNotified;
}

function setError(message) {
  if (errorMessage) {
    errorMessage.hidden = !message;
    errorMessage.textContent = message || "";
  }
}

function showStartupFailure(error) {
  notifyServiceFailure("startup");
  if (loading) {
    loading.classList.add("is-hidden");
    loading.setAttribute("aria-hidden", "true");
  }
  setError(translateService(language, "webglError"));
  stateLabel.textContent = translateService(language, "webglError");
  notice.textContent = error?.message || translateService(language, "webglError");
  playButton.disabled = true;
  pauseButton.disabled = true;
  resetButton.disabled = true;
  qualitySelect.disabled = true;
  reducedMotionInput.disabled = true;
  audioButton.disabled = true;
  audioEnabled = false;
  void audioEngine.mute();
  updateAudioUi("audioUnavailable");
}

function showRuntimeFailure(error) {
  runtimeFailed = true;
  stopLoop();
  world?.sequence.pause();
  const message = translateService(language, "runtimeError");
  setError(message);
  stateLabel.textContent = message;
  lastStatus = message;
  notice.textContent = error?.message || message;
  playButton.disabled = true;
  pauseButton.disabled = true;
  resetButton.disabled = true;
  qualitySelect.disabled = true;
  reducedMotionInput.disabled = true;
  audioButton.disabled = true;
  audioEnabled = false;
  void audioEngine.mute();
  updateAudioUi("audioUnavailable");
  notifyServiceFailure("runtime");
}

function getCapabilities() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return {
    width: stage?.clientWidth || window.innerWidth,
    deviceMemory: navigator.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency,
    saveData: Boolean(connection?.saveData)
  };
}

function applyTier(tier) {
  if (!renderer || !world) return;
  currentTier = tier;
  const ratio = window.devicePixelRatio || 1;
  const cap = tier === "cinematic" ? 1.6 : tier === "balanced" ? 1.2 : 0.85;
  renderer.setPixelRatio(Math.min(ratio, cap));
  renderer.shadowMap.enabled = tier !== "low";
  world.setQuality(tier);
  resizeRenderer();
}

function setQualityMode(mode, persist = true) {
  if (!QUALITY_MODES.includes(mode)) return;
  qualityMode = mode;
  qualityGovernor = createQualityGovernor({ mode, capabilities: getCapabilities() });
  if (qualitySelect) qualitySelect.value = mode;
  if (persist) storageWrite("veyrost:3d-quality:v1", mode);
  applyTier(qualityGovernor.snapshot().tier);
}

function setReducedMotion(value, persist = true) {
  reducedMotion = Boolean(value);
  if (reducedMotionInput) reducedMotionInput.checked = reducedMotion;
  world?.setReducedMotion(reducedMotion);
  if (persist) storageWrite("veyrost:3d-reduced-motion:v1", String(reducedMotion));
  refreshUi();
  return reducedMotion;
}

function updateAudioUi(statusKey = audioEnabled ? "audioEnabledNotice" : "audioMutedNotice") {
  if (audioButton) {
    audioButton.setAttribute("aria-pressed", String(audioEnabled));
    audioButton.textContent = translateService(language, audioEnabled ? "audioMute" : "audioEnable");
  }
  if (audioStatus) audioStatus.textContent = translateService(language, statusKey);
}

function setDialogueCaption(cue) {
  if (!dialogueCaption) return;
  if (!cue) {
    dialogueCaption.textContent = translateService(language, "dialogueReady");
    return;
  }
  const speakerKey = cue.actor === "assistant" ? "speakerAssistant" : "speakerTechnician";
  dialogueCaption.textContent = translateService(language, speakerKey) + ": " + cue.text;
}

function formatTranscriptTime(seconds) {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(wholeSeconds / 60);
  const remainder = wholeSeconds % 60;
  return String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
}

function renderDialogueTranscript() {
  if (!transcriptList) return;
  const fragment = document.createDocumentFragment();
  const cues = getDialogueScript(language);
  for (const cue of cues) {
    const entry = document.createElement("li");
    entry.className = "transcript-entry";
    entry.dataset.cueId = cue.id;

    const meta = document.createElement("div");
    meta.className = "transcript-meta";
    const timestamp = document.createElement("span");
    timestamp.className = "transcript-time";
    timestamp.textContent = formatTranscriptTime(cue.at);
    const speaker = document.createElement("span");
    speaker.className = "transcript-speaker";
    speaker.textContent = translateService(language, cue.actor === "assistant" ? "speakerAssistant" : "speakerTechnician");
    meta.append(timestamp, speaker);

    const stageLabel = document.createElement("p");
    stageLabel.className = "transcript-stage";
    stageLabel.textContent = translateService(language, "stage." + cue.stage);
    const dialogue = document.createElement("p");
    dialogue.className = "transcript-text";
    dialogue.textContent = cue.text;
    entry.append(meta, stageLabel, dialogue);
    fragment.append(entry);
  }
  transcriptList.replaceChildren(fragment);
  transcriptEntries = Array.from(transcriptList.children);
  if (transcriptCount) {
    transcriptCount.textContent = translateService(language, "transcriptCount").replace("{count}", String(cues.length));
  }
}

function updateDialogueTranscript(state) {
  if (!transcriptEntries.length) return;
  const cue = getActiveDialogueCue(state, language);
  for (const entry of transcriptEntries) {
    const active = entry.dataset.cueId === cue?.id;
    const alreadyActive = entry.getAttribute("aria-current") === "step";
    if (active && !alreadyActive) entry.setAttribute("aria-current", "step");
    else if (!active && alreadyActive) entry.removeAttribute("aria-current");
  }
}

function setServiceLanguage(requestedLanguage) {
  if (serviceEmbed.embedded) return language;
  const selected = normalizeServiceLanguage(requestedLanguage);
  if (selected === language) {
    syncLanguageButtons();
    return language;
  }
  language = selected;
  document.documentElement.lang = language === "tj" ? "tg" : language;
  document.documentElement.dataset.language = language;
  applyServiceTranslations(document, language);
  renderDialogueTranscript();
  document.title = translateService(language, "pageTitle") + " · VEYROST";
  canvas?.setAttribute("aria-label", translateService(language, "canvasLabel"));
  syncLanguageButtons();
  storageWrite("veyrost-language", language);

  if (runtimeFailed || (errorMessage && !errorMessage.hidden)) {
    const message = translateService(language, runtimeFailed ? "runtimeError" : "webglError");
    if (errorMessage) errorMessage.textContent = message;
    if (stateLabel) stateLabel.textContent = message;
    if (notice) notice.textContent = message;
  } else if (world) {
    const state = world.getSnapshot();
    setDialogueCaption(state.running || state.time > 0 ? getDialogueCueAtTime(state.time, language) : null);
    refreshUi();
  } else {
    if (stateLabel) stateLabel.textContent = translateService(language, "initializing");
    if (notice) notice.textContent = translateService(language, "loadingAssets");
  }
  updateAudioUi();
  return language;
}

for (const button of languageButtons) {
  button.addEventListener("click", () => setServiceLanguage(button.dataset.serviceLanguage));
}
renderDialogueTranscript();

function updateServiceDiagnostics(state) {
  const diagnostics = getServiceDiagnostics(state?.time ?? 0, { reducedMotion });
  if (wireSummary) wireSummary.textContent = translateService(language, "wireSummary")
    .replace("{connected}", String(diagnostics.connectedCount));
  const wireKeys = { pending:"wirePending", connecting:"wireConnecting", connected:"wireConnected" };
  for (const row of wireRows) {
    const cable = diagnostics.cables[Number(row.dataset.wireIndex)];
    if (!cable) continue;
    const meter = row.querySelector("[data-wire-progress]");
    const stateNode = row.querySelector("[data-wire-state]");
    if (meter) {
      meter.value = Math.round(cable.progress * 100);
      meter.setAttribute("aria-label", translateService(language, "wireProgressLabel").replace("{number}", String(cable.index)));
    }
    if (stateNode) {
      stateNode.textContent = translateService(language, wireKeys[cable.status]);
      stateNode.dataset.status = cable.status;
    }
  }
  const menuKeys = { secured:"menuSecured", "under-repair":"menuUnderRepair", reinstalled:"menuReinstalled", verified:"menuVerified" };
  if (menuState) {
    menuState.textContent = translateService(language, menuKeys[diagnostics.menuState]);
    menuState.dataset.status = diagnostics.menuState;
  }
}

function processAudioState(state) {
  if (!state?.running) return;
  const cue = dialogueDirector.observe(state, language);
  if (cue) {
    setDialogueCaption(cue);
    if (audioEnabled && cue.speak) {
      const speech = audioEngine.speak(cue, language);
      audioEngine.playCharacterCue(cue);
      if (!speech.spoken && speech.reason === "voice-unavailable") updateAudioUi("voiceUnavailable");
    }
  }
  const events = audioTimeline.advance(state.time);
  if (audioEnabled) {
    for (const event of events) audioEngine.playEffect(event);
  }
}

function startSequence() {
  dialogueDirector.reset();
  audioTimeline.reset();
  setDialogueCaption(null);
  if (audioEnabled) void audioEngine.resume();
  world?.sequence.play();
  refreshUi();
}

function pauseSequence() {
  world?.sequence.pause();
  if (audioEnabled) void audioEngine.pause();
  refreshUi();
}

function resumeSequence() {
  if (audioEnabled) void audioEngine.resume();
  world?.sequence.resume();
  refreshUi();
}

function resetSequence() {
  world?.sequence.reset();
  dialogueDirector.reset();
  audioTimeline.reset();
  setDialogueCaption(null);
  if (audioEnabled) void audioEngine.pause();
  refreshUi();
}

async function toggleAudio() {
  if (audioTransition || runtimeFailed) return;
  audioTransition = true;
  if (audioButton) audioButton.disabled = true;
  try {
    if (audioEnabled) {
      await audioEngine.mute();
      audioEnabled = false;
      updateAudioUi("audioMutedNotice");
      return;
    }
    const result = await audioEngine.enable();
    audioEnabled = result.enabled;
    if (!audioEnabled) {
      updateAudioUi("audioUnavailable");
      return;
    }
    updateAudioUi(result.spatialAvailable ? "audioEnabledNotice" : "speechOnlyNotice");
    const state = world?.getSnapshot();
    if (state?.running) {
      const cue = getDialogueCueAtTime(state.time, language);
      if (cue) {
        setDialogueCaption(cue);
        if (cue.speak) {
          const speech = audioEngine.speak(cue, language);
          audioEngine.playCharacterCue(cue);
          if (!speech.spoken && speech.reason === "voice-unavailable") updateAudioUi("voiceUnavailable");
        }
      }
    }
  } finally {
    audioTransition = false;
    if (audioButton) audioButton.disabled = runtimeFailed;
  }
}

function refreshUi() {
  if (!world) return;
  let state = world.getSnapshot();
  const assetSummary = summarizeAssetStates(state.assets);
  const assetsSettled = assetSummary.settled;
  if (serviceEmbed.embedded && assetsSettled && !embedAutoStarted && !contextLost && !runtimeFailed) {
    dialogueDirector.reset();
    audioTimeline.reset();
    setDialogueCaption(null);
    world.sequence.play();
    embedAutoStarted = true;
    state = world.getSnapshot();
  }
  processAudioState(state);
  if (serviceEmbed.embedded && state.running && !startNotified) {
    startNotified = notifyServiceBridge(SERVICE_BRIDGE_MESSAGES.STARTED);
  }
  const label = contextLost
    ? translateService(language, "contextLost")
    : state.completed
    ? translateService(language, "complete")
    : state.running
      ? translateService(language, "stage." + state.stage)
      : !assetsSettled
        ? translateService(language, "loadingAssets")
        : state.time > 0
          ? translateService(language, "paused")
          : translateService(language, "ready");
  if (label !== lastStatus) {
    stateLabel.textContent = label;
    lastStatus = label;
  }
  progress.value = Math.round(state.progress * 100);
  progress.setAttribute("aria-valuetext", Math.round(state.progress * 100) + "%");
  updateServiceDiagnostics(state);
  updateDialogueTranscript(state);
  playButton.disabled = state.running || !assetsSettled;
  pauseButton.disabled = !assetsSettled || state.completed || (!state.running && state.time <= 0);
  pauseButton.textContent = state.running
    ? translateService(language, "pause")
    : translateService(language, "resume");
  resetButton.disabled = false;

  const loaded = assetSummary.loaded;
  const fallback = assetSummary.fallback;
  let noticeText;
  if (fallback > 0) noticeText = translateService(language, "assetFallback");
  else if (loaded === 3) noticeText = translateService(language, "ready");
  else noticeText = translateService(language, "loadingAssets") + " · " + loaded + "/3";
  if (serviceEmbed.embedded) noticeText += " · " + translateService(language, "embedNotice");
  notice.textContent = noticeText;

  if (reducedMotion) {
    notice.textContent += " · " + translateService(language, "reducedMotionNotice");
  }
  if (serviceEmbed.embedded && state.completed && !completionNotified) {
    completionNotified = notifyServiceBridge(SERVICE_BRIDGE_MESSAGES.COMPLETE);
  }
}

function resizeRenderer() {
  if (!renderer || !world || disposed) return;
  const width = Math.max(1, stage?.clientWidth || window.innerWidth);
  const height = Math.max(1, stage?.clientHeight || window.innerHeight);
  renderer.setSize(width, height, false);
  world.camera.aspect = width / height;
  world.camera.updateProjectionMatrix();
}

function stopLoop() {
  loopActive = false;
  if (frameId) cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = 0;
}

function render(now) {
  if (!loopActive || !renderer || !world || disposed || contextLost || runtimeFailed) return;
  frameId = requestAnimationFrame(render);
  const delta = lastFrame ? Math.min(Math.max((now - lastFrame) / 1000, 0), 0.033) : 0;
  lastFrame = now;
  try {
    world.update(delta);
    renderer.render(world.scene, world.camera);
    if (qualityMode === "auto" && delta > 0) {
      const changedTier = qualityGovernor.observe(delta * 1000);
      if (changedTier) applyTier(changedTier);
    }
    if (now - lastUiUpdate >= 180) {
      refreshUi();
      lastUiUpdate = now;
    }
  } catch (error) {
    console.error("VEYROST 3D service runtime failed.", error);
    showRuntimeFailure(error);
  }
}

function startLoop() {
  if (loopActive || !renderer || !world || disposed || contextLost || runtimeFailed || document.hidden) return;
  loopActive = true;
  lastFrame = 0;
  frameId = requestAnimationFrame(render);
}

function handleVisibilityChange() {
  if (document.hidden) {
    stopLoop();
    world?.sequence.pause();
    void audioEngine.pause();
    refreshUi();
  } else {
    if (audioEnabled) void audioEngine.resume();
    startLoop();
  }
}

function handleContextLost(event) {
  event.preventDefault();
  contextLost = true;
  notifyServiceFailure("runtime");
  stopLoop();
  world?.sequence.pause();
  void audioEngine.pause();
  setError(translateService(language, "contextLost"));
  stateLabel.textContent = translateService(language, "contextLost");
  lastStatus = stateLabel.textContent;
  refreshUi();
}

function handleContextRestored() {
  if (disposed || runtimeFailed) return;
  contextLost = false;
  renderer?.resetState?.();
  resizeRenderer();
  if (audioEnabled) void audioEngine.resume();
  setError("");
  startLoop();
  refreshUi();
}

function handleResize() {
  resizeRenderer();
  if (qualityMode === "auto") setQualityMode("auto", false);
}

function handleMotionChange(event) {
  if (storageRead("veyrost:3d-reduced-motion:v1") === null) setReducedMotion(event.matches, false);
}

function handleKeydown(event) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target;
  if (target?.matches?.("button,input,select,textarea,a,[contenteditable=true]")) return;
  if (serviceEmbed.embedded && world?.getSnapshot()?.completed) return;
  if (event.code === "Space") {
    event.preventDefault();
    const state = world?.getSnapshot();
    if (!state) return;
    if (state.running) pauseSequence();
    else if (state.time > 0 && !state.completed) resumeSequence();
    else startSequence();
  } else if (!serviceEmbed.embedded && event.key.toLowerCase() === "r") {
    resetSequence();
  }
}

function disposeRuntime() {
  if (disposed) return;
  disposed = true;
  stopLoop();
  resizeObserver?.disconnect();
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  if (typeof mediaQuery.removeEventListener === "function") mediaQuery.removeEventListener("change", handleMotionChange);
  else if (typeof mediaQuery.removeListener === "function") mediaQuery.removeListener(handleMotionChange);
  document.removeEventListener("keydown", handleKeydown);
  window.removeEventListener("resize", handleResize);
  canvas?.removeEventListener("webglcontextlost", handleContextLost);
  canvas?.removeEventListener("webglcontextrestored", handleContextRestored);
  world?.dispose();
  void audioEngine.dispose();
  renderer?.dispose();
  renderer = null;
  world = null;
}

async function boot() {
  try {
    const [THREE, loaderModule] = await Promise.all([
      import("three"),
      import("three/addons/loaders/GLTFLoader.js")
    ]);
    if (disposed) return;

    const isMobile = window.matchMedia?.("(max-width: 700px)").matches ?? false;
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isMobile,
      powerPreference: "high-performance",
      alpha: false,
      preserveDrawingBuffer: false
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    world = createServiceScene(THREE, new loaderModule.GLTFLoader(), notice);
    world.setReducedMotion(reducedMotion);
    audioButton.disabled = false;
    const camera = world.camera;
    const forward = new THREE.Vector3(0, 1, 0).sub(camera.position).normalize();
    audioEngine.setListener(
      [camera.position.x, camera.position.y, camera.position.z],
      [forward.x, forward.y, forward.z],
      [camera.up.x, camera.up.y, camera.up.z]
    );
    updateAudioUi();
    setDialogueCaption(null);
    qualitySelect.value = qualityMode;
    setQualityMode(qualityMode, false);

    playButton.addEventListener("click", startSequence);
    pauseButton.addEventListener("click", () => {
      const state = world.getSnapshot();
      if (state.running) pauseSequence();
      else if (state.time > 0 && !state.completed) resumeSequence();
    });
    resetButton.addEventListener("click", resetSequence);
    audioButton.addEventListener("click", () => { void toggleAudio(); });
    qualitySelect.addEventListener("change", () => setQualityMode(qualitySelect.value));
    reducedMotionInput.addEventListener("change", () => setReducedMotion(reducedMotionInput.checked));

    canvas.addEventListener("webglcontextlost", handleContextLost);
    canvas.addEventListener("webglcontextrestored", handleContextRestored);
    document.addEventListener("keydown", handleKeydown);
    window.addEventListener("resize", handleResize, { passive: true });

    if (typeof ResizeObserver === "function") {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(stage);
    }

    if (typeof mediaQuery.addEventListener === "function") mediaQuery.addEventListener("change", handleMotionChange);
    else if (typeof mediaQuery.addListener === "function") mediaQuery.addListener(handleMotionChange);

    resizeRenderer();
    loading.classList.add("is-hidden");
    loading.setAttribute("aria-hidden", "true");
    if (serviceEmbed.embedded) notifyServiceBridge(SERVICE_BRIDGE_MESSAGES.READY);
    refreshUi();
    startLoop();
  } catch (error) {
    console.error("VEYROST 3D service simulation failed to initialize.", error);
    showStartupFailure(error);
    disposeRuntime();
  }
}

document.addEventListener("visibilitychange", handleVisibilityChange);
window.addEventListener("pagehide", event => {
  if (event.persisted) {
    stopLoop();
    world?.sequence.pause();
    return;
  }
  disposeRuntime();
});
window.addEventListener("pageshow", event => {
  if (event.persisted && !disposed) startLoop();
});

void boot();
