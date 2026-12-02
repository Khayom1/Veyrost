export const NOT_FOUND_STORAGE_KEY = "veyrost-language";
const SUPPORTED_LOCALES = new Set(["en", "ru", "tj"]);
const TITLES = Object.freeze({
  en: "Page not found · VEYROST",
  ru: "Страница не найдена · VEYROST",
  tj: "Саҳифа ёфт нашуд · VEYROST"
});
const LANGUAGE_LABELS = Object.freeze({
  en: "Interface language",
  ru: "Язык интерфейса",
  tj: "Забони интерфейс"
});
const LANGUAGE_STATUS = Object.freeze({
  en: "Language changed to English.",
  ru: "Язык интерфейса изменён: русский.",
  tj: "Забон ба тоҷикӣ иваз шуд."
});

export function normalizeNotFoundLocale(value) {
  if (value === "tg") return "tj";
  return SUPPORTED_LOCALES.has(value) ? value : "en";
}

function safeStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function localeDatasetValue(node, prefix, locale) {
  const suffix = locale.charAt(0).toUpperCase() + locale.slice(1);
  return node?.dataset?.[prefix + suffix];
}

export function bindNotFoundPage({ documentRef = typeof document === "undefined" ? null : document, storage = safeStorage() } = {}) {
  if (!documentRef) return { locale: "en", apply: () => "en" };

  const textNodes = Array.from(documentRef.querySelectorAll?.("[data-locale-text]") || []);
  const ariaNodes = Array.from(documentRef.querySelectorAll?.("[data-locale-aria]") || []);
  const hrefNodes = Array.from(documentRef.querySelectorAll?.("[data-locale-href]") || []);
  const buttons = Array.from(documentRef.querySelectorAll?.("[data-lang]") || []);
  const languageGroup = documentRef.querySelector?.("[data-language-group]");
  const languageStatus = documentRef.querySelector?.("[data-language-status]");
  const description = documentRef.querySelector?.('meta[name="description"]');
  let current = "en";

  const apply = (requestedLocale) => {
    const locale = normalizeNotFoundLocale(requestedLocale);
    for (const node of textNodes) {
      const value = node?.dataset?.[locale];
      if (typeof value === "string") node.textContent = value;
    }
    for (const node of ariaNodes) {
      const value = localeDatasetValue(node, "aria", locale);
      if (typeof value === "string") node.setAttribute?.("aria-label", value);
    }
    for (const node of hrefNodes) {
      const value = localeDatasetValue(node, "href", locale);
      if (typeof value === "string" && value.startsWith("/") && !value.startsWith("//")) {
        node.setAttribute?.("href", value);
      }
    }
    for (const button of buttons) {
      const active = button?.dataset?.lang === locale;
      button?.setAttribute?.("aria-pressed", String(active));
      button?.classList?.toggle("active", active);
      if (button && "disabled" in button) button.disabled = false;
    }
    if (languageGroup) languageGroup.setAttribute?.("aria-label", LANGUAGE_LABELS[locale]);
    if (description) {
      const value = localeDatasetValue(description, "description", locale);
      if (typeof value === "string") description.content = value;
    }
    documentRef.documentElement.lang = locale === "tj" ? "tg" : locale;
    documentRef.title = TITLES[locale];
    current = locale;
    try {
      storage?.setItem?.(NOT_FOUND_STORAGE_KEY, locale);
    } catch {
      // Language switching remains usable when browser storage is unavailable.
    }
    return locale;
  };

  let initial = "en";
  try {
    initial = normalizeNotFoundLocale(storage?.getItem?.(NOT_FOUND_STORAGE_KEY));
  } catch {
    initial = "en";
  }
  for (const button of buttons) {
    button?.addEventListener?.("click", () => {
      const locale = apply(button.dataset?.lang);
      if (languageStatus) languageStatus.textContent = LANGUAGE_STATUS[locale];
    });
  }
  apply(initial);
  return {
    get locale() { return current; },
    apply
  };
}

if (typeof document !== "undefined") bindNotFoundPage({ documentRef: document });
