import { clearSpatialFallback, showSpatialFallback } from "./spatial-fallback.mjs?v=20261202-controls1";

export const SPATIAL_STARTUP_TIMEOUT_MS = 15000;
const TIMEOUT_MESSAGE = "3D ENGINE IS TAKING TOO LONG TO LOAD. CHECK NETWORK OR WEBGL SUPPORT, THEN RETRY.";

export async function bootstrapSpatialPage({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  loadPage = () => import("./spatial-page.mjs?v=20261202-controls1"),
  logger = globalThis.console,
  timeoutMs = SPATIAL_STARTUP_TIMEOUT_MS,
  setTimeoutRef = globalThis.setTimeout,
  clearTimeoutRef = globalThis.clearTimeout
} = {}) {
  let timeoutId;
  let timedOut = false;
  const pagePromise = Promise.resolve().then(loadPage);

  // A slow CDN may eventually recover after the watchdog has displayed Retry.
  // Only a successfully started page may remove that temporary failure UI.
  pagePromise.then(module => {
    if (timedOut && module?.spatialReady !== false) {
      clearSpatialFallback({ documentRef });
    }
  }).catch(() => {});

  try {
    const duration = Number.isFinite(Number(timeoutMs))
      ? Math.max(0, Number(timeoutMs))
      : SPATIAL_STARTUP_TIMEOUT_MS;
    const module = await Promise.race([
      pagePromise,
      new Promise((_, reject) => {
        timeoutId = setTimeoutRef(() => {
          timedOut = true;
          reject(new Error("Spatial engine startup timed out."));
        }, duration);
      })
    ]);
    if (module?.spatialReady === false) {
      throw new Error("Spatial engine could not start.");
    }
    return true;
  } catch (error) {
    const timedOutError = error?.message?.includes("startup timed out") === true;
    showSpatialFallback({
      documentRef,
      windowRef,
      message: timedOutError ? TIMEOUT_MESSAGE : undefined
    });
    logger?.error?.("VEYROST spatial engine failed to load.", error);
    return false;
  } finally {
    if (timeoutId !== undefined) clearTimeoutRef(timeoutId);
  }
}

if (typeof document !== "undefined") {
  void bootstrapSpatialPage();
}
