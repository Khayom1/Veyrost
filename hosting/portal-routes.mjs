// These published documents have a browser route distinct from the storage key.
export const pageFiles = [
  "account.html",
  "add-cars/demo.html",
  "add-cars/index.html",
  "brief.html",
  "brief-ru.html",
  "brief-tg.html",
  "company.html",
  "contact.html",
  "dashboard.html",
  "index.html",
  "help.html",
  "help-ru.html",
  "help-tg.html",
  "moderator.html",
  "orders.html",
  "person-ru.html",
  "person-tg.html",
  "person.html",
  "portfolio.html",
  "posts/cepochka-protivorechiy-prompt-tehnika-ru.html",
  "posts/chain-of-contradiction-prompt-technique-en.html",
  "posts/chain-of-contradiction-prompt-technique-tg.html",
  "posts/counterfactual-adversarial-self-critique-prompt-en.html",
  "posts/counterfactual-adversarial-self-critique-prompt-tg.html",
  "posts/devils-advocate-prompt-ai-self-critique-en.html",
  "posts/devils-advocate-prompt-ai-self-critique-tg.html",
  "posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html",
  "posts/prompt-advokat-dyavola-samokritika-ii-ru.html",
  "posts/three-phase-verification-prompt-en.html",
  "posts/three-phase-verification-prompt-tg.html",
  "posts/trehfaznaya-verifikaciya-prompt-ru.html",
  "press.html",
  "privacy.html",
  "terms.html",
  "project-aura.html",
  "project-bozorcha.html",
  "project-shahrvand.html",
  "project-skillguard.html",
  "project-veyrost-devkit.html",
  "products.html",
  "projects.html",
  "reports.html",
  "request-help-ru.html",
  "request-help-tg.html",
  "request-help.html",
  "research-ru.html",
  "research-tg.html",
  "research.html",
  "services-ru.html",
  "services-tg.html",
  "services.html",
  "studio.html",
];

export const routes = new Map(pageFiles.map(file => {
  const path = "/" + file;
  const route = path.endsWith("/index.html") ? path.slice(0, -10) :
    path.replace(/^\/project-/, "/projects/").slice(0, -5);
  return [path, route];
}));
export const storagePaths = new Map(Array.from(routes, ([file, path]) => [path, file]));

// The route inventory defines publication and indexing intent, not authorization.
// RLS and the existing auth guard remain the enforcement boundary for user data.
export const privateRoutes = Object.freeze(["/account","/orders","/dashboard","/moderator","/studio"]);
export const demoRoutes = Object.freeze(["/add-cars/","/add-cars/demo"]);
export const indexableRoutes = Object.freeze([...storagePaths.keys()].filter(path => !privateRoutes.includes(path) && !demoRoutes.includes(path)));
export const localeGroups = Object.freeze([
  { en: "/brief.html", ru: "/brief-ru.html", tg: "/brief-tg.html" },
  { en: "/help.html", ru: "/help-ru.html", tg: "/help-tg.html" },
  { en: "/services.html", ru: "/services-ru.html", tg: "/services-tg.html" },
  { en: "/request-help.html", ru: "/request-help-ru.html", tg: "/request-help-tg.html" },
  { en: "/person.html", ru: "/person-ru.html", tg: "/person-tg.html" },
  { en: "/research.html", ru: "/research-ru.html", tg: "/research-tg.html" },
  { en: "/posts/counterfactual-adversarial-self-critique-prompt-en.html", ru: "/posts/kontrfakticheskaya-sostyazatelnaya-samokritika-pro-ru.html", tg: "/posts/counterfactual-adversarial-self-critique-prompt-tg.html" },
  { en: "/posts/three-phase-verification-prompt-en.html", ru: "/posts/trehfaznaya-verifikaciya-prompt-ru.html", tg: "/posts/three-phase-verification-prompt-tg.html" },
  { en: "/posts/chain-of-contradiction-prompt-technique-en.html", ru: "/posts/cepochka-protivorechiy-prompt-tehnika-ru.html", tg: "/posts/chain-of-contradiction-prompt-technique-tg.html" },
  { en: "/posts/devils-advocate-prompt-ai-self-critique-en.html", ru: "/posts/prompt-advokat-dyavola-samokritika-ii-ru.html", tg: "/posts/devils-advocate-prompt-ai-self-critique-tg.html" }
].map(group => Object.freeze(group)));
export function routeClassification(path) {
  const canonical = routes.get(path) ?? path;
  if (privateRoutes.includes(canonical)) return "private";
  if (demoRoutes.includes(canonical)) return "demo";
  if (indexableRoutes.includes(canonical)) return "public";
  return null;
}
