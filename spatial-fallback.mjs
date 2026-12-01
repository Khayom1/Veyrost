const DEFAULT_MESSAGE = "3D ENGINE UNAVAILABLE. CHECK NETWORK OR WEBGL SUPPORT, THEN RETRY.";

export function showSpatialFallback({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  message = DEFAULT_MESSAGE
} = {}) {
  const status = documentRef?.querySelector?.("#spatial-status");
  if (status) {
    status.textContent = message;
    status.setAttribute?.("role", "alert");
    status.setAttribute?.("aria-live", "assertive");
    status.setAttribute?.("data-state", "error");
  }

  const auraButton = documentRef?.querySelector?.("#aura-toggle");
  if (auraButton) {
    auraButton.disabled = true;
    auraButton.setAttribute?.("aria-describedby", "spatial-status");
  }

  const simulationButton = documentRef?.querySelector?.("#simulation-toggle");
  if (simulationButton) simulationButton.disabled = true;

  const actions = documentRef?.querySelector?.(".actions");
  if (!actions || documentRef?.querySelector?.("#spatial-retry")) return;

  const retryButton = documentRef.createElement?.("button");
  if (!retryButton) return;
  retryButton.id = "spatial-retry";
  retryButton.type = "button";
  retryButton.className = "primary";
  retryButton.textContent = "RETRY 3D";
  retryButton.setAttribute?.("aria-label", "Retry loading the 3D spatial engine");
  retryButton.addEventListener?.("click", () => windowRef?.location?.reload?.());
  actions.append?.(retryButton);
}

export function clearSpatialFallback({ documentRef = globalThis.document } = {}) {
  documentRef?.querySelector?.("#spatial-retry")?.remove?.();

  const status = documentRef?.querySelector?.("#spatial-status");
  if (status) {
    status.setAttribute?.("role", "status");
    status.setAttribute?.("aria-live", "polite");
    status.removeAttribute?.("data-state");
  }

  const auraButton = documentRef?.querySelector?.("#aura-toggle");
  if (auraButton) {
    auraButton.disabled = false;
    auraButton.removeAttribute?.("aria-describedby");
  }

  const simulationButton = documentRef?.querySelector?.("#simulation-toggle");
  if (simulationButton) simulationButton.disabled = false;
}
