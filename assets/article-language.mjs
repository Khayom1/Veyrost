export const ARTICLE_LANGUAGE_STORAGE_KEY = "veyrost-language";
export const ARTICLE_LANGUAGE_GROUPS = Object.freeze([
  Object.freeze({
    en: "/posts/counterfactual-adversarial-self-critique-prompt-en.html",
    ru: "/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
    tj: "/posts/counterfactual-adversarial-self-critique-prompt-tg.html"
  }),
  Object.freeze({
    en: "/posts/three-phase-verification-prompt-en.html",
    ru: "/posts/trehfaznaya-verifikaciya-prompt-ru.html",
    tj: "/posts/three-phase-verification-prompt-tg.html"
  }),
  Object.freeze({
    en: "/posts/chain-of-contradiction-prompt-technique-en.html",
    ru: "/posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
    tj: "/posts/chain-of-contradiction-prompt-technique-tg.html"
  }),
  Object.freeze({
    en: "/posts/devils-advocate-prompt-ai-self-critique-en.html",
    ru: "/posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
    tj: "/posts/devils-advocate-prompt-ai-self-critique-tg.html"
  })
]);
const SUPPORTED_LOCALES = new Set(["en", "ru", "tj"]);

export function normalizeArticleLocale(value) {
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

export function bindArticleLanguage({ documentRef = typeof document === "undefined" ? null : document, storage = safeStorage() } = {}) {
  if (!documentRef) return { locale: "en", persist: () => "en" };
  const current = normalizeArticleLocale(documentRef.documentElement?.lang);
  const links = Array.from(documentRef.querySelectorAll?.("[data-article-locale]") || []);
  const persist = (requestedLocale) => {
    const locale = normalizeArticleLocale(requestedLocale);
    try {
      storage?.setItem?.(ARTICLE_LANGUAGE_STORAGE_KEY, locale);
    } catch {
      // Ordinary anchor navigation remains available when storage is denied.
    }
    return locale;
  };

  for (const link of links) {
    const rawLocale = link?.dataset?.articleLocale;
    if (!SUPPORTED_LOCALES.has(rawLocale)) continue;
    const locale = normalizeArticleLocale(rawLocale);
    if (locale === current) link.setAttribute?.("aria-current", "page");
    else link.removeAttribute?.("aria-current");
    link.addEventListener?.("click", () => persist(locale));
  }
  persist(current);
  return { locale: current, persist };
}

if (typeof document !== "undefined") bindArticleLanguage({ documentRef: document });
