// A shared service or Help Center URL determines its edition, including on a first visit.
const locale = document.documentElement.lang;
try {
  localStorage.setItem("veyrost-language", locale === "tg" ? "tj" : locale);
} catch {
  // All language and contact links also work without browser storage.
}
