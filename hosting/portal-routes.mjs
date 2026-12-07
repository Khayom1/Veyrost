// These published documents have a browser route distinct from the storage key.
export const pageFiles = [
  "account.html",
  "add-cars/demo.html",
  "add-cars/index.html",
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
