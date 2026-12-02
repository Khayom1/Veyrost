const EN = Object.freeze({
  brand: "VEYROST / SERVICE SIMULATION",
  eyebrow: "ENGINEERING / SERVICE OPERATIONS",
  skipControls: "Skip to service controls",
  homeAria: "VEYROST home",
  relatedPages: "Related VEYROST pages",
  controlsLabel: "Service simulation controls",
  title: "THE SERVICE CREW",
  embedTitle: "PROTECTED CONTROL MAINTENANCE",
  embedSubtitle: "The two technical robots are restoring the protected interface.",
  embedDescription: "This service sequence is connected to Spatial Lab. Closing before completion cancels the repair and leaves the controls detached.",
  embedNotice: "CONNECTED TO SPATIAL LAB",
  runtimeError: "The 3D service sequence stopped after a runtime error. Return to Spatial Lab and try again.",
  subtitle: "A coordinated repair sequence",
  description: "Two VEYROST technicians restore a detached MENU control, reconnect seven individual cables and return the service vehicle to standby.",
  canvasLabel: "Three-dimensional scene showing two technical robots and a service vehicle repairing a detached MENU control and reconnecting seven cables.",
  initializing: "INITIALIZING 3D SERVICE UNIT",
  loadingAssets: "LOADING RIGGED SERVICE ASSETS",
  ready: "SERVICE UNIT READY",
  complete: "SERVICE SEQUENCE COMPLETE",
  paused: "SEQUENCE PAUSED",
  run: "RUN SEQUENCE",
  pause: "PAUSE",
  resume: "RESUME",
  reset: "RESET",
  quality: "RENDER QUALITY",
  qualityAuto: "AUTO",
  qualityCinematic: "CINEMATIC",
  qualityBalanced: "BALANCED",
  qualityLow: "LOW POWER",
  reducedMotion: "REDUCED MOTION",
  audioEnable: "ENABLE AUDIO",
  audioMute: "MUTE AUDIO",
  audioMutedNotice: "Audio is muted. Enable it to hear optional dialogue and spatial effects.",
  audioEnabledNotice: "Spatial audio is enabled. Captions remain visible.",
  speechOnlyNotice: "Speech-only mode is active. Spatial effects are unavailable.",
  audioUnavailable: "Audio playback is unavailable in this browser. Captions remain available.",
  voiceUnavailable: "No speech voice is installed for this language. Captions remain available.",
  dialogueReady: "Robot dialogue captions will appear here.",
  speakerAssistant: "VEYROST ASSISTANT",
  speakerTechnician: "TECHNICIAN",
  backSpatial: "BACK TO SPATIAL LAB",
  home: "VEYROST HOME",
  loading: "Preparing the 3D service environment…",
  webglError: "WebGL could not start in this browser. Open Spatial Lab for the standard workspace.",
  contextLost: "Graphics context was lost. Waiting for browser recovery…",
  assetFallback: "One or more rigged assets could not load. Procedural robot models remain available.",
  reducedMotionNotice: "Reduced motion is active. Travel and cable movement are simplified.",
  progress: "SERVICE SEQUENCE PROGRESS",
  diagnosticsTitle: "SEVEN-CABLE SERVICE DIAGNOSTICS",
  wireListLabel: "Seven cable connection states",
  wireLabel: "CABLE",
  wireProgressLabel: "Cable {number} connection progress",
  wirePending: "WAITING",
  wireConnecting: "CONNECTING",
  wireConnected: "CONNECTED",
  wireSummary: "{connected} / 7 CONNECTIONS VERIFIED",
  menuLabel: "MENU CONTROL",
  menuSecured: "SECURED",
  menuUnderRepair: "UNDER REPAIR",
  menuReinstalled: "REINSTALLED",
  menuVerified: "VERIFIED",
  stage: Object.freeze({
    VEHICLE_APPROACH: "SERVICE VEHICLE APPROACH",
    SIDE_DOORS_OPEN: "SIDE DOORS OPEN",
    TECHNICIANS_EXIT: "TECHNICIANS EXIT",
    WALK_TO_SERVICE_PANEL: "CREW MOVES TO THE PANEL",
    INDIVIDUAL_WIRE_CONNECTIONS: "SEVEN CABLE CONNECTIONS",
    MENU_REINSTALL: "MENU CONTROL REINSTALLATION",
    RETURN_TO_VEHICLE: "CREW RETURNS TO VEHICLE",
    BOARDING_AND_DOORS_CLOSE: "BOARDING AND DOORS CLOSE",
    VEHICLE_DEPARTURE: "SERVICE VEHICLE DEPARTURE"
  })
});

const RU = Object.freeze({
  brand: "VEYROST / СЕРВИСНАЯ СИМУЛЯЦИЯ",
  eyebrow: "ИНЖЕНЕРИЯ / СЕРВИСНЫЕ ОПЕРАЦИИ",
  skipControls: "Перейти к элементам управления сервисной симуляцией",
  homeAria: "На главную VEYROST",
  relatedPages: "Связанные страницы VEYROST",
  controlsLabel: "Управление сервисной симуляцией",
  title: "СЕРВИСНАЯ БРИГАДА",
  embedTitle: "ОБСЛУЖИВАНИЕ ЗАЩИЩЁННЫХ ЭЛЕМЕНТОВ",
  embedSubtitle: "Два технических робота восстанавливают защищённый интерфейс.",
  embedDescription: "Сервисная последовательность связана со Spatial Lab. Закрытие до завершения отменяет ремонт, элементы останутся отключёнными.",
  embedNotice: "ПОДКЛЮЧЕНО К SPATIAL LAB",
  runtimeError: "3D-сервисная последовательность остановлена из-за ошибки. Вернитесь в Spatial Lab и повторите попытку.",
  subtitle: "Согласованная последовательность ремонта",
  description: "Два технических робота VEYROST возвращают отсоединённую кнопку MENU, подключают семь отдельных кабелей и возвращают сервисный автомобиль в режим ожидания.",
  canvasLabel: "Трёхмерная сцена: два технических робота и сервисный автомобиль восстанавливают кнопку MENU и подключают семь кабелей.",
  initializing: "ЗАПУСК СЕРВИСНОГО 3D-МОДУЛЯ",
  loadingAssets: "ЗАГРУЗКА МОДЕЛЕЙ СЕРВИСНОЙ БРИГАДЫ",
  ready: "СЕРВИСНЫЙ МОДУЛЬ ГОТОВ",
  complete: "РЕМОНТ ЗАВЕРШЁН",
  paused: "ПОСЛЕДОВАТЕЛЬНОСТЬ ПРИОСТАНОВЛЕНА",
  run: "ЗАПУСТИТЬ ПОСЛЕДОВАТЕЛЬНОСТЬ",
  pause: "ПАУЗА",
  resume: "ПРОДОЛЖИТЬ",
  reset: "СБРОС",
  quality: "КАЧЕСТВО РЕНДЕРИНГА",
  qualityAuto: "АВТО",
  qualityCinematic: "КИНЕМАТОГРАФИЧЕСКОЕ",
  qualityBalanced: "СБАЛАНСИРОВАННОЕ",
  qualityLow: "ЭКОНОМНЫЙ РЕЖИМ",
  reducedMotion: "УМЕНЬШИТЬ ДВИЖЕНИЕ",
  audioEnable: "ВКЛЮЧИТЬ ЗВУК",
  audioMute: "ВЫКЛЮЧИТЬ ЗВУК",
  audioMutedNotice: "Звук выключен. Включите его для диалогов и пространственных эффектов.",
  audioEnabledNotice: "Пространственный звук включён. Субтитры остаются доступными.",
  speechOnlyNotice: "Работает только синтез речи. Пространальные эффекты недоступны.",
  audioUnavailable: "В этом браузере воспроизведение звука недоступно. Субтитры остаются доступными.",
  voiceUnavailable: "Для этого языка нет установленного голоса. Субтитры остаются доступными.",
  dialogueReady: "Здесь появятся субтитры диалогов роботов.",
  speakerAssistant: "АССИСТЕНТ VEYROST",
  speakerTechnician: "ТЕХНИК",
  backSpatial: "НАЗАД В SPATIAL LAB",
  home: "ГЛАВНАЯ VEYROST",
  loading: "Подготовка 3D-сервисной среды…",
  webglError: "Не удалось запустить WebGL. Откройте обычную рабочую среду Spatial Lab.",
  contextLost: "Графический контекст потерян. Ожидается восстановление браузером…",
  assetFallback: "Не удалось загрузить одну или несколько моделей. Используются процедурные модели роботов.",
  reducedMotionNotice: "Включено уменьшение движения. Перемещение и движение кабелей упрощены.",
  progress: "ХОД СЕРВИСНОЙ ПОСЛЕДОВАТЕЛЬНОСТИ",
  diagnosticsTitle: "ДИАГНОСТИКА СЕМИ КАБЕЛЕЙ",
  wireListLabel: "Состояние семи кабельных соединений",
  wireLabel: "КАБЕЛЬ",
  wireProgressLabel: "Прогресс подключения кабеля {number}",
  wirePending: "ОЖИДАНИЕ",
  wireConnecting: "ПОДКЛЮЧЕНИЕ",
  wireConnected: "ПОДКЛЮЧЕНО",
  wireSummary: "ПОДКЛЮЧЕНО: {connected} ИЗ 7",
  menuLabel: "КНОПКА MENU",
  menuSecured: "ЗАФИКСИРОВАНА",
  menuUnderRepair: "В РЕМОНТЕ",
  menuReinstalled: "УСТАНОВЛЕНА",
  menuVerified: "ПРОВЕРЕНА",
  stage: Object.freeze({
    VEHICLE_APPROACH: "ПРИБЫТИЕ СЕРВИСНОГО АВТОМОБИЛЯ",
    SIDE_DOORS_OPEN: "ОТКРЫТИЕ БОКОВЫХ ДВЕРЕЙ",
    TECHNICIANS_EXIT: "ВЫХОД ТЕХНИКОВ",
    WALK_TO_SERVICE_PANEL: "ПЕРЕХОД К ПАНЕЛИ",
    INDIVIDUAL_WIRE_CONNECTIONS: "ПОДКЛЮЧЕНИЕ СЕМИ КАБЕЛЕЙ",
    MENU_REINSTALL: "УСТАНОВКА КНОПКИ MENU",
    RETURN_TO_VEHICLE: "ВОЗВРАЩЕНИЕ К АВТОМОБИЛЮ",
    BOARDING_AND_DOORS_CLOSE: "ПОСАДКА И ЗАКРЫТИЕ ДВЕРЕЙ",
    VEHICLE_DEPARTURE: "ОТЪЕЗД СЕРВИСНОГО АВТОМОБИЛЯ"
  })
});

const TJ = Object.freeze({
  brand: "VEYROST / ТАЪМИРИ СЕҲА",
  eyebrow: "МУҲАНДИСӢ / АМАЛИЁТИ ХИЗМАТРАСОНӢ",
  skipControls: "Гузаштан ба идораҳои симулятсияи хизматрасонӣ",
  homeAria: "Саҳифаи асосии VEYROST",
  relatedPages: "Саҳифаҳои марбут ба VEYROST",
  controlsLabel: "Идоракунии симулятсияи хизматрасонӣ",
  title: "ДАСТАИ ТЕХНИКӢ",
  embedTitle: "ХИЗМАТРАСОНИИ УНСУРҲОИ МУҲОФИЗАТШУДА",
  embedSubtitle: "Ду роботи техникӣ интерфейси муҳофизатшударо барқарор мекунанд.",
  embedDescription: "Раванди хизматрасонӣ ба Spatial Lab пайваст аст. Агар пеш аз анҷом пӯшӣ, таъмир қатъ шуда, унсурҳо ҷудошуда мемонанд.",
  embedNotice: "БА SPATIAL LAB ПАЙВАСТ АСТ",
  runtimeError: "Раванди 3D-и хизматрасонӣ бо сабаби хато қатъ шуд. Ба Spatial Lab баргашта, аз нав кӯшиш кун.",
  subtitle: "Марҳилаҳои ҳамоҳангшудаи таъмир",
  description: "Ду роботи техникии VEYROST тугмаи ҷудошудаи MENU-ро барқарор карда, ҳафт симро пайваст мекунанд ва мошини хизматрасониро ба ҳолати интизорӣ бармегардонанд.",
  canvasLabel: "Манзараи сеченака: ду роботи техникӣ ва мошини хизматрасонӣ тугмаи MENU-ро барқарор карда, ҳафт симро пайваст мекунанд.",
  initializing: "ОҒОЗИ МУҲИТИ СЕЧЕНАКАИ ХИЗМАТРАСОНӢ",
  loadingAssets: "БОРКУНИИ МОДЕЛҲОИ ТЕХНИКӢ",
  ready: "МУҲИТИ ХИЗМАТРАСОНӢ ОМОДА АСТ",
  complete: "ТАЪМИР АНҶОМ ЁФТ",
  paused: "РАВАНД ТАВАҚҚУФ ЁФТ",
  run: "ОҒОЗИ РАВАНД",
  pause: "ТАВАҚҚУФ",
  resume: "ИДОМА",
  reset: "АЗ НАВ",
  quality: "СИФАТИ НАМОИШ",
  qualityAuto: "ХУДКОР",
  qualityCinematic: "СИНЕМОӢ",
  qualityBalanced: "МУТАНОСИБ",
  qualityLow: "САРФАКОР",
  reducedMotion: "КАМ КАРДАНИ ҲАРАКАТ",
  audioEnable: "ФАЪОЛ КАРДАНИ САДО",
  audioMute: "ХОМӮШ КАРДАНИ САДО",
  audioMutedNotice: "Садо хомӯш аст. Барои шунидани гуфтугӯ ва садоҳои фазоӣ онро фаъол кун.",
  audioEnabledNotice: "Садои фазоӣ фаъол аст. Матни гуфтугӯ ҳамеша намоён мемонад.",
  speechOnlyNotice: "Танҳо синтези овоз фаъол аст. Эффектҳои фазоӣ дастрас нестанд.",
  audioUnavailable: "Ин браузер садоро пахш карда наметавонад. Матни гуфтугӯ дастрас мемонад.",
  voiceUnavailable: "Барои ин забон овози насбшуда нест. Матни гуфтугӯ дастрас мемонад.",
  dialogueReady: "Матни гуфтугӯи роботҳо дар ин ҷо пайдо мешавад.",
  speakerAssistant: "ЁВАРИ VEYROST",
  speakerTechnician: "ТЕХНИК",
  backSpatial: "БАРГАШТ БА SPATIAL LAB",
  home: "САҲИФАИ АСОСИИ VEYROST",
  loading: "Муҳити сеченакаи хизматрасонӣ омода мешавад…",
  webglError: "WebGL дар ин браузер оғоз нашуд. Муҳити асосии Spatial Lab-ро кушоед.",
  contextLost: "Контексти графикӣ қатъ шуд. Барқароршавии браузер интизор аст…",
  assetFallback: "Баъзе моделҳо бор нашуданд. Моделҳои дохилии роботҳо истифода мешаванд.",
  reducedMotionNotice: "Ҳаракати кам фаъол аст. Ҷойивазкунӣ ва ҳаракати симҳо содда карда шуд.",
  progress: "РАФТИ РАВАНДИ ХИЗМАТРАСОНӢ",
  diagnosticsTitle: "САНҶИШИ ҲАФТ СИМ",
  wireListLabel: "Ҳолати ҳафт пайвасти сим",
  wireLabel: "СИМ",
  wireProgressLabel: "Раванди пайвасти сими {number}",
  wirePending: "ИНТИЗОР",
  wireConnecting: "ПАЙВАСТШАВӢ",
  wireConnected: "ПАЙВАСТ ШУД",
  wireSummary: "{connected} АЗ 7 ПАЙВАСТ ШУД",
  menuLabel: "ТУГМАИ MENU",
  menuSecured: "МУҲОФИЗАТШУДА",
  menuUnderRepair: "ДАР ТАЪМИР",
  menuReinstalled: "ҶОЙГИР ШУД",
  menuVerified: "САНҶИДА ШУД",
  stage: Object.freeze({
    VEHICLE_APPROACH: "НАЗДИКШАВИИ МОШИНИ ХИЗМАТРАСОНӢ",
    SIDE_DOORS_OPEN: "КУШОДАНИ ДАРҲОИ ПАҲЛӮӢ",
    TECHNICIANS_EXIT: "БАРОМАДАНИ ТЕХНИКҲО",
    WALK_TO_SERVICE_PANEL: "ҲАРАКАТ БА СӮИ ПАНЕЛ",
    INDIVIDUAL_WIRE_CONNECTIONS: "ПАЙВАСТИ ҲАФТ СИМ",
    MENU_REINSTALL: "ҶОЙГИР КАРДАНИ ТУГМАИ MENU",
    RETURN_TO_VEHICLE: "БАРГАШТИ ДАСТА БА МОШИН",
    BOARDING_AND_DOORS_CLOSE: "САВОРШАВӢ ВА ПӮШИДАНИ ДАРҲО",
    VEHICLE_DEPARTURE: "РАФТАНИ МОШИНИ ХИЗМАТРАСОНӢ"
  })
});

export const serviceTranslations = Object.freeze({ en: EN, ru: RU, tj: TJ });
export const serviceLanguageCodes = Object.freeze(["en", "ru", "tj"]);

export function normalizeServiceLanguage(language) {
  return serviceLanguageCodes.includes(language) ? language : "en";
}

export function translateService(language, key) {
  const selected = serviceTranslations[normalizeServiceLanguage(language)];
  if (key.startsWith("stage.")) {
    const stage = key.slice(6);
    return selected.stage[stage] ?? EN.stage[stage] ?? stage;
  }
  return selected[key] ?? EN[key] ?? key;
}

export function readServiceLanguage(storage, fallback = "en") {
  try {
    const saved = storage?.getItem("veyrost-language");
    if (serviceLanguageCodes.includes(saved)) return saved;
  } catch (_) {
    // Browser storage is optional; the route remains usable without it.
  }
  return normalizeServiceLanguage(fallback);
}

export function applyServiceTranslations(root, language = "en") {
  const selected = normalizeServiceLanguage(language);
  root.querySelectorAll("[data-i18n]").forEach(element => {
    element.textContent = translateService(selected, element.dataset.i18n);
  });
  root.querySelectorAll("[data-i18n-aria]").forEach(element => {
    element.setAttribute("aria-label", translateService(selected, element.dataset.i18nAria));
  });
  return selected;
}
