import { supabase } from "./veyrost-auth.mjs";

const LANGS = ["en","ru","tj"];
const STRINGS = {
  en:{overview:"Overview",projects:"Projects",orders:"Orders",workspace:"Workspace",company:"Company",research:"Research",contact:"Contact",menu:"Menu",account:"Account",signin:"Sign in",signout:"Sign out",myOrders:"My orders"},
  ru:{overview:"Обзор",projects:"Проекты",orders:"Заказы",workspace:"Рабочая среда",company:"Компания",research:"Исследования",contact:"Контакты",menu:"Меню",account:"Аккаунт",signin:"Войти",signout:"Выйти",myOrders:"Мои заказы"},
  tj:{overview:"Шарҳи умумӣ",projects:"Лоиҳаҳо",orders:"Фармоишҳо",workspace:"Муҳити корӣ",company:"Ширкат",research:"Таҳқиқот",contact:"Тамос",menu:"Меню",account:"Ҳисоб",signin:"Ворид шудан",signout:"Баромадан",myOrders:"Фармоишҳои ман"}
};
const path = location.pathname;
const isAccountPage = /(?:^|\/)account\.html$/.test(path);
const redirectTarget = (() => {
  const raw = location.pathname + location.search + location.hash;
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : "/index.html";
})();
function safeNext(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/index.html";
  try { const parsed = new URL(value, location.origin); return parsed.origin === location.origin ? parsed.pathname + parsed.search + parsed.hash : "/index.html"; }
  catch { return "/index.html"; }
}
const explicitRouteLanguage = path.endsWith("-ru.html") ? "ru" : path.endsWith("-tg.html") ? "tj" : "";
let language = "en";
try {
  const saved = localStorage.getItem("veyrost-language");
  language = explicitRouteLanguage ? (explicitRouteLanguage === "tg" ? "tj" : explicitRouteLanguage) : LANGS.includes(saved) ? saved : (document.documentElement.lang === "tg" ? "tj" : LANGS.includes(document.documentElement.lang) ? document.documentElement.lang : "en");
} catch {}
if (!LANGS.includes(language)) language = "en";

function buildShell(session) {
  const legacyControls = document.createElement("div");
  legacyControls.className = "vyr-legacy-controls";
  legacyControls.setAttribute("aria-hidden","true");
  document.body.appendChild(legacyControls);

  const legacyHeader = document.querySelector("body > header") || document.querySelector("header.topbar,header.hud,header.top,header.site-header,header.request-help-header,header.ohead");
  const profileHeader = Boolean(legacyHeader?.querySelector(".profile"));
  if (legacyHeader) {
    const selectors = [
      ".language-switch",".language-menu",".lang",".olang",".language-select",
      ".not-found-language",".language-nav",".service-language-switch",
      ".request-help-language-switch",".article-language-links:not(.article-feed-subscribe)",
      "#aura-language","#spatial-language"
    ];
    for (const selector of selectors) {
      legacyHeader.querySelectorAll(selector).forEach(node => legacyControls.appendChild(node));
    }
    if (legacyHeader.querySelector("#aura-toggle,#layout-toggle,#menuLock,#settingsLock,#spatial-diagnostics-toggle,#simulation-toggle,#reset-layout,#service-simulation,#exit-3d,#back-link") || legacyHeader.querySelector('a[href="../spatial.html"],a[href="../index.html"]')) {
      const existing = document.createElement("div");
      existing.className = "vyr-global-action-slot";
      existing.setAttribute("aria-label","Page tools");
      for (const selector of ["#aura-toggle","#layout-toggle","#menuLock","#settingsLock","#spatial-diagnostics-toggle","#simulation-toggle","#reset-layout","#service-simulation","#exit-3d","#back-link",'a[href="../spatial.html"]','a[href="../index.html"]']) {
        legacyHeader.querySelectorAll(selector).forEach(node => existing.appendChild(node));
      }
      window.__veyrostActionSlot = existing;
    }
    if (profileHeader) {
      legacyHeader.querySelectorAll(".language-nav").forEach(node => legacyControls.appendChild(node));
    } else {
      legacyHeader.classList.add("vyr-legacy-header-hidden");
    }
  }
  const otherLanguageControls = [
    ".language-switch",".language-nav",".service-language-switch",".lang",".olang",
    ".not-found-language","[data-article-locale]","#aura-language","#spatial-language"
  ];
  for (const selector of otherLanguageControls) {
    document.querySelectorAll(selector).forEach(node => {
      if (!legacyControls.contains(node)) legacyControls.appendChild(node.closest(".article-language-links") || node);
    });
  }

  const header = document.createElement("header");
  header.className = "vyr-global-header";
  header.innerHTML = `
    <div class="vyr-global-inner">
      <a class="vyr-global-brand" href="/index.html" aria-label="VEYROST home">
        <img src="/assets/veyrost-emblem.svg" alt="">
        <span><strong>VEYROST</strong><small>ENGINEERING GROUP</small></span>
      </a>
      <button class="vyr-global-menu-button" id="vyr-global-menu" type="button" aria-expanded="false" aria-controls="vyr-global-menu-panel" aria-label="Menu">☰</button>
      <div class="vyr-global-language" role="group" aria-label="Interface language">
        <button type="button" data-vyr-language="en" aria-pressed="false">EN</button>
        <button type="button" data-vyr-language="ru" aria-pressed="false">RU</button>
        <button type="button" data-vyr-language="tj" aria-pressed="false">TJ</button>
      </div>
      <a class="vyr-global-account" href="/account.html"><span id="vyr-global-account-label">Account</span></a>
      <button class="vyr-global-signout" id="vyr-global-signout" type="button" hidden>Sign out</button>
      <div id="vyr-global-action-mount"></div>
      <nav class="vyr-global-menu-panel" id="vyr-global-menu-panel" aria-label="Main navigation" hidden>
        <a href="/account.html" data-vyr-nav="account" data-vyr-menu-account>Account</a>
        <button type="button" data-vyr-menu-signout hidden>Sign out</button>
        <a href="/index.html" data-vyr-nav="overview">Overview</a>
        <a href="/projects.html" data-vyr-nav="projects">Projects</a>
        <a href="/orders.html" data-vyr-nav="orders">Orders</a>
        <a href="/orders.html#my-orders" data-vyr-nav="myOrders">My orders</a>
        <a href="/studio.html" data-vyr-nav="workspace">Workspace</a>
        <a href="/company.html" data-vyr-nav="company">Company</a>
        <a href="/research.html" data-vyr-nav="research">Research</a>
        <a href="/contact.html" data-vyr-nav="contact">Contact</a>
      </nav>
    </div>`;
  document.body.insertBefore(header, document.body.firstChild);
  const actionMount = header.querySelector("#vyr-global-action-mount");
  if (window.__veyrostActionSlot) actionMount.replaceWith(window.__veyrostActionSlot);
  else actionMount.remove();

  header.querySelector("#vyr-global-menu").addEventListener("click", () => {
    const panel = header.querySelector("#vyr-global-menu-panel");
    const open = panel.hidden;
    panel.hidden = !open;
    header.querySelector("#vyr-global-menu").setAttribute("aria-expanded",String(open));
  });
  document.addEventListener("click",event=>{
    if (!header.contains(event.target)) {
      header.querySelector("#vyr-global-menu-panel").hidden = true;
      header.querySelector("#vyr-global-menu").setAttribute("aria-expanded","false");
    }
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"){
      header.querySelector("#vyr-global-menu-panel").hidden=true;
      header.querySelector("#vyr-global-menu").setAttribute("aria-expanded","false");
    }
  });
  const menuSignOut=header.querySelector("[data-vyr-menu-signout]");
  async function signOutFrom(button){
    button.disabled=true;
    const {error}=await supabase.auth.signOut({scope:"local"});
    if(error){button.disabled=false;button.textContent=error.message;}
    else location.replace("/account.html");
  }
  header.querySelector("#vyr-global-signout").addEventListener("click",event=>signOutFrom(event.currentTarget));
  menuSignOut.addEventListener("click",event=>signOutFrom(event.currentTarget));

  const accountLabel=header.querySelector("#vyr-global-account-label");
  const signOut=header.querySelector("#vyr-global-signout");
  const updateAccount=nextSession=>{
    const user=nextSession?.user;
    signOut.hidden=!user;
    menuSignOut.hidden=!user;
    menuSignOut.textContent=STRINGS[language].signout;
    signOut.textContent=STRINGS[language].signout;
    accountLabel.textContent=user?.email || STRINGS[language].account;
    header.querySelector(".vyr-global-account").setAttribute("aria-label",user?.email ? "Account: "+user.email : STRINGS[language].signin);
  };
  updateAccount(session);
  for(const link of header.querySelectorAll("[data-vyr-nav]")){
    const key=link.dataset.vyrNav;
    link.textContent=STRINGS[language][key]||link.textContent;
    const href=new URL(link.href).pathname;
    if(href===path || (key==="orders" && path==="/orders.html")) link.setAttribute("aria-current","page");
  }
  window.__veyrostUpdateAccount=updateAccount;
  window.__veyrostUpdateLanguage=next=>{
    language=next;
    for(const button of header.querySelectorAll("[data-vyr-language]"))button.setAttribute("aria-pressed",String(button.dataset.vyrLanguage===next));
    for(const link of header.querySelectorAll("[data-vyr-nav]"))link.textContent=STRINGS[next][link.dataset.vyrNav]||link.textContent;
    if(!session)accountLabel.textContent=STRINGS[next].account;
    signOut.textContent=STRINGS[next].signout;
    menuSignOut.textContent=STRINGS[next].signout;
    header.querySelector("#vyr-global-menu").setAttribute("aria-label",STRINGS[next].menu);
    window.dispatchEvent(new CustomEvent("veyrost:languagechange",{detail:{language:next}}));
  };
  function legacyVariant(next){
    const variants=[...document.querySelectorAll('link[rel="alternate"][hreflang], a[hreflang], [data-request-help-language], [data-article-locale]')];
    const alias=next==="tj"?"tg":next;
    return variants.find(node=>{
      const locale=(node.getAttribute("hreflang")||node.dataset.requestHelpLanguage||node.dataset.articleLocale||"").toLowerCase();
      return locale===alias;
    })||null;
  }
  function applyNativeLanguage(next){
    const langSelect=legacyControls.querySelector("#aura-language,#spatial-language");
    if(langSelect){
      langSelect.value=next;
      langSelect.dispatchEvent(new Event("change",{bubbles:true}));
    }else{
      const oldButton=legacyControls.querySelector('[data-service-language="'+next+'"],[data-lang="'+next+'"],[data-language="'+next+'"]');
      if(oldButton)oldButton.click();
    }
    document.documentElement.lang=next==="tj"?"tg":next;
    window.dispatchEvent(new CustomEvent("veyrost:languagechange",{detail:{language:next}}));
    window.__veyrostUpdateLanguage?.(next);
  }
  header.querySelectorAll("[data-vyr-language]").forEach(button=>button.addEventListener("click",()=>{
    const next=button.dataset.vyrLanguage;
    if(!LANGS.includes(next))return;
    try{localStorage.setItem("veyrost-language",next);}catch{}
    const matching=legacyVariant(next);
    if(matching){
      const target=matching.getAttribute("href");
      if(target){
        const destination=new URL(target,location.href);
        if(destination.href!==location.href){location.assign(destination.href);return;}
      }
    }
    applyNativeLanguage(next);
  }));
  const initialVariant=legacyVariant(language);
  if(initialVariant && path !== "/account.html" && path !== "/index.html" && path !== "/orders.html"){
    const target=initialVariant.getAttribute("href");
    if(target){
      const destination=new URL(target,location.href);
      if(destination.href!==location.href && document.documentElement.lang.toLowerCase()!== (language==="tj"?"tg":language)){
        location.replace(destination.href);
        return;
      }
    }
  }
  applyNativeLanguage(language);

  window.__veyrostUpdateAccount?.(session);
}

const publicPage = isAccountPage || /\/google[a-f0-9]+\.html$/i.test(path);
let session = null;
try {
  const result=await supabase.auth.getSession();
  session=result.data?.session || null;
} catch (error) {
  if(!publicPage) {
    document.documentElement.classList.remove("vyr-auth-pending");
    location.replace("/account.html?error=session");
    throw error;
  }
}
if (!publicPage && !session) {
  try { sessionStorage.setItem("veyrost-auth-next",redirectTarget); } catch {}
  location.replace("/account.html?next="+encodeURIComponent(redirectTarget));
} else {
  document.documentElement.classList.remove("vyr-auth-pending");
  buildShell(session);
}
supabase.auth.onAuthStateChange((event,nextSession)=>{
  if(nextSession?.user) session=nextSession;
  else if(event==="SIGNED_OUT"){
    session=null;
    if(!publicPage)location.replace("/account.html");
  }
  window.__veyrostUpdateAccount?.(session);
});
