import { AuraController } from "./aura-engine.mjs";
import { SpatialWorldController } from "./spatial-world.mjs?v=20261202-locale1";
import { showSpatialFallback } from "./spatial-fallback.mjs?v=20261202-locale1";
import { createSpatialPauseControl } from "./spatial-pause.mjs?v=20261202-locale1";
import { SPATIAL_LANGUAGE_COPY } from "./spatial-language.mjs?v=20261202-locale1";

const mount = document.querySelector("#spatial-world");
const status = document.querySelector("#spatial-status");
const auraButton = document.querySelector("#aura-toggle");
const video = document.querySelector("#aura-camera");
const cursor = document.querySelector("#aura-pointer");
const resetButton = document.querySelector("#reset-layout");
const simulationButton = document.querySelector("#simulation-toggle");
let world;
let aura;
let pauseControl;

function setStatus(message) {
  if (status) status.textContent = String(message || "READY").toUpperCase();
}

function readPreferredLanguage() {
  try {
    const saved = window.localStorage?.getItem("veyrost-language");
    if (["en", "ru", "tj"].includes(saved)) return saved;
  } catch (_) {
    // Restricted browser storage must not block Spatial Lab startup.
  }
  const documentLanguage = document.documentElement.lang || "en";
  if (documentLanguage === "tg") return "tj";
  return ["en", "ru"].includes(documentLanguage) ? documentLanguage : "en";
}

let language = readPreferredLanguage();
document.documentElement.lang = language === "tj" ? "tg" : language;
document.documentElement.dataset.language = language;

function navigate(target) {
  const routes = {
    home: "index.html",
    projects: "projects.html",
    "ai-systems": "research.html",
    matter: "matter-lab.html",
    founder: "company.html",
    contact: "contact.html"
  };
  const route = routes[target];
  if (route) window.location.assign(route);
}

let lastStatusKey = "status";
const controller = new SpatialWorldController({
  mount,
  language,
  onNavigate: navigate,
  onStatus: state => {
    const messages = {
      "maintenance-started": "repairing",
      "service-cancelled": "repairCancelled",
      "service-failed": "repairFailed",
      "service-unavailable": "repairUnavailable",
      "protected-interface-restored": "repairComplete"
    };
    const key = messages[state] || (state === "ready" ? "status" : null);
    if (key) {
      lastStatusKey = key;
      setStatus(controller.copy?.[key] ?? state);
    } else {
      lastStatusKey = null;
      setStatus(state);
    }
  }
});

// Localize the static route before WebGL initialization can fail.
controller.setLanguage(language);

const onLanguageChange = event => {
  const next = event?.detail?.language;
  if (!["en", "ru", "tj"].includes(next)) return;
  language = next;
  controller.setLanguage(language);
  pauseControl?.setLanguage(language, controller.copy);
  const canvas = document.querySelector("#spatial-world canvas");
  canvas?.setAttribute("aria-label", SPATIAL_LANGUAGE_COPY[next].canvasLabel);
  if (status?.dataset?.state === "error") return;
  if (event?.detail?.persisted === false) {
    lastStatusKey = null;
    setStatus(SPATIAL_LANGUAGE_COPY[next].preferenceNotSaved);
  } else if (lastStatusKey) {
    setStatus(controller.copy?.[lastStatusKey] ?? controller.copy?.status ?? "READY");
  }
};
window.addEventListener("veyrost:languagechange", onLanguageChange);

try {
  world = controller.start();
} catch (error) {
  try {
    controller.destroy();
  } catch (cleanupError) {
    console.error("VEYROST spatial engine cleanup failed.", cleanupError);
  }
  showSpatialFallback({ kind: "startup", language });
  console.error("VEYROST spatial engine could not start.", error);
}

export const spatialReady = Boolean(world);
if (world?.copy?.status) setStatus(world.copy.status);

pauseControl = world && simulationButton
  ? createSpatialPauseControl({ world, button: simulationButton, language, labels: world.copy })
  : null;
const setAuraPaused = paused => {
  if (pauseControl) pauseControl.setAuraPaused(paused);
  else world?.setPaused(paused);
};

if (world && video && cursor && auraButton) {
  aura = new AuraController({
    video,
    cursor,
    onStatus: (state, message) => {
      const active = state === "active" || state === "paused";
      auraButton.setAttribute("aria-pressed", String(active));
      auraButton.textContent = active ? world.copy.auraOn : world.copy.auraOff;
      auraButton.disabled = state === "starting" || state === "loading";
      setAuraPaused(state === "paused");
      if (message) {
        lastStatusKey = null;
        setStatus(message);
      } else if (state === "off") {
        lastStatusKey = "status";
        setStatus(world.copy.status);
      }
    },
    onGesture: (name, detail = {}) => {
      if (name === "pinch-start" && Number.isFinite(detail.x) && Number.isFinite(detail.y)) {
        world.beginHandPress(detail.x, detail.y);
      }
      if (name === "pinch-end" && Number.isFinite(detail.x) && Number.isFinite(detail.y)) {
        world.endHandPress(detail.x, detail.y);
      }
      if (["pinch-cancel", "cancel", "hand-lost"].includes(name)) world.onHandLost();
      if (name === "emergency-pause") setAuraPaused(true);
      if (name === "resume") setAuraPaused(false);
    },
    onCursorMove: ({ x, y }) => world.onHandMove(x, y)
  });

  auraButton.addEventListener("click", async () => {
    if (aura.active) {
      await aura.stop();
      world.onHandLost();
      return;
    }
    try {
      await aura.start();
    } catch (error) {
      lastStatusKey = null;
      setStatus(error?.message || "AURA COULD NOT START");
    }
  });
}

resetButton?.addEventListener("click", () => {
  world?.resetLayout();
  lastStatusKey = "resetStatus";
  setStatus(SPATIAL_LANGUAGE_COPY[language].resetStatus);
});

window.addEventListener("pagehide", () => {
  window.removeEventListener("veyrost:languagechange", onLanguageChange);
  pauseControl?.destroy();
  world?.destroy();
  void aura?.stop({ notify: false });
}, { once: true });
