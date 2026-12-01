const FALLBACK_COPY = Object.freeze({
  en: Object.freeze({
    unavailable: "3D ENGINE UNAVAILABLE. CHECK NETWORK OR WEBGL SUPPORT, THEN RETRY.",
    startup: "3D ENGINE COULD NOT START. CHECK WEBGL SUPPORT, THEN RETRY.",
    timeout: "3D ENGINE IS TAKING TOO LONG TO LOAD. CHECK NETWORK OR WEBGL SUPPORT, THEN RETRY.",
    retry: "RETRY 3D",
    retryLabel: "Retry loading the 3D spatial engine"
  }),
  ru: Object.freeze({
    unavailable: "3D-ДВИЖОК НЕДОСТУПЕН. ПРОВЕРЬТЕ СЕТЬ ИЛИ ПОДДЕРЖКУ WEBGL, ЗАТЕМ ПОВТОРИТЕ ПОПЫТКУ.",
    startup: "НЕ УДАЛОСЬ ЗАПУСТИТЬ 3D-ДВИЖОК. ПРОВЕРЬТЕ ПОДДЕРЖКУ WEBGL И ПОВТОРИТЕ ПОПЫТКУ.",
    timeout: "3D-ДВИЖОК ЗАГРУЖАЕТСЯ СЛИШКОМ ДОЛГО. ПРОВЕРЬТЕ СЕТЬ ИЛИ WEBGL, ЗАТЕМ ПОВТОРИТЕ ПОПЫТКУ.",
    retry: "ПОВТОРИТЬ 3D",
    retryLabel: "Повторить загрузку пространственного 3D-движка"
  }),
  tj: Object.freeze({
    unavailable: "МУҲАРРИКИ 3D ДАСТРАС НЕСТ. ПАЙВАСТИРО БАРРАСӢ КУН ВА WEBGL-РО САНҶ, СИПАС АЗ НАВ КӮШИШ КУН.",
    startup: "МУҲАРРИКИ 3D ОҒОЗ НАШУД. ДАСТГИРИИ WEBGL-РО САНҶ ВА АЗ НАВ КӮШИШ КУН.",
    timeout: "БОРКУНИИ МУҲАРРИКИ 3D ХЕЛЕ ТӮЛ КАШИД. ПАЙВАСТИРО БАРРАСӢ КУН ВА WEBGL-РО САНҶ.",
    retry: "3D-РО АЗ НАВ КУШО",
    retryLabel: "Боркунии муҳити фазоии 3D-ро аз нав оғоз кун"
  })
});

function resolveLanguage(documentRef, windowRef, language) {
  const supported = value => ["en", "ru", "tj"].includes(value) ? value : null;
  const explicit = supported(language);
  if (explicit) return explicit;

  const datasetLanguage = supported(documentRef?.documentElement?.dataset?.language);
  if (datasetLanguage) return datasetLanguage;

  try {
    const saved = supported(windowRef?.localStorage?.getItem("veyrost-language"));
    if (saved) return saved;
  } catch (_) {
    // Restricted browser storage must not block the recovery interface.
  }

  const htmlLanguage = String(documentRef?.documentElement?.lang || "").toLowerCase();
  if (htmlLanguage === "tg") return "tj";
  return supported(htmlLanguage) || "en";
}

export function showSpatialFallback({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  message,
  kind = "unavailable",
  language
} = {}) {
  const locale = resolveLanguage(documentRef, windowRef, language);
  const copy = FALLBACK_COPY[locale];
  const fallbackMessage = typeof message === "string" && message.trim()
    ? message
    : copy[kind] || copy.unavailable;
  const status = documentRef?.querySelector?.("#spatial-status");
  if (status) {
    status.textContent = fallbackMessage;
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
  retryButton.textContent = copy.retry;
  retryButton.setAttribute?.("aria-label", copy.retryLabel);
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
