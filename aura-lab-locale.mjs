const makeLocale = value => Object.freeze({
  ...value,
  text: Object.freeze(value.text),
  status: Object.freeze(value.status),
  gestures: Object.freeze(value.gestures)
});

export const AURA_LAB_COPY = Object.freeze({
  en: makeLocale({
    title: "VEYROST AURA — Hand Control Lab",
    description: "VEYROST AURA hand-control prototype. Hand gestures are processed locally in the browser.",
    languageLabel: "Language",
    preferenceNotSaved: "Language changed, but this browser could not save the preference.",
    text: {
      brandSubtitle: "AURA / HAND CONTROL LAB",
      back: "← Main website",
      eyebrow: "SPATIAL INPUT SYSTEM / PROTOTYPE 01",
      heroTitleOne: "Control the interface.",
      heroTitleTwo: "Without touching it.",
      heroLead: "AURA turns your front camera into a local hand-tracking input. Start the camera, hold one hand in view and test the gesture controls below.",
      privacyTitle: "LOCAL CAMERA PROCESSING",
      privacyText: "Camera permission is requested only when you start AURA. The camera feed stays hidden. Frames are processed on this device; this page does not upload or record them. The vision library and model are downloaded from their providers, and MediaPipe may send SDK usage/performance metrics.",
      controlTitle: "AURA control",
      controlDescription: "Camera activation is manual. Use Stop AURA to release the camera immediately. AURA also stops the camera when this page is hidden or closed.",
      startButton: "Start AURA",
      stopButton: "Stop AURA",
      statusInitial: "OFF — camera not active",
      gestureWaiting: "WAITING FOR HAND",
      legendTitle: "Gesture legend",
      legendDescription: "Keep your hand approximately 30–70 cm from the camera. Good lighting improves tracking. Move slowly until the cursor stabilizes.",
      legendIndex: "INDEX — MOVE",
      legendPinch: "PINCH — CLICK",
      legendScroll: "TWO FINGERS — SCROLL",
      legendOpenPalm: "OPEN PALM — CANCEL / RESUME",
      legendFist: "FIST — EMERGENCY PAUSE",
      arenaTitle: "Interaction field",
      arenaDescription: "Use your index finger to move the cursor, then pinch over the action button to activate it. The escape control appears only while AURA is active.",
      testAction: "Activate test control",
      activatedLabel: "Activated:",
      times: "times",
      catchButton: "CATCH ME",
      instructionsTitle: "How to test",
      step1Title: "01 / START",
      step1Text: "Press Start AURA and grant camera permission.",
      step2Title: "02 / MOVE",
      step2Text: "Raise one hand and point with your index finger.",
      step3Title: "03 / CLICK",
      step3Text: "Touch thumb and index finger together over the test button.",
      step4Title: "04 / PAUSE",
      step4Text: "Close your hand into a fist. Open your palm to resume.",
      step5Title: "05 / STOP",
      step5Text: "Press Stop AURA. The camera indicator should turn off.",
      scrollDemoLabel: "Scroll gesture test area",
      scrollDemoTitle: "Scroll gesture area",
      scrollDemo1: "Extend your index and middle fingers. Move both fingers upward slowly to scroll the page. Keep the other fingers folded.",
      scrollDemo2: "Two-finger scroll is page-level in this prototype. It will be mapped to spatial panels when AURA is integrated into the complete website.",
      scrollDemo3: "Camera frames are not uploaded by this page. All frame inference is local to the browser.",
      footer: "VEYROST AURA · Hand tracking prototype · Browser-local inference"
    },
    status: {
      off: "Camera is off. Camera tracks released.",
      permission: "Requesting camera permission…",
      loading: "Loading on-device hand tracking…",
      hidden: "Camera stopped because the page became hidden.",
      released: "Camera released.",
      streamEnded: "Camera stream ended. Restart AURA to continue.",
      active: "AURA is active. Camera frames are processed on this device.",
      insecure: "Camera access requires HTTPS or localhost.",
      unsupported: "This browser does not provide camera access.",
      missingVideo: "AURA requires a video source and a cursor element.",
      permissionDenied: "Camera permission was denied. Allow camera access in your browser settings, then retry.",
      noCamera: "No camera was found on this device.",
      cameraBusy: "The camera is unavailable or already in use.",
      error: "AURA could not start. Check camera permission, browser support and network access.",
      unexpected: "Hand tracking stopped unexpectedly."
    },
    gestures: {
      waiting: "WAITING FOR HAND",
      none: "HAND NOT DETECTED",
      move: "INDEX / CURSOR MOVE",
      pinch: "PINCH / CLICK",
      scroll: "TWO FINGERS / SCROLL",
      open_palm: "OPEN PALM / CANCEL",
      fist: "FIST / PAUSE",
      "emergency-pause": "EMERGENCY PAUSE ACTIVE",
      resume: "AURA RESUMED",
      cancel: "CANCEL EVENT",
      cancelCleared: "CANCEL EVENT — INTERACTION CLEARED",
      "pinch-start": "PINCH / CLICK",
      "pinch-end": "PINCH RELEASED",
      "pinch-cancel": "PINCH CANCELLED",
      "hand-lost": "HAND NOT DETECTED",
      unknown: "GESTURE DETECTED"
    }
  }),
  ru: makeLocale({
    title: "VEYROST AURA — Лаборатория управления жестами",
    description: "VEYROST AURA — прототип управления интерфейсом жестами рук. Обработка камеры выполняется локально в браузере.",
    languageLabel: "Язык",
    preferenceNotSaved: "Язык изменён, но настройку не удалось сохранить в этом браузере.",
    text: {
      brandSubtitle: "AURA / ЛАБОРАТОРИЯ УПРАВЛЕНИЯ ЖЕСТАМИ",
      back: "← На главную",
      eyebrow: "СИСТЕМА ПРОСТРАНСТВЕННОГО ВВОДА / ПРОТОТИП 01",
      heroTitleOne: "Управляйте интерфейсом.",
      heroTitleTwo: "Не касаясь экрана.",
      heroLead: "AURA превращает фронтальную камеру в локальный интерфейс распознавания жестов. Запустите камеру, держите одну руку в кадре и проверьте жесты ниже.",
      privacyTitle: "ЛОКАЛЬНАЯ ОБРАБОТКА КАМЕРЫ",
      privacyText: "Разрешение камеры запрашивается только после запуска AURA. Изображение с камеры остаётся скрытым. Кадры обрабатываются на этом устройстве; страница не загружает и не записывает их. Библиотека распознавания и модель загружаются у своих поставщиков; MediaPipe может отправлять метрики использования и производительности SDK.",
      controlTitle: "Управление AURA",
      controlDescription: "Камера включается только вручную. Нажмите «Остановить AURA», чтобы сразу освободить камеру. AURA также остановит камеру, когда страница будет скрыта или закрыта.",
      startButton: "Запустить AURA",
      stopButton: "Остановить AURA",
      statusInitial: "ВЫКЛ. — камера не активна",
      gestureWaiting: "ОЖИДАНИЕ РУКИ",
      legendTitle: "Список жестов",
      legendDescription: "Держите руку примерно в 30–70 см от камеры. Хорошее освещение улучшает распознавание. Двигайтесь медленно, пока курсор не стабилизируется.",
      legendIndex: "УКАЗАТЕЛЬНЫЙ — ДВИЖЕНИЕ",
      legendPinch: "ЩИПОК — НАЖАТИЕ",
      legendScroll: "ДВА ПАЛЬЦА — ПРОКРУТКА",
      legendOpenPalm: "ОТКРЫТАЯ ЛАДОНЬ — ОТМЕНА / ПРОДОЛЖЕНИЕ",
      legendFist: "КУЛАК — АВАРИЙНАЯ ПАУЗА",
      arenaTitle: "Область взаимодействия",
      arenaDescription: "Перемещайте курсор указательным пальцем, затем сведите большой и указательный пальцы над кнопкой действия. Кнопка уклонения появляется только при активной AURA.",
      testAction: "Активировать тест",
      activatedLabel: "Активаций:",
      times: "раз",
      catchButton: "ПОЙМАЙ МЕНЯ",
      instructionsTitle: "Как проверить",
      step1Title: "01 / ЗАПУСК",
      step1Text: "Нажмите «Запустить AURA» и разрешите доступ к камере.",
      step2Title: "02 / ДВИЖЕНИЕ",
      step2Text: "Поднимите одну руку и указывайте указательным пальцем.",
      step3Title: "03 / НАЖАТИЕ",
      step3Text: "Соедините большой и указательный пальцы над тестовой кнопкой.",
      step4Title: "04 / ПАУЗА",
      step4Text: "Сожмите руку в кулак. Откройте ладонь, чтобы продолжить.",
      step5Title: "05 / ОСТАНОВКА",
      step5Text: "Нажмите «Остановить AURA». Индикатор камеры должен погаснуть.",
      scrollDemoLabel: "Область проверки жеста прокрутки",
      scrollDemoTitle: "Область прокрутки",
      scrollDemo1: "Вытяните указательный и средний пальцы. Медленно поднимайте их вверх, чтобы прокрутить страницу. Остальные пальцы держите согнутыми.",
      scrollDemo2: "В этом прототипе прокрутка двумя пальцами действует на страницу целиком. При интеграции AURA в основной сайт жест будет управлять пространственными панелями.",
      scrollDemo3: "Эта страница не загружает кадры камеры. Все кадры обрабатываются локально в браузере.",
      footer: "VEYROST AURA · Прототип распознавания жестов · Локальная обработка в браузере"
    },
    status: {
      off: "Камера выключена. Поток камеры освобождён.",
      permission: "Запрос разрешения на камеру…",
      loading: "Загрузка локальной модели распознавания рук…",
      hidden: "Камера остановлена, потому что страница стала скрытой.",
      released: "Камера освобождена.",
      streamEnded: "Поток камеры завершился. Перезапустите AURA.",
      active: "AURA активна. Кадры камеры обрабатываются на этом устройстве.",
      insecure: "Для доступа к камере требуется HTTPS или localhost.",
      unsupported: "Этот браузер не поддерживает доступ к камере.",
      missingVideo: "Для AURA необходимы источник видео и элемент курсора.",
      permissionDenied: "Доступ к камере запрещён. Разрешите камеру в настройках браузера и повторите попытку.",
      noCamera: "Камера на этом устройстве не найдена.",
      cameraBusy: "Камера недоступна или уже используется другим приложением.",
      error: "Не удалось запустить AURA. Проверьте разрешение камеры, поддержку браузера и подключение к сети.",
      unexpected: "Отслеживание рук неожиданно остановлено."
    },
    gestures: {
      waiting: "ОЖИДАНИЕ РУКИ",
      none: "РУКА НЕ ОБНАРУЖЕНА",
      move: "УКАЗАТЕЛЬНЫЙ ПАЛЕЦ / ДВИЖЕНИЕ КУРСОРА",
      pinch: "ЩИПОК / НАЖАТИЕ",
      scroll: "ДВА ПАЛЬЦА / ПРОКРУТКА",
      open_palm: "ОТКРЫТАЯ ЛАДОНЬ / ОТМЕНА",
      fist: "КУЛАК / ПАУЗА",
      "emergency-pause": "АВАРИЙНАЯ ПАУЗА АКТИВНА",
      resume: "AURA ВОЗОБНОВЛЕНА",
      cancel: "ОТМЕНА СОБЫТИЯ",
      cancelCleared: "ОТМЕНА — ВЗАИМОДЕЙСТВИЕ СБРОШЕНО",
      "pinch-start": "ЩИПОК / НАЖАТИЕ",
      "pinch-end": "ЩИПОК ОТПУЩЕН",
      "pinch-cancel": "ЩИПОК ОТМЕНЁН",
      "hand-lost": "РУКА ПОТЕРЯНА",
      unknown: "ЖЕСТ ОБНАРУЖЕН"
    }
  }),
  tj: makeLocale({
    title: "VEYROST AURA — Озмоишгоҳи идоракунӣ бо ишораҳо",
    description: "VEYROST AURA — намунаи идоракунии интерфейс бо ишораҳои даст. Тасвири камера дар браузер маҳаллӣ коркард мешавад.",
    languageLabel: "Забон",
    preferenceNotSaved: "Забон иваз шуд, аммо танзимот дар ин браузер захира нашуд.",
    text: {
      brandSubtitle: "AURA / ОЗМОИШГОҲИ ИДОРАКУНИИ ИШОРАҲО",
      back: "← Ба саҳифаи асосӣ",
      eyebrow: "НИЗОМИ ВОРИДКУНИИ ФАЗОӢ / НАМУНАИ 01",
      heroTitleOne: "Интерфейсро идора кун.",
      heroTitleTwo: "Бе ламс кардан.",
      heroLead: "AURA камераи пеширо ба воситаи маҳаллии шинохти ишораҳои даст табдил медиҳад. Камераро фаъол кун, як дастро дар кадр нигоҳ дор ва ишораҳоро бисанҷ.",
      privacyTitle: "КОРКАРДИ МАҲАЛЛИИ КАМЕРА",
      privacyText: "Иҷозати камера танҳо баъди фаъол кардани AURA дархост мешавад. Тасвири камера пинҳон мемонад. Кадрҳо дар ҳамин дастгоҳ коркард мешаванд; ин саҳифа онҳоро бор намекунад ё сабт намекунад. Китобхона ва модели шинохт аз таъминкунандагони худ бор мешаванд; MediaPipe метавонад омори истифода ва иҷрои SDK-ро ирсол кунад.",
      controlTitle: "Идоракунии AURA",
      controlDescription: "Камера танҳо бо фармони ту фаъол мешавад. Барои фавран озод кардани камера «Қатъ кардани AURA»-ро пахш кун. Ҳангоми пинҳон ё баста шудани саҳифа AURA низ камераро қатъ мекунад.",
      startButton: "Фаъол кардани AURA",
      stopButton: "Қатъ кардани AURA",
      statusInitial: "ХОМӮШ — камера фаъол нест",
      gestureWaiting: "ИНТИЗОРИ ДАСТ",
      legendTitle: "Роҳнамои ишораҳо",
      legendDescription: "Дастро тақрибан 30–70 см аз камера нигоҳ дор. Равшании хуб шинохтро беҳтар мекунад. То устувор шудани курсор оҳиста ҳаракат кун.",
      legendIndex: "АНГУШТИ ИШОРАТ — ҲАРАКАТ",
      legendPinch: "ЧИМЧИМАК — ПАХШ",
      legendScroll: "ДУ АНГУШТ — ҲАРАКАТИ САҲИФА",
      legendOpenPalm: "КАФИ КУШОД — БЕКОР / ИДОМА",
      legendFist: "МУШТ — ТАВАҚҚУФИ ФАВРӢ",
      arenaTitle: "Майдони ҳамкорӣ",
      arenaDescription: "Бо ангушти ишорат курсорро ҳаракат деҳ, сипас болои тугма ангушти калон ва ишоратро ба ҳам расон. Тугмаи гурез танҳо ҳангоми фаъол будани AURA пайдо мешавад.",
      testAction: "Фаъол кардани санҷиш",
      activatedLabel: "Фаъол шуд:",
      times: "маротиба",
      catchButton: "МАРО ГИР",
      instructionsTitle: "Чӣ тавр санҷидан",
      step1Title: "01 / ОҒОЗ",
      step1Text: "«Фаъол кардани AURA»-ро пахш кун ва иҷозати камераро деҳ.",
      step2Title: "02 / ҲАРАКАТ",
      step2Text: "Як дастро боло бардошта, бо ангушти ишорат нишон деҳ.",
      step3Title: "03 / ПАХШ",
      step3Text: "Ангушти калон ва ишоратро болои тугмаи санҷиш ба ҳам расон.",
      step4Title: "04 / ТАВАҚҚУФ",
      step4Text: "Дастро ба мушт табдил деҳ. Барои идома кафро кушо.",
      step5Title: "05 / ҚАТЪ",
      step5Text: "«Қатъ кардани AURA»-ро пахш кун. Чароғи камера бояд хомӯш шавад.",
      scrollDemoLabel: "Майдони санҷиши ишораи ҳаракат",
      scrollDemoTitle: "Майдони ҳаракати саҳифа",
      scrollDemo1: "Ангушти ишорат ва миёнаро рост кун. Ҳар ду ангуштро оҳиста ба боло ҳаракат деҳ, то саҳифа ҳаракат кунад. Ангуштони дигарро хам нигоҳ дор.",
      scrollDemo2: "Дар ин намуна ҳаракати дуангушта тамоми саҳифаро ҳаракат медиҳад. Баъди ҳамгироии AURA ба сомонаи асосӣ ин ишора панелҳои фазоиро идора мекунад.",
      scrollDemo3: "Ин саҳифа кадрҳои камераро бор намекунад. Ҳамаи коркарди кадрҳо дар дохили браузер иҷро мешавад.",
      footer: "VEYROST AURA · Намунаи шинохти ишораҳо · Коркарди маҳаллӣ дар браузер"
    },
    status: {
      off: "Камера хомӯш аст. Ҷараёни камера озод карда шуд.",
      permission: "Дархости иҷозати камера…",
      loading: "Боркунии модели маҳаллии шинохти даст…",
      hidden: "Камера қатъ шуд, зеро саҳифа пинҳон гардид.",
      released: "Камера озод карда шуд.",
      streamEnded: "Ҷараёни камера қатъ шуд. AURA-ро аз нав фаъол кун.",
      active: "AURA фаъол аст. Кадрҳои камера дар ҳамин дастгоҳ коркард мешаванд.",
      insecure: "Барои дастрасӣ ба камера HTTPS ё localhost лозим аст.",
      unsupported: "Ин браузер дастрасӣ ба камераро дастгирӣ намекунад.",
      missingVideo: "Барои AURA манбаи видео ва унсури курсор лозим аст.",
      permissionDenied: "Иҷозати камера рад шуд. Дар танзимоти браузер иҷозат деҳ ва аз нав кӯшиш кун.",
      noCamera: "Дар ин дастгоҳ камера ёфт нашуд.",
      cameraBusy: "Камера дастрас нест ё онро барномаи дигар истифода мебарад.",
      error: "AURA оғоз нашуд. Иҷозати камера, дастгирии браузер ва пайвасти интернетро санҷ.",
      unexpected: "Шинохти даст ногаҳон қатъ шуд."
    },
    gestures: {
      waiting: "ИНТИЗОРИ ДАСТ",
      none: "ДАСТ ЁФТ НАШУД",
      move: "АНГУШТИ ИШОРАТ / ҲАРАКАТИ КУРСОР",
      pinch: "ЧИМЧИМАК / ПАХШ",
      scroll: "ДУ АНГУШТ / ҲАРАКАТИ САҲИФА",
      open_palm: "КАФИ КУШОД / БЕКОР",
      fist: "МУШТ / ТАВАҚҚУФ",
      "emergency-pause": "ТАВАҚҚУФИ ФАВРӢ ФАЪОЛ АСТ",
      resume: "AURA ИДОМА ЁФТ",
      cancel: "БЕКОР КАРДАНИ ҲАРАКАТ",
      cancelCleared: "БЕКОР — АМАЛ ПОК ШУД",
      "pinch-start": "ЧИМЧИМАК / ПАХШ",
      "pinch-end": "ЧИМЧИМАК РАҲО ШУД",
      "pinch-cancel": "ЧИМЧИМАК БЕКОР ШУД",
      "hand-lost": "ДАСТ АЗ НАЗАР ГУМ ШУД",
      unknown: "ИШОРА ШИНОХТА ШУД"
    }
  })
});

export const AURA_LAB_TEXT_BINDINGS = Object.freeze({
  "brand-subtitle": "brandSubtitle",
  "back-link": "back",
  eyebrow: "eyebrow",
  "hero-title-line-one": "heroTitleOne",
  "hero-title-line-two": "heroTitleTwo",
  "hero-lead": "heroLead",
  "privacy-title": "privacyTitle",
  "privacy-text": "privacyText",
  "control-title": "controlTitle",
  "control-description": "controlDescription",
  "start-aura": "startButton",
  "stop-aura": "stopButton",
  "status-text": "statusInitial",
  "gesture-state": "gestureWaiting",
  "legend-title": "legendTitle",
  "legend-description": "legendDescription",
  "legend-index": "legendIndex",
  "legend-pinch": "legendPinch",
  "legend-scroll": "legendScroll",
  "legend-open-palm": "legendOpenPalm",
  "legend-fist": "legendFist",
  "arena-title": "arenaTitle",
  "arena-description": "arenaDescription",
  "test-action": "testAction",
  "activated-label": "activatedLabel",
  "times-label": "times",
  "catch-me": "catchButton",
  "instructions-title": "instructionsTitle",
  "step-1-title": "step1Title",
  "step-1-text": "step1Text",
  "step-2-title": "step2Title",
  "step-2-text": "step2Text",
  "step-3-title": "step3Title",
  "step-3-text": "step3Text",
  "step-4-title": "step4Title",
  "step-4-text": "step4Text",
  "step-5-title": "step5Title",
  "step-5-text": "step5Text",
  "scroll-demo-title": "scrollDemoTitle",
  "scroll-demo-1": "scrollDemo1",
  "scroll-demo-2": "scrollDemo2",
  "scroll-demo-3": "scrollDemo3",
  "footer-copy": "footer"
});

export const AURA_LAB_ARIA_BINDINGS = Object.freeze({
  "scroll-demo": "scrollDemoLabel"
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

export function readAuraLabLanguage({ documentRef = globalThis.document, windowRef = globalThis.window } = {}) {
  try {
    const saved = windowRef?.localStorage?.getItem("veyrost-language");
    if (isSupported(saved)) return saved;
  } catch (_) {
    // Restricted storage must not block this route.
  }
  return readDocumentLanguage(documentRef);
}

export function mountAuraLabLocale({ documentRef = globalThis.document, windowRef = globalThis.window } = {}) {
  const select = documentRef?.querySelector?.("#aura-language");
  const root = documentRef?.documentElement;
  if (!select || !root || typeof select.addEventListener !== "function") return null;

  const fallbackLanguage = readDocumentLanguage(documentRef);
  let language = readAuraLabLanguage({ documentRef, windowRef });
  let destroyed = false;

  function applyCopy(copy) {
    for (const [id, key] of Object.entries(AURA_LAB_TEXT_BINDINGS)) {
      const node = documentRef.getElementById?.(id) ?? documentRef.querySelector?.("#" + id);
      if (node) node.textContent = copy.text[key];
    }
    for (const [id, key] of Object.entries(AURA_LAB_ARIA_BINDINGS)) {
      const node = documentRef.getElementById?.(id) ?? documentRef.querySelector?.("#" + id);
      node?.setAttribute?.("aria-label", copy.text[key]);
    }
    const label = documentRef.getElementById?.("aura-language-label");
    if (label) label.textContent = copy.languageLabel;
    select.setAttribute?.("aria-label", copy.languageLabel);
    documentRef.title = copy.title;
    const setMeta = (selector, value) => {
      const node = documentRef.querySelector?.(selector);
      node?.setAttribute?.("content", value);
    };
    setMeta('meta[name="description"]', copy.description);
    setMeta('meta[property="og:title"]', copy.title);
    setMeta('meta[property="og:description"]', copy.description);
    setMeta('meta[name="twitter:title"]', copy.title);
    setMeta('meta[name="twitter:description"]', copy.description);
  }

  function setLanguage(value, { persist = true, notify = true } = {}) {
    if (!isSupported(value) || destroyed) {
      if (!destroyed) select.value = language;
      return false;
    }
    const changed = value !== language;
    language = value;
    const copy = AURA_LAB_COPY[value];
    root.lang = value === "tj" ? "tg" : value;
    root.dataset.language = value;
    select.value = value;
    applyCopy(copy);

    let persisted = null;
    if (persist) {
      try {
        const storage = windowRef?.localStorage;
        if (!storage || typeof storage.setItem !== "function") throw new Error("Storage unavailable");
        storage.setItem("veyrost-language", value);
        persisted = true;
      } catch (_) {
        persisted = false;
      }
    }
    const feedback = documentRef.getElementById?.("aura-language-feedback");
    if (feedback) feedback.textContent = persisted === false ? copy.preferenceNotSaved : "";

    if (notify && changed) {
      try {
        const EventConstructor = windowRef?.CustomEvent ?? globalThis.CustomEvent;
        if (typeof EventConstructor === "function") {
          windowRef?.dispatchEvent?.(new EventConstructor("veyrost:aura-languagechange", {
            detail: { language: value, persisted }
          }));
        }
      } catch (_) {
        // The current page remains localized if event dispatch is unavailable.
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
    get copy() { return AURA_LAB_COPY[language]; },
    setLanguage,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      select.removeEventListener?.("change", onChange);
      windowRef?.removeEventListener?.("storage", onStorage);
    }
  };
}

export function localizeAuraStatus(language, state, message = "") {
  const copy = AURA_LAB_COPY[isSupported(language) ? language : "en"];
  const status = copy.status;
  const normalized = String(message || "").toLowerCase();

  if (normalized.includes("requesting camera permission") || state === "starting") return status.permission;
  if (normalized.includes("loading on-device hand tracking") || state === "loading") return status.loading;
  if (normalized.includes("page became hidden")) return status.hidden;
  if (normalized.includes("camera released")) return status.released;
  if (normalized.includes("camera stream ended")) return status.streamEnded;
  if (normalized.includes("active. camera frames") || state === "active") return status.active;
  if (normalized.includes("https or localhost")) return status.insecure;
  if (normalized.includes("does not provide camera access")) return status.unsupported;
  if (normalized.includes("requires a video source")) return status.missingVideo;
  if (normalized.includes("notallowederror") || normalized.includes("permissiondeniederror") || normalized.includes("permission denied")) return status.permissionDenied;
  if (normalized.includes("notfounderror") || normalized.includes("no camera") || normalized.includes("device not found")) return status.noCamera;
  if (normalized.includes("notreadableerror") || normalized.includes("camera is busy") || normalized.includes("camera is in use") || normalized.includes("could not start video")) return status.cameraBusy;
  if (normalized.includes("hand tracking stopped unexpectedly")) return status.unexpected;
  if (state === "off") return status.off;
  if (state === "error") return status.error;
  return status.unexpected;
}

export function localizeAuraGesture(language, gesture) {
  const copy = AURA_LAB_COPY[isSupported(language) ? language : "en"];
  return copy.gestures[gesture] || copy.gestures.unknown;
}
