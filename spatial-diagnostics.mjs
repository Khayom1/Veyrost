const COPY = Object.freeze({
  en: Object.freeze({
    show: "DEVICE CHECK",
    hide: "CLOSE CHECK",
    showLabel: "Open device readiness diagnostics",
    hideLabel: "Close device readiness diagnostics",
    heading: "DEVICE READINESS",
    intro: "Checks run locally. Camera permission is never requested.",
    refresh: "RUN CHECKS",
    summary: "5 local checks complete.",
    labels: ["WebGL 2", "Secure context", "Camera API (permission not requested)", "Local storage access", "Reduced motion preference"],
    values: {
      available: "Available",
      unavailable: "Unavailable",
      secureRequired: "HTTPS required",
      secure: "Secure",
      insecure: "Not secure",
      accessible: "Accessible",
      restricted: "Restricted",
      enabled: "Enabled",
      disabled: "Disabled"
    }
  }),
  ru: Object.freeze({
    show: "ПРОВЕРКА",
    hide: "ЗАКРЫТЬ",
    showLabel: "Открыть диагностику готовности устройства",
    hideLabel: "Закрыть диагностику готовности устройства",
    heading: "ГОТОВНОСТЬ УСТРОЙСТВА",
    intro: "Проверки выполняются локально. Разрешение камеры не запрашивается.",
    refresh: "ПОВТОРИТЬ ПРОВЕРКУ",
    summary: "Выполнено 5 локальных проверок.",
    labels: ["WebGL 2", "Защищённый контекст", "API камеры (без запроса разрешения)", "Доступ к локальному хранилищу", "Режим уменьшения движения"],
    values: {
      available: "Доступен",
      unavailable: "Недоступен",
      secureRequired: "Требуется HTTPS",
      secure: "Защищённый",
      insecure: "Незащищённый",
      accessible: "Доступно",
      restricted: "Ограничено",
      enabled: "Включён",
      disabled: "Выключен"
    }
  }),
  tj: Object.freeze({
    show: "САНҶИШ",
    hide: "ПӮШИДАН",
    showLabel: "Кушодани ташхиси омодагии дастгоҳ",
    hideLabel: "Пӯшидани ташхиси омодагии дастгоҳ",
    heading: "ОМОДАГИИ ДАСТГОҲ",
    intro: "Санҷишҳо дар ҳамин дастгоҳ иҷро мешаванд. Иҷозати камера дархост намешавад.",
    refresh: "АЗ НАВ САНҶ",
    summary: "5 санҷиши маҳаллӣ анҷом ёфт.",
    labels: ["WebGL 2", "Пайвасти муҳофизатшуда", "API-и камера (бе дархости иҷозат)", "Дастрасӣ ба хотираи маҳаллӣ", "Реҷаи камҳаракатӣ"],
    values: {
      available: "Дастрас",
      unavailable: "Дастрас нест",
      secureRequired: "HTTPS лозим аст",
      secure: "Муҳофизатшуда",
      insecure: "Муҳофизатнашуда",
      accessible: "Дастрас",
      restricted: "Маҳдуд",
      enabled: "Фаъол",
      disabled: "Ғайрифаъол"
    }
  })
});

function resolveLanguage(documentRef, windowRef) {
  const supported = value => ["en", "ru", "tj"].includes(value) ? value : null;
  const dataset = supported(documentRef?.documentElement?.dataset?.language);
  if (dataset) return dataset;
  try {
    const saved = supported(windowRef?.localStorage?.getItem("veyrost-language"));
    if (saved) return saved;
  } catch (_) {
    // Restricted storage must not block diagnostics.
  }
  const htmlLanguage = String(documentRef?.documentElement?.lang || "").toLowerCase();
  if (htmlLanguage === "tg") return "tj";
  return supported(htmlLanguage) || "en";
}

export function inspectSpatialCapabilities({
  windowRef = globalThis.window,
  documentRef = globalThis.document,
  navigatorRef = globalThis.navigator
} = {}) {
  let webgl2 = false;
  try {
    const canvas = documentRef?.createElement?.("canvas");
    const context = canvas?.getContext?.("webgl2");
    webgl2 = Boolean(context);
    context?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
  } catch (_) {
    webgl2 = false;
  }

  let secureContext = windowRef?.isSecureContext === true;
  try {
    const hostname = windowRef?.location?.hostname;
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
      secureContext = true;
    }
  } catch (_) {
    // An unavailable location does not imply a secure context.
  }

  let cameraApi = false;
  try {
    cameraApi = typeof navigatorRef?.mediaDevices?.getUserMedia === "function";
  } catch (_) {
    cameraApi = false;
  }

  let storageAccessible = false;
  try {
    const storage = windowRef?.localStorage;
    storageAccessible = typeof storage?.getItem === "function";
    if (storageAccessible) storage.getItem("veyrost-language");
  } catch (_) {
    storageAccessible = false;
  }

  let reducedMotion = null;
  try {
    const preference = windowRef?.matchMedia?.("(prefers-reduced-motion: reduce)");
    reducedMotion = typeof preference?.matches === "boolean" ? preference.matches : null;
  } catch (_) {
    reducedMotion = null;
  }

  return Object.freeze({ webgl2, secureContext, cameraApi, storageAccessible, reducedMotion });
}

export function mountSpatialDiagnostics({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  navigatorRef = globalThis.navigator
} = {}) {
  const toggle = documentRef?.querySelector?.("#spatial-diagnostics-toggle");
  const panel = documentRef?.querySelector?.("#spatial-diagnostics");
  const heading = documentRef?.querySelector?.("#spatial-diagnostics-title");
  const intro = documentRef?.querySelector?.("#spatial-diagnostics-intro");
  const summary = documentRef?.querySelector?.("#spatial-diagnostics-summary");
  const list = documentRef?.querySelector?.("#spatial-diagnostics-results");
  const refreshButton = documentRef?.querySelector?.("#spatial-diagnostics-refresh");
  const closeButton = documentRef?.querySelector?.("#spatial-diagnostics-close");
  if (!toggle || !panel || !heading || !intro || !summary || !list || !refreshButton) return null;

  let language = resolveLanguage(documentRef, windowRef);
  let copy = COPY[language];
  let destroyed = false;

  function refresh() {
    if (destroyed) return null;
    const capabilities = inspectSpatialCapabilities({ windowRef, documentRef, navigatorRef });
    const values = copy.values;
    const rows = [
      [copy.labels[0], capabilities.webgl2 ? values.available : values.unavailable, capabilities.webgl2],
      [copy.labels[1], capabilities.secureContext ? values.secure : values.insecure, capabilities.secureContext],
      [
        copy.labels[2],
        !capabilities.secureContext ? values.secureRequired : capabilities.cameraApi ? values.available : values.unavailable,
        capabilities.secureContext && capabilities.cameraApi
      ],
      [copy.labels[3], capabilities.storageAccessible ? values.accessible : values.restricted, capabilities.storageAccessible],
      [
        copy.labels[4],
        capabilities.reducedMotion === null ? values.unavailable : capabilities.reducedMotion ? values.enabled : values.disabled,
        capabilities.reducedMotion === null ? "unknown" : true
      ]
    ];

    list.replaceChildren();
    for (const [label, value, ready] of rows) {
      const item = documentRef.createElement("li");
      const name = documentRef.createElement("span");
      const result = documentRef.createElement("strong");
      item.dataset.state = ready === "unknown" ? "unknown" : ready ? "available" : "attention";
      name.textContent = label;
      result.textContent = value;
      item.append(name, result);
      list.append(item);
    }
    summary.textContent = copy.summary;
    return capabilities;
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? copy.hideLabel : copy.showLabel);
    toggle.textContent = open ? copy.hide : copy.show;
    if (closeButton) {
      closeButton.textContent = copy.hide;
      closeButton.setAttribute("aria-label", copy.hideLabel);
    }
    if (open) heading.focus?.();
  }

  function setLanguage(nextLanguage) {
    if (destroyed || !COPY[nextLanguage]) return false;
    language = nextLanguage;
    copy = COPY[language];
    heading.textContent = copy.heading;
    intro.textContent = copy.intro;
    refreshButton.textContent = copy.refresh;
    if (closeButton) {
      closeButton.textContent = copy.hide;
      closeButton.setAttribute("aria-label", copy.hideLabel);
    }
    toggle.setAttribute("aria-label", panel.hidden ? copy.showLabel : copy.hideLabel);
    toggle.textContent = panel.hidden ? copy.show : copy.hide;
    refresh();
    return true;
  }

  const onLanguageChange = event => setLanguage(event?.detail?.language);
  const onToggle = () => setOpen(panel.hidden);
  const onClose = () => {
    setOpen(false);
    toggle.focus?.();
  };
  const onRefresh = () => refresh();
  const onKeyDown = event => {
    if (event.key === "Escape" && !panel.hidden) {
      event.preventDefault?.();
      setOpen(false);
      toggle.focus?.();
    }
  };

  toggle.addEventListener("click", onToggle);
  closeButton?.addEventListener?.("click", onClose);
  refreshButton.addEventListener("click", onRefresh);
  panel.addEventListener("keydown", onKeyDown);
  windowRef?.addEventListener?.("veyrost:languagechange", onLanguageChange);
  setLanguage(language);
  setOpen(false);

  return {
    refresh,
    setLanguage,
    get open() { return !panel.hidden; },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      toggle.removeEventListener("click", onToggle);
      closeButton?.removeEventListener?.("click", onClose);
      refreshButton.removeEventListener("click", onRefresh);
      panel.removeEventListener("keydown", onKeyDown);
      windowRef?.removeEventListener?.("veyrost:languagechange", onLanguageChange);
      panel.hidden = true;
    }
  };
}
