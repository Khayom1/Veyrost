import { showSpatialFallback } from "./spatial-fallback.mjs";

export async function bootstrapSpatialPage({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  loadPage = () => import("./spatial-page.mjs?v=20261201-fallback1"),
  logger = globalThis.console
} = {}) {
  try {
    await loadPage();
    return true;
  } catch (error) {
    showSpatialFallback({ documentRef, windowRef });
    logger?.error?.("VEYROST spatial engine failed to load.", error);
    return false;
  }
}

if (typeof document !== "undefined") {
  void bootstrapSpatialPage();
}
