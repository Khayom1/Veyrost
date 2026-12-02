const pageLanguage = document.documentElement.lang.toLowerCase();
const storageLanguage = pageLanguage === "tg" ? "tj" : pageLanguage;
if (["en", "ru", "tj"].includes(storageLanguage)) {
  try {
    localStorage.setItem("veyrost-language", storageLanguage);
  } catch {
    // Static page copy and direct locale links remain usable when storage is unavailable.
  }
}
