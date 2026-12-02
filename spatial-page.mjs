import { AuraController } from "./aura-engine.mjs";
import { SpatialWorldController } from "./spatial-world.mjs?v=20261202-robot-dialogue2";
import { showSpatialFallback } from "./spatial-fallback.mjs?v=20261202-controls1";
import { createSpatialPauseControl } from "./spatial-pause.mjs?v=20261202-controls1";

const mount = document.querySelector("#spatial-world");
const status = document.querySelector("#spatial-status");
const auraButton = document.querySelector("#aura-toggle");
const video = document.querySelector("#aura-camera");
const cursor = document.querySelector("#aura-pointer");
const resetButton = document.querySelector("#reset-layout");
const simulationButton = document.querySelector("#simulation-toggle");
let world;
let aura;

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

const language = readPreferredLanguage();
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
    const key = messages[state];
    setStatus(key ? controller.copy?.[key] ?? state : state === "ready" ? controller.copy?.status ?? "3D SPATIAL MODE ACTIVE" : state);
  }
});

// Localize the static route before WebGL initialization can fail.
controller.setLanguage(language);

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

const pauseControl = world && simulationButton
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
      if (message) setStatus(message);
      else if (state === "off") setStatus("3D SPATIAL MODE ACTIVE");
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
      setStatus(error?.message || "AURA COULD NOT START");
    }
  });
}

resetButton?.addEventListener("click", () => {
  world?.resetLayout();
  setStatus("SPATIAL LAYOUT RESET");
});

window.addEventListener("pagehide", () => {
  pauseControl?.destroy();
  world?.destroy();
  void aura?.stop({ notify: false });
}, { once: true });
