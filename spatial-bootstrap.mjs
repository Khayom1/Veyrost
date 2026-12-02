import { clearSpatialFallback, showSpatialFallback } from "./spatial-fallback.mjs?v=20261202-locale1";
import { mountSpatialDiagnostics } from "./spatial-diagnostics.mjs?v=20261202-locale1";
import { mountSpatialLanguageSelector, SPATIAL_LANGUAGE_COPY } from "./spatial-language.mjs?v=20261202-locale1";

export const SPATIAL_STARTUP_TIMEOUT_MS = 15000;
export async function bootstrapSpatialPage({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  loadPage = () => import("./spatial-page.mjs?v=20261202-locale1"),
  logger = globalThis.console,
  timeoutMs = SPATIAL_STARTUP_TIMEOUT_MS,
  setTimeoutRef = globalThis.setTimeout,
  clearTimeoutRef = globalThis.clearTimeout
} = {}) {
  let languageControl = null;
  let diagnostics = null;
  try {
    languageControl = mountSpatialLanguageSelector({ documentRef, windowRef });
  } catch (error) {
    logger?.warn?.("VEYROST language selector could not initialize.", error);
  }
  try {
    diagnostics = mountSpatialDiagnostics({ documentRef, windowRef });
  } catch (error) {
    logger?.warn?.("VEYROST device diagnostics could not initialize.", error);
  }

  let fallbackKind = "unavailable";
  const onLanguageChange = event => {
    const status = documentRef?.querySelector?.("#spatial-status");
    const state = status?.getAttribute?.("data-state") ?? status?.dataset?.state;
    if (state !== "error") return;
    const language = event?.detail?.language;
    showSpatialFallback({ documentRef, windowRef, kind: fallbackKind, language });
    const retry = documentRef?.querySelector?.("#spatial-retry");
    const copy = SPATIAL_LANGUAGE_COPY[language];
    if (retry && copy) {
      retry.textContent = copy.retry;
      retry.setAttribute?.("aria-label", copy.retryLabel);
    }
  };
  windowRef?.addEventListener?.("veyrost:languagechange", onLanguageChange);
  windowRef?.addEventListener?.("pagehide", () => {
    windowRef?.removeEventListener?.("veyrost:languagechange", onLanguageChange);
    languageControl?.destroy();
    diagnostics?.destroy();
  }, { once: true });

  let timeoutId;
  let timedOut = false;
  const pagePromise = Promise.resolve().then(loadPage);
  pagePromise.then(module => {
    if (timedOut && module?.spatialReady !== false) clearSpatialFallback({ documentRef });
  }).catch(() => {});

  try {
    const duration = Number.isFinite(Number(timeoutMs)) ? Math.max(0, Number(timeoutMs)) : SPATIAL_STARTUP_TIMEOUT_MS;
    const module = await Promise.race([
      pagePromise,
      new Promise((_, reject) => {
        timeoutId = setTimeoutRef(() => {
          timedOut = true;
          reject(new Error("Spatial engine startup timed out."));
        }, duration);
      })
    ]);
    if (module?.spatialReady === false) throw new Error("Spatial engine could not start.");
    return true;
  } catch (error) {
    const timedOutError = error?.message?.includes("startup timed out") === true;
    const startupFailed = error?.message?.includes("could not start") === true;
    fallbackKind = timedOutError ? "timeout" : startupFailed ? "startup" : "unavailable";
    showSpatialFallback({ documentRef, windowRef, kind: fallbackKind });
    logger?.error?.("VEYROST spatial engine failed to load.", error);
    return false;
  } finally {
    if (timeoutId !== undefined) clearTimeoutRef(timeoutId);
  }
}

if (typeof document !== "undefined") void bootstrapSpatialPage();
