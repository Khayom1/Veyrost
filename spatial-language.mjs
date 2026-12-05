export const SPATIAL_LANGUAGE_COPY = Object.freeze({
  en: Object.freeze({
    title: "Spatial Workspace · VEYROST", label: "Language",
    preferenceNotSaved: "LANGUAGE CHANGED — THIS BROWSER COULD NOT SAVE THE PREFERENCE",
    spatialTitle: "VEYROST / SPATIAL INTERFACE", help: "Point to a panel. Pinch and drag to move it. Release to open.",
    worldLabel: "VEYROST three-dimensional workspace", canvasLabel: "Interactive VEYROST three-dimensional workspace",
    navLabel: "Keyboard navigation for Spatial Lab",
    nav: { home: "HOME", projects: "PROJECTS", aiSystems: "AI SYSTEMS", matter: "MATTER LAB", founder: "FOUNDER", contact: "CONTACT" , orders:"ORDERS", account:"ACCOUNT"},
    reset: "RESET LAYOUT", resetStatus: "SPATIAL LAYOUT RESET", exit: "EXIT 3D",
    auraOn: "AURA ON", auraOff: "AURA OFF", pause: "PAUSE", resume: "RESUME",
    pauseLabel: "Pause or resume the 3D simulation", diagnostics: "DEVICE CHECK",
    diagnosticsLabel: "Open device readiness diagnostics", serviceCrew: "SERVICE CREW",
    serviceCrewLabel: "Open the 3D service crew simulation", retry: "RETRY 3D",
    retryLabel: "Retry loading the 3D spatial engine"
  }),
  ru: Object.freeze({
    title: "Пространственная лаборатория · VEYROST", label: "Язык",
    preferenceNotSaved: "ЯЗЫК ИЗМЕНЁН — НЕ УДАЛОСЬ СОХРАНИТЬ НАСТРОЙКУ",
    spatialTitle: "VEYROST / ПРОСТРАНСТВЕННЫЙ ИНТЕРФЕЙС",
    help: "Укажите на панель. Зажмите и переместите её. Отпустите, чтобы открыть.",
    worldLabel: "Трёхмерное рабочее пространство VEYROST",
    canvasLabel: "Интерактивное трёхмерное рабочее пространство VEYROST",
    navLabel: "Клавиатурная навигация по Spatial Lab",
    nav: { home: "ГЛАВНАЯ", projects: "ПРОЕКТЫ", aiSystems: "СИСТЕМЫ ИИ", matter: "MATTER LAB", founder: "ОСНОВАТЕЛЬ", contact: "КОНТАКТЫ" , orders:"ЗАКАЗЫ", account:"АККАУНТ"},
    reset: "СБРОСИТЬ РАСКЛАДКУ", resetStatus: "РАСКЛАДКА ПРОСТРАНСТВА СБРОШЕНА",
    exit: "ВЫЙТИ ИЗ 3D", auraOn: "AURA ВКЛ", auraOff: "AURA ВЫКЛ",
    pause: "ПАУЗА", resume: "ПРОДОЛЖИТЬ", pauseLabel: "Приостановить или продолжить 3D-сцену",
    diagnostics: "ПРОВЕРКА", diagnosticsLabel: "Открыть диагностику готовности устройства",
    serviceCrew: "СЕРВИСНАЯ БРИГАДА", serviceCrewLabel: "Открыть 3D-симуляцию сервисной бригады",
    retry: "ПОВТОРИТЬ 3D", retryLabel: "Повторить загрузку пространственного 3D-движка"
  }),
  tj: Object.freeze({
    title: "Лабораторияи фазоӣ · VEYROST", label: "Забон",
    preferenceNotSaved: "ЗАБОН ИВАЗ ШУД — ТАНЗИМОТ ЗАХИРА НАШУД",
    spatialTitle: "VEYROST / МУҲИТИ ФАЗОӢ",
    help: "Ба панел ишора кун. Бо pinch онро ҳаракат деҳ. Барои кушодан раҳо кун.",
    worldLabel: "Муҳити кории сеандозаи VEYROST",
    canvasLabel: "Муҳити интерактивии сеандозаи VEYROST",
    navLabel: "Навигатсия бо клавиатура дар Spatial Lab",
    nav: { home: "АСОСӢ", projects: "ЛОИҲАҲО", aiSystems: "СИСТЕМАҲОИ AI", matter: "MATTER LAB", founder: "МУАССИС", contact: "ТАМОС" , orders:"ФАРМОИШҲО", account:"ҲИСОБ"},
    reset: "БАРҚАРОРИ ЧИДАШ", resetStatus: "ҶОЙГИРИИ ФАЗОӢ БА ҲОЛАТИ АВВАЛ БАРГАШТ",
    exit: "БАРОМАД АЗ 3D", auraOn: "AURA ФАЪОЛ", auraOff: "AURA ҒАЙРИФАЪОЛ",
    pause: "ТАВАҚҚУФ", resume: "ИДОМА", pauseLabel: "Таваққуф ё идомаи симулятсияи 3D",
    diagnostics: "САНҶИШ", diagnosticsLabel: "Кушодани ташхиси омодагии дастгоҳ",
    serviceCrew: "ДАСТАИ ХИЗМАТРАСОНӢ", serviceCrewLabel: "Кушодани симулятсияи дастаи хизматрасонии 3D",
    retry: "3D-РО АЗ НАВ КУШО", retryLabel: "Боркунии муҳити фазоии 3D-ро аз нав оғоз кун"
  })
});
const SUPPORTED = Object.freeze(["en", "ru", "tj"]);
const isSupported = value => SUPPORTED.includes(value);

function readDocumentLanguage(documentRef) {
  const dataset = documentRef?.documentElement?.dataset?.language;
  if (isSupported(dataset)) return dataset;
  const htmlLanguage = String(documentRef?.documentElement?.lang || "").toLowerCase();
  if (htmlLanguage === "tg") return "tj";
  return isSupported(htmlLanguage) ? htmlLanguage : "en";
}

export function readSpatialLanguage({ documentRef = globalThis.document, windowRef = globalThis.window } = {}) {
  try {
    const saved = windowRef?.localStorage?.getItem("veyrost-language");
    if (isSupported(saved)) return saved;
  } catch (_) {
    // Restricted storage must not block the Spatial Lab route.
  }
  return readDocumentLanguage(documentRef);
}

export function mountSpatialLanguageSelector({ documentRef = globalThis.document, windowRef = globalThis.window } = {}) {
  const select = documentRef?.querySelector?.("#spatial-language");
  const root = documentRef?.documentElement;
  if (!select || !root || typeof select.addEventListener !== "function") return null;
  const fallbackLanguage = readDocumentLanguage(documentRef);
  let language = readSpatialLanguage({ documentRef, windowRef });
  let destroyed = false;

  function applyStaticCopy(copy) {
    const setText = (id, value) => {
      const node = documentRef.getElementById?.(id) ?? documentRef.querySelector?.("#" + id);
      if (node) node.textContent = value;
    };
    const setLabel = (id, value) => {
      const node = documentRef.getElementById?.(id) ?? documentRef.querySelector?.("#" + id);
      node?.setAttribute?.("aria-label", value);
    };
    documentRef.title = copy.title;
    setText("spatial-title", copy.spatialTitle);
    setText("spatial-help", copy.help);\n    setText("spatial-orders", copy.nav.orders);\n    setText("spatial-account", copy.nav.account);
    setText("reset-layout", copy.reset);
    setText("exit-3d", copy.exit);
    setText("service-simulation", copy.serviceCrew);
    setText("spatial-diagnostics-toggle", copy.diagnostics);
    setLabel("spatial-world", copy.worldLabel);
    setLabel("spatial-keyboard-nav", copy.navLabel);
    setLabel("spatial-diagnostics-toggle", copy.diagnosticsLabel);
    setLabel("service-simulation", copy.serviceCrewLabel);
    setLabel("simulation-toggle", copy.pauseLabel);
    const canvas = documentRef.querySelector?.("#spatial-world canvas");
    canvas?.setAttribute?.("aria-label", copy.canvasLabel);
    const aura = documentRef.getElementById?.("aura-toggle");
    if (aura) aura.textContent = aura.getAttribute?.("aria-pressed") === "true" ? copy.auraOn : copy.auraOff;
    const pause = documentRef.getElementById?.("simulation-toggle");
    if (pause) pause.textContent = pause.getAttribute?.("aria-pressed") === "true" ? copy.resume : copy.pause;
    for (const [key, value] of Object.entries(copy.nav)) {
      setText("spatial-nav-" + (key === "aiSystems" ? "ai-systems" : key), value);
    }
  }

  function setLanguage(value, { persist = true, notify = true } = {}) {
    if (!isSupported(value) || destroyed) {
      if (!destroyed) select.value = language;
      return false;
    }
    const changed = value !== language;
    language = value;
    root.lang = value === "tj" ? "tg" : value;
    root.dataset.language = value;
    select.value = value;
    const copy = SPATIAL_LANGUAGE_COPY[value];
    select.setAttribute?.("aria-label", copy.label);
    const label = documentRef.getElementById?.("spatial-language-label");
    if (label) label.textContent = copy.label;
    applyStaticCopy(copy);
    let persisted = null;
    if (persist) {
      try {
        windowRef?.localStorage?.setItem("veyrost-language", value);
        persisted = true;
      } catch (_) {
        persisted = false;
      }
    }
    if (notify && changed) {
      try {
        const EventConstructor = windowRef?.CustomEvent ?? globalThis.CustomEvent;
        if (typeof EventConstructor === "function") {
          windowRef?.dispatchEvent?.(new EventConstructor("veyrost:languagechange", {
            detail: { language: value, persisted }
          }));
        }
      } catch (_) {
        // Current-page copy remains updated even if event dispatch is unavailable.
      }
    }
    return { language: value, changed, persisted };
  }

  const onChange = () => setLanguage(select.value);
  const onStorage = event => {
    if (event?.key !== "veyrost-language" && event?.key !== null) return;
    const nextLanguage = event.key === null || !isSupported(event.newValue)
      ? fallbackLanguage
      : event.newValue;
    setLanguage(nextLanguage, { persist: false, notify: true });
  };
  select.addEventListener("change", onChange);
  windowRef?.addEventListener?.("storage", onStorage);
  setLanguage(language, { persist: false, notify: false });
  return {
    get language() { return language; },
    setLanguage,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      select.removeEventListener?.("change", onChange);
      windowRef?.removeEventListener?.("storage", onStorage);
    }
  };
}
