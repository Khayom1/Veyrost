import test from "node:test";
import assert from "node:assert/strict";
import {
  serviceTranslations, serviceLanguageCodes, normalizeServiceLanguage,
  translateService, readServiceLanguage
} from "../3d/src/i18n.mjs";

test("EN, RU and TJ contain the same complete service interface keys", () => {
  const keys = Object.keys(serviceTranslations.en).sort();
  for (const language of serviceLanguageCodes) {
    assert.deepEqual(Object.keys(serviceTranslations[language]).sort(), keys);
    assert.deepEqual(
      Object.keys(serviceTranslations[language].stage).sort(),
      Object.keys(serviceTranslations.en.stage).sort()
    );
  }
});

test("service labels are localized and unknown language falls back to English", () => {
  assert.equal(translateService("en", "run"), "RUN SEQUENCE");
  assert.equal(translateService("ru", "run"), "ЗАПУСТИТЬ ПОСЛЕДОВАТЕЛЬНОСТЬ");
  assert.equal(translateService("tj", "run"), "ОҒОЗИ РАВАНД");
  assert.equal(normalizeServiceLanguage("unknown"), "en");
  assert.equal(translateService("unknown", "pause"), "PAUSE");
});

test("all nine sequence stages have localized labels", () => {
  for (const language of serviceLanguageCodes) {
    for (const stage of Object.keys(serviceTranslations.en.stage)) {
      assert.ok(translateService(language, "stage." + stage).length > 0);
    }
  }
});

test("missing translation keys fall back to the source key", () => {
  assert.equal(translateService("tj", "not-a-real-key"), "not-a-real-key");
});

test("language preference reads safely and falls back when storage is unavailable", () => {
  assert.equal(readServiceLanguage({ getItem: () => "ru" }), "ru");
  assert.equal(readServiceLanguage({ getItem: () => "xx" }, "tj"), "tj");
  assert.equal(readServiceLanguage({ getItem: () => { throw new Error("blocked"); } }, "ru"), "ru");
  assert.equal(readServiceLanguage(null, "en"), "en");
});

test("translation helper safely applies visible and accessible labels", async () => {
  const { applyServiceTranslations } = await import("../3d/src/i18n.mjs");
  const textNode = { dataset: { i18n: "run" }, textContent: "" };
  const ariaNode = { dataset: { i18nAria: "canvasLabel" }, setAttribute(name, value) { this[name] = value; } };
  const root = { querySelectorAll(selector) {
    return selector === "[data-i18n]" ? [textNode] : selector === "[data-i18n-aria]" ? [ariaNode] : [];
  }};
  assert.equal(applyServiceTranslations(root, "tj"), "tj");
  assert.equal(textNode.textContent, "ОҒОЗИ РАВАНД");
  assert.ok(ariaNode["aria-label"].includes("Манзараи сеченака"));
});

test("route-level accessibility labels exist in all three languages", () => {
  for (const key of ["eyebrow", "skipControls", "homeAria", "relatedPages", "controlsLabel"]) {
    for (const language of serviceLanguageCodes) assert.ok(serviceTranslations[language][key], language + " missing " + key);
  }
});


test("embedded service copy is complete and localized across EN/RU/TJ", () => {
  for (const language of serviceLanguageCodes) {
    for (const key of ["embedTitle", "embedSubtitle", "embedDescription", "embedNotice", "runtimeError"]) {
      assert.ok(translateService(language, key).length > 8, language + " missing " + key);
    }
  }
  assert.match(translateService("en", "embedDescription"), /Spatial Lab/);
  assert.match(translateService("ru", "embedDescription"), /отключёнными/);
  assert.match(translateService("tj", "embedDescription"), /ҷудошуда/);
});

test("standalone language selector names and page titles are localized in all supported languages", () => {
  const expected = {
    en: { pageTitle: "3D Service Simulation", languageLabel: "Interface language" },
    ru: { pageTitle: "3D-сервисная симуляция", languageLabel: "Язык интерфейса" },
    tj: { pageTitle: "Симулятсияи хизматрасонии 3D", languageLabel: "Забони интерфейс" }
  };
  for (const language of serviceLanguageCodes) {
    for (const key of ["pageTitle", "languageLabel", "languageEnglish", "languageRussian", "languageTajik"]) {
      assert.ok(translateService(language, key).length > 0, language + " missing " + key);
    }
    assert.equal(translateService(language, "pageTitle"), expected[language].pageTitle);
    assert.equal(translateService(language, "languageLabel"), expected[language].languageLabel);
  }
});


test("robot transcript title, instructions, accessible name and cue count are localized",()=>{
 const expected={
  en:{title:"ROBOT DIALOGUE TRANSCRIPT",count:"{count} CUES"},
  ru:{title:"ПОЛНАЯ РАСШИФРОВКА ДИАЛОГА РОБОТОВ",count:"{count} РЕПЛИК"},
  tj:{title:"МАТНИ ПУРРАИ ГУФТУГӮИ РОБОТҲО",count:"{count} ҶУМЛА"}
 };
 for(const language of serviceLanguageCodes){
  assert.equal(translateService(language,"transcriptTitle"),expected[language].title);
  assert.ok(translateService(language,"transcriptHint").length>20);
  assert.ok(translateService(language,"transcriptLabel").length>12);
  assert.equal(translateService(language,"transcriptCount"),expected[language].count);
 }
});
