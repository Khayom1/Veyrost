export const QUALITY_TIERS = Object.freeze(["low", "balanced", "cinematic"]);
export const QUALITY_MODES = Object.freeze(["auto", ...QUALITY_TIERS]);

const rank = Object.freeze({ low: 0, balanced: 1, cinematic: 2 });

export function normalizeQualityMode(mode) {
  if (!QUALITY_MODES.includes(mode)) throw new RangeError("Unsupported quality mode");
  return mode;
}

export function chooseAutoQuality({
  width = 1024,
  deviceMemory = 4,
  hardwareConcurrency = 4,
  saveData = false
} = {}) {
  const safeWidth = Number.isFinite(width) ? Math.max(0, width) : 1024;
  const memory = Number.isFinite(deviceMemory) ? deviceMemory : 4;
  const cores = Number.isFinite(hardwareConcurrency) ? hardwareConcurrency : 4;
  if (saveData || memory <= 2 || cores <= 2) return "low";
  if (safeWidth <= 700 || memory <= 4 || cores <= 4) return "balanced";
  if (safeWidth >= 1400 && memory >= 8 && cores >= 8) return "cinematic";
  return "balanced";
}

export function createQualityGovernor({
  mode = "auto",
  capabilities = {},
  initialTier
} = {}) {
  let selectedMode = normalizeQualityMode(mode);
  let tier = selectedMode === "auto"
    ? (initialTier && QUALITY_TIERS.includes(initialTier) ? initialTier : chooseAutoQuality(capabilities))
    : selectedMode;
  let averageFrameMs = null;
  let slowWindows = 0;
  let fastWindows = 0;
  let samples = 0;
  let windowTotal = 0;
  const windowSize = 30;

  const resetWindow = () => {
    averageFrameMs = null;
    slowWindows = 0;
    fastWindows = 0;
    samples = 0;
    windowTotal = 0;
  };
  const snapshot = () => Object.freeze({
    mode: selectedMode,
    tier,
    averageFrameMs,
    samples
  });

  return Object.freeze({
    snapshot,
    setMode(nextMode) {
      selectedMode = normalizeQualityMode(nextMode);
      resetWindow();
      tier = selectedMode === "auto" ? chooseAutoQuality(capabilities) : selectedMode;
      return snapshot();
    },
    observe(frameMs) {
      if (selectedMode !== "auto" || typeof frameMs !== "number" ||
          !Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 100) return null;

      windowTotal += frameMs;
      samples += 1;
      if (samples < windowSize) return null;

      averageFrameMs = windowTotal / samples;
      if (averageFrameMs > 28) {
        slowWindows += 1;
        fastWindows = 0;
      } else if (averageFrameMs < 15) {
        fastWindows += 1;
        slowWindows = 0;
      } else {
        slowWindows = 0;
        fastWindows = 0;
      }
      samples = 0;
      windowTotal = 0;

      if (slowWindows >= 2 && rank[tier] > 0) {
        tier = QUALITY_TIERS[rank[tier] - 1];
        resetWindow();
        return tier;
      }
      if (fastWindows >= 4 && rank[tier] < 2) {
        tier = QUALITY_TIERS[rank[tier] + 1];
        resetWindow();
        return tier;
      }
      return null;
    }
  });
}
