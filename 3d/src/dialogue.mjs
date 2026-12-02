// Localized character dialogue and emotion cues for the deterministic service timeline.
const CUES = Object.freeze({
  en: Object.freeze({
    VEHICLE_APPROACH: ["assistant", "alert", "Service unit approaching. Prepare the repair bay.", [-2.8, 1.3, 2.2]],
    SIDE_DOORS_OPEN: ["technician", "ready", "Doors are clear. Tools are ready.", [-3.2, 1.2, 1.8]],
    TECHNICIANS_EXIT: ["assistant", "confident", "Crew is out. Moving to the panel.", [-2.0, 1.3, -2.0]],
    WALK_TO_SERVICE_PANEL: ["technician", "focused", "Panel in sight. Starting the inspection.", [-1.2, 1.3, -2.0]],
    INDIVIDUAL_WIRE_CONNECTIONS: ["assistant", "careful", "Secure the MENU control, then reconnect each line. Verify every contact.", [-1.2, 1.3, -2.0]],
    MENU_REINSTALL: ["technician", "satisfied", "Connections verified. Reinstalling the MENU control.", [1.0, 1.3, -2.0]],
    RETURN_TO_VEHICLE: ["assistant", "relieved", "The repair is stable. Returning to the vehicle.", [-1.8, 1.3, -2.0]],
    BOARDING_AND_DOORS_CLOSE: ["technician", "calm", "Crew aboard. Closing the doors.", [-3.2, 1.2, 1.8]],
    VEHICLE_DEPARTURE: ["assistant", "complete", "Service complete. Returning to standby.", [-2.8, 1.3, 2.2]]
  }),
  ru: Object.freeze({
    VEHICLE_APPROACH: ["assistant", "alert", "Сервисный модуль приближается. Подготавливаем ремонтную зону.", [-2.8, 1.3, 2.2]],
    SIDE_DOORS_OPEN: ["technician", "ready", "Двери свободны. Инструменты готовы.", [-3.2, 1.2, 1.8]],
    TECHNICIANS_EXIT: ["assistant", "confident", "Бригада на месте. Направляемся к панели.", [-2.0, 1.3, -2.0]],
    WALK_TO_SERVICE_PANEL: ["technician", "focused", "Панель перед нами. Начинаем осмотр.", [-1.2, 1.3, -2.0]],
    INDIVIDUAL_WIRE_CONNECTIONS: ["assistant", "careful", "Удерживаем кнопку MENU, затем подключаем каждую линию. Проверяем каждый контакт.", [-1.2, 1.3, -2.0]],
    MENU_REINSTALL: ["technician", "satisfied", "Соединения проверены. Устанавливаем кнопку MENU.", [1.0, 1.3, -2.0]],
    RETURN_TO_VEHICLE: ["assistant", "relieved", "Ремонт стабилен. Возвращаемся к автомобилю.", [-1.8, 1.3, -2.0]],
    BOARDING_AND_DOORS_CLOSE: ["technician", "calm", "Бригада на борту. Закрываем двери.", [-3.2, 1.2, 1.8]],
    VEHICLE_DEPARTURE: ["assistant", "complete", "Обслуживание завершено. Возвращаемся в режим ожидания.", [-2.8, 1.3, 2.2]]
  }),
  tj: Object.freeze({
    VEHICLE_APPROACH: ["assistant", "alert", "Мошини хизматрасонӣ наздик мешавад. Ҷойи таъмирро омода мекунем.", [-2.8, 1.3, 2.2]],
    SIDE_DOORS_OPEN: ["technician", "ready", "Роҳ озод аст. Асбобҳо омодаанд.", [-3.2, 1.2, 1.8]],
    TECHNICIANS_EXIT: ["assistant", "confident", "Даста берун шуд. Ба сӯи панел меравем.", [-2.0, 1.3, -2.0]],
    WALK_TO_SERVICE_PANEL: ["technician", "focused", "Панел дар пеш аст. Санҷишро оғоз мекунем.", [-1.2, 1.3, -2.0]],
    INDIVIDUAL_WIRE_CONNECTIONS: ["assistant", "careful", "Тугмаи MENU-ро нигоҳ дошта, баъд ҳар симро пайваст мекунем. Ҳар контактро месанҷем.", [-1.2, 1.3, -2.0]],
    MENU_REINSTALL: ["technician", "satisfied", "Пайвастҳо санҷида шуданд. Тугмаи MENU-ро ҷойгир мекунем.", [1.0, 1.3, -2.0]],
    RETURN_TO_VEHICLE: ["assistant", "relieved", "Таъмир устувор аст. Ба мошин бармегардем.", [-1.8, 1.3, -2.0]],
    BOARDING_AND_DOORS_CLOSE: ["technician", "calm", "Даста савор шуд. Дарҳоро мебандем.", [-3.2, 1.2, 1.8]],
    VEHICLE_DEPARTURE: ["assistant", "complete", "Хизматрасонӣ анҷом ёфт. Ба ҳолати интизорӣ бармегардем.", [-2.8, 1.3, 2.2]]
  })
});

const LANGUAGE_CODES = Object.freeze(["en", "ru", "tj"]);

export function getDialogueCue(stage, language = "en") {
  const selectedLanguage = LANGUAGE_CODES.includes(language) ? language : "en";
  const entry = CUES[selectedLanguage][stage];
  if (!entry) return null;
  const [actor, emotion, text, position] = entry;
  return Object.freeze({
    stage,
    actor,
    emotion,
    text,
    language: selectedLanguage,
    speechLanguage: selectedLanguage === "tj" ? "tg-TJ" : selectedLanguage === "ru" ? "ru-RU" : "en-US",
    position: Object.freeze([...position])
  });
}

export function createDialogueDirector(onCue = () => {}) {
  if (typeof onCue !== "function") throw new TypeError("onCue must be a function");
  let lastStage = null;
  let lastCue = null;

  return Object.freeze({
    observe(snapshot, language = "en") {
      if (!snapshot || snapshot.running !== true || typeof snapshot.stage !== "string") return null;
      if (snapshot.stage === lastStage) return null;
      const cue = getDialogueCue(snapshot.stage, language);
      if (!cue) return null;
      lastStage = cue.stage;
      lastCue = cue;
      onCue(cue);
      return cue;
    },
    current(stage, language = "en") {
      return getDialogueCue(stage, language);
    },
    reset() {
      lastStage = null;
      lastCue = null;
    },
    snapshot() {
      return Object.freeze({
        stage: lastCue?.stage ?? null,
        actor: lastCue?.actor ?? null,
        emotion: lastCue?.emotion ?? "neutral"
      });
    }
  });
}
