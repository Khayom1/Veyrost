import { createServiceScene } from "./scene.js";
import { createQualityGovernor, QUALITY_MODES } from "./quality.mjs";
import { summarizeAssetStates } from "./asset-state.mjs";
import {
  applyServiceTranslations,
  readServiceLanguage,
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

const safeStorage = (() => {
  try { return window.localStorage; } catch (_) { return null; }
})();
const language = readServiceLanguage(safeStorage, document.documentElement.lang || "en");
document.documentElement.lang = language === "tj" ? "tg" : language;
document.documentElement.dataset.language = language;
applyServiceTranslations(document, language);
canvas?.setAttribute("aria-label", translateService(language, "canvasLabel"));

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

function setError(message) {
  if (errorMessage) {
    errorMessage.hidden = !message;
    errorMessage.textContent = message || "";
  }
}

function showStartupFailure(error) {
  if (loading) loading.classList.add("is-hidden");
  setError(translateService(language, "webglError"));
  stateLabel.textContent = translateService(language, "webglError");
  notice.textContent = error?.message || translateService(language, "webglError");
  playButton.disabled = true;
  pauseButton.disabled = true;
  resetButton.disabled = true;
  qualitySelect.disabled = true;
  reducedMotionInput.disabled = true;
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

function refreshUi() {
  if (!world) return;
  const state = world.getSnapshot();
  const assetSummary = summarizeAssetStates(state.assets);
  const assetsSettled = assetSummary.settled;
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
  playButton.disabled = state.running || !assetsSettled;
  pauseButton.disabled = !state.running;
  resetButton.disabled = false;

  const loaded = assetSummary.loaded;
  const fallback = assetSummary.fallback;
  if (fallback > 0) notice.textContent = translateService(language, "assetFallback");
  else if (loaded === 3) notice.textContent = translateService(language, "ready");
  else notice.textContent = translateService(language, "loadingAssets") + " · " + loaded + "/3";

  if (reducedMotion) {
    notice.textContent += " · " + translateService(language, "reducedMotionNotice");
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
  if (!loopActive || !renderer || !world || disposed || contextLost) return;
  frameId = requestAnimationFrame(render);
  const delta = lastFrame ? Math.min(Math.max((now - lastFrame) / 1000, 0), 0.033) : 0;
  lastFrame = now;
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
}

function startLoop() {
  if (loopActive || !renderer || !world || disposed || contextLost || document.hidden) return;
  loopActive = true;
  lastFrame = 0;
  frameId = requestAnimationFrame(render);
}

function handleVisibilityChange() {
  if (document.hidden) {
    stopLoop();
    world?.sequence.pause();
    refreshUi();
  } else {
    startLoop();
  }
}

function handleContextLost(event) {
  event.preventDefault();
  contextLost = true;
  stopLoop();
  world?.sequence.pause();
  setError(translateService(language, "contextLost"));
  stateLabel.textContent = translateService(language, "contextLost");
  lastStatus = stateLabel.textContent;
  refreshUi();
}

function handleContextRestored() {
  if (disposed) return;
  contextLost = false;
  renderer?.resetState?.();
  resizeRenderer();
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
  if (event.code === "Space") {
    event.preventDefault();
    const state = world?.getSnapshot();
    if (!state) return;
    if (state.running) world.sequence.pause();
    else if (state.time > 0 && !state.completed) world.sequence.resume();
    else world.sequence.play();
    refreshUi();
  } else if (event.key.toLowerCase() === "r") {
    world?.sequence.reset();
    refreshUi();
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
    qualitySelect.value = qualityMode;
    setQualityMode(qualityMode, false);

    playButton.addEventListener("click", () => {
      world.sequence.play();
      refreshUi();
    });
    pauseButton.addEventListener("click", () => {
      world.sequence.pause();
      refreshUi();
    });
    resetButton.addEventListener("click", () => {
      world.sequence.reset();
      refreshUi();
    });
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
