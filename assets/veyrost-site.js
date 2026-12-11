const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
const toast = (message) => {
  const node=$("#site-toast");
  if(!node) return;
  node.dataset.sourceMessage=message;
  node.textContent=(dictionaries[language]||{})[message]||message; node.classList.add("show");
  clearTimeout(window.__veyrostToastTimer);
  window.__veyrostToastTimer=setTimeout(()=>node.classList.remove("show"),2200);
};

// Shared animated navigation: one vertical dropdown across all breakpoints.
const menu=$("#menu-toggle");
const mobile=$("#mobile-nav");
const headerActions=$(".header-actions");
if(mobile)mobile.inert=!mobile.classList.contains("open");
const closeMobileMenu=({restoreFocus=false}={})=>{
  const wasOpen=Boolean(mobile?.classList.contains("open"));
  if(restoreFocus&&wasOpen)menu?.focus();
  else if(wasOpen&&mobile?.contains(document.activeElement))menu?.focus();
  if(mobile)mobile.inert=true;
  mobile?.classList.remove("open");
  mobile?.setAttribute("aria-hidden","true");
  menu?.setAttribute("aria-expanded","false");
  menu?.setAttribute("aria-label",navigationLabel(false));

};
menu?.addEventListener("click",()=>{
  const open=!mobile?.classList.contains("open");
  if(mobile)mobile.inert=!open;
  mobile?.classList.toggle("open",open);
  mobile?.setAttribute("aria-hidden",String(!open));
  menu.setAttribute("aria-expanded",String(open));
  menu.setAttribute("aria-label",navigationLabel(open));
});
$$("[data-close-menu]").forEach(link=>link.addEventListener("click",closeMobileMenu));
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&languageMenu?.hidden!==false&&mobile?.classList.contains("open")){event.preventDefault();closeMobileMenu({restoreFocus:true});}});
document.addEventListener("click",event=>{
  if(!mobile?.classList.contains("open"))return;
  if(event.target?.closest?.("#mobile-nav,#menu-toggle"))return;
  closeMobileMenu();
});
// Complete site localization: translate every rendered text node, not only navigation labels.
import { dictionaries } from "./veyrost-i18n.js?v=20261207-public2";
import { applyMotionPreference } from "./motion-preferences.mjs?v=20261202-mobilefix1";

applyMotionPreference(window);
import { filterProjects, getSafeRepositoryUrl } from "./project-directory.mjs";
import { getProjectProfilePath } from "./project-directory.mjs";
import { normalizeComparisonIds, toggleComparisonId, resolveComparisonProjects, PROJECT_COMPARE_LIMIT } from "./project-compare.mjs?v=20261202-project-compare1";
import { bindResponsiveLanguageSwitch } from "./responsive-language-switch.mjs?v=20261203-header-visible1";
const LANGUAGE_KEY="veyrost-language";
const supportedLanguage=value=>["en","ru","tj"].includes(value);
let languageStorage=null;try{languageStorage=window.localStorage}catch{}
function readLanguage(fallback="en"){
  try{const value=languageStorage?.getItem(LANGUAGE_KEY);return supportedLanguage(value)?value:"en"}catch{return fallback}
}
let language="en";
try{language=localStorage.getItem("veyrost-language")||"en"}catch(_){}
if(!supportedLanguage(language))language="en";
// Fixed-language Research documents own their localized content and canonical URL.
const fixedLocale=document.querySelector(".research-language-switch")?(document.documentElement.lang==="tg"?"tj":document.documentElement.lang):null;
if(supportedLanguage(fixedLocale))language=fixedLocale;
function navigationLabel(open){
  const key=open?"Close navigation":"Open navigation";
  const dictionary=dictionaries[language]||dictionaries.en;
  return dictionary[key]||key;
}
const translations={en:{},ru:{},tj:{}};
Object.assign(translations.en,{
 addCompare:"ADD TO COMPARE",removeCompare:"REMOVE FROM COMPARE",compareSelected:"COMPARE SELECTED",clearCompare:"Clear selection",
 compareHelp:"Choose up to three public projects.",compareSaved:"Saved on this device.",
 compareVolatile:"Selection is available only until this page closes because browser storage is unavailable.",
 compareLimit:"Maximum of three projects can be compared.",compareInvalid:"Only public projects with a verified GitHub source link can be compared.",
 compareTitle:"PROJECT COMPARISON",compareHeading:"Compare selected projects",compareDescription:"Compare domain, type, technology and current status.",
 compareClose:"Close comparison",compareDomain:"Domain",compareType:"Project type",compareTechnology:"Technology",compareStatus:"Current status",
 compareDescriptionLabel:"Description",compareRepository:"Open source repository ↗",compareUnsupported:"Comparison dialog is not supported in this browser."
});
Object.assign(translations.ru,{
 addCompare:"ДОБАВИТЬ ДЛЯ СРАВНЕНИЯ",removeCompare:"УБРАТЬ ИЗ СРАВНЕНИЯ",compareSelected:"СРАВНИТЬ ВЫБРАННОЕ",clearCompare:"Очистить выбор",
 compareHelp:"Выберите до трёх публичных проектов.",compareSaved:"Сохранено на этом устройстве.",
 compareVolatile:"Выбор будет доступен только до закрытия страницы: хранилище браузера недоступно.",
 compareLimit:"Можно сравнить не более трёх проектов.",compareInvalid:"Сравнивать можно только публичные проекты с проверенной ссылкой на GitHub.",
 compareTitle:"СРАВНЕНИЕ ПРОЕКТОВ",compareHeading:"Сравнить выбранные проекты",compareDescription:"Сравните направление, тип, технологию и текущий статус.",
 compareClose:"Закрыть сравнение",compareDomain:"Направление",compareType:"Тип проекта",compareTechnology:"Технология",compareStatus:"Текущий статус",
 compareDescriptionLabel:"Описание",compareRepository:"Открыть репозиторий ↗",compareUnsupported:"Этот браузер не поддерживает диалог сравнения."
});
Object.assign(translations.tj,{
 addCompare:"БАРОИ МУҚОИСА ИЛОВА КУН",removeCompare:"АЗ МУҚОИСА ХОРИҶ КУН",compareSelected:"МУҚОИСАИ ИНТИХОБШУДА",clearCompare:"Интихобро пок кун",
 compareHelp:"То се лоиҳаи кушодаро барои муқоиса интихоб кунед.",compareSaved:"Дар ин дастгоҳ нигоҳ дошта шуд.",
 compareVolatile:"Интихоб танҳо то бастани саҳифа дастрас мемонад, зеро хотираи браузер дастнорас аст.",
 compareLimit:"Дар як вақт то се лоиҳаро муқоиса кардан мумкин аст.",compareInvalid:"Танҳо лоиҳаҳои кушода бо пайванди санҷидашудаи GitHub муқоиса мешаванд.",
 compareTitle:"МУҚОИСАИ ЛОИҲАҲО",compareHeading:"Лоиҳаҳои интихобшударо муқоиса кунед",compareDescription:"Самт, навъи лоиҳа, технология ва ҳолати ҷориро муқоиса кунед.",
 compareClose:"Муқоисаро пӯшед",compareDomain:"Самт",compareType:"Навъи лоиҳа",compareTechnology:"Технология",compareStatus:"Ҳолати ҷорӣ",
 compareDescriptionLabel:"Тавсиф",compareRepository:"Кушодани репозиторий ↗",compareUnsupported:"Ин браузер равзанаи муқоисаро дастгирӣ намекунад."
});

const originalText=new WeakMap();
const originalAttrs=new WeakMap();
function translateDocument(){
  const dict=dictionaries[language]||dictionaries.en;
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  let node;
  while((node=walker.nextNode())){
    const parent=node.parentElement;
    if(!parent||/^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT)$/.test(parent.tagName))continue;
    if(!originalText.has(node))originalText.set(node,node.nodeValue);
    const source=originalText.get(node);
    const trimmed=source.trim();
    if(!trimmed)continue;
    const translated=dict[trimmed]??dictionaries.en[trimmed];
    if(translated!==undefined){
      const leading=source.match(/^\s*/)?.[0]||"";
      const trailing=source.match(/\s*$/)?.[0]||"";
      node.nodeValue=leading+translated+trailing;
    }else node.nodeValue=source;
  }
  $$("[placeholder],[title],[aria-label],[data-label]").forEach(el=>{
    if(!originalAttrs.has(el))originalAttrs.set(el,{});
    const saved=originalAttrs.get(el);
    ["placeholder","title","aria-label","data-label"].forEach(name=>{
      // The language button's accessible name follows its current visible code.
      if(name==="aria-label"&&el.id==="language-menu-toggle")return;
      if(el.hasAttribute(name)&&saved[name]===undefined)saved[name]=el.getAttribute(name);
      const source=saved[name];
      if(!source)return;
      const labelKeys={home:"Overview",projects:"Projects",studio:"Workspace",company:"Company",research:"Research",contact:"Contact",orders:"Orders"};
      const key=name==="data-label"?(labelKeys[source]||source):source;
      const value=dict[key]??dictionaries.en[key]??key;
      if(name==="data-label")el.dataset.label=source;
      else el.setAttribute(name,value);
      if(name==="aria-label")el.setAttribute(name,value);
    });
  });
  $$("[data-lang]").forEach(el=>{const active=el.dataset.lang===language;el.classList.toggle("active",active);el.setAttribute("aria-pressed",String(active));});
  const pageTitle=document.querySelector("title");
  if(pageTitle){
    if(!pageTitle.dataset.i18nSource)pageTitle.dataset.i18nSource=pageTitle.textContent;
    pageTitle.textContent=dict[pageTitle.dataset.i18nSource]??dictionaries.en[pageTitle.dataset.i18nSource]??pageTitle.dataset.i18nSource;
  }
  const metadataSelectors=[
    'meta[name="description"]',
    'meta[property="og:title"]',
    'meta[property="og:description"]',
    'meta[name="twitter:title"]',
    'meta[name="twitter:description"]'
  ];
  metadataSelectors.forEach(selector=>{
    $$(selector).forEach(meta=>{
      if(!meta.dataset.i18nSource)meta.dataset.i18nSource=meta.content;
      const source=meta.dataset.i18nSource;
      meta.content=dict[source]??dictionaries.en[source]??source;
    });
  });
  document.documentElement.lang=language==="tj"?"tg":language;
  document.documentElement.dataset.language=language;
}
function syncLanguageControls(){
  const selected=String(language||"en").toLowerCase();
  document.documentElement.dataset.activeLanguage=selected;
  $$("[data-lang]").forEach(button=>{
    const active=String(button.dataset.lang||"").toLowerCase()===selected;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",active?"true":"false");
    button.toggleAttribute("data-language-selected",active);
  });
  $$(".language-switch").forEach(group=>group.setAttribute("data-active-language",selected));
  const current=$("#language-current"); if(current) current.textContent=selected.toUpperCase();
  const trigger=$("#language-menu-toggle"); if(trigger) trigger.setAttribute("aria-label",selected.toUpperCase()+" · "+({en:"Choose language",ru:"Выбрать язык",tj:"Интихоби забон"}[selected]||"Choose language"));
}
function applyLanguage(){
  translateDocument();
  syncLanguageControls();
  document.querySelectorAll("[data-help-center]").forEach(link=>{link.href={en:"/help",ru:"/help-ru",tj:"/help-tg"}[language]||"/help";});
  $$("[data-brief-link]").forEach(link=>{link.href={en:"/brief",ru:"/brief-ru",tj:"/brief-tg"}[language];});
  $$("[data-service-guide]").forEach(link=>{
    link.href={en:"/services",ru:"/services-ru",tj:"/services-tg"}[language];
  });
  menu?.setAttribute("aria-label",navigationLabel(Boolean(mobile?.classList.contains("open"))));
  const toastNode=$("#site-toast");
  if(toastNode?.classList.contains("show")&&toastNode.dataset.sourceMessage)toastNode.textContent=(dictionaries[language]||{})[toastNode.dataset.sourceMessage]||toastNode.dataset.sourceMessage;
  window.dispatchEvent(new Event("veyrost:languagechange"));
}
const languageTrigger=$("#language-menu-toggle"), languageMenu=$("#language-menu");
function closeLanguageMenu(){if(languageMenu)languageMenu.hidden=true;languageTrigger?.setAttribute("aria-expanded","false");}
languageTrigger?.addEventListener("click",event=>{
  event.preventDefault();event.stopPropagation();
  const opening=languageMenu?.hidden===true;
  if(languageMenu)languageMenu.hidden=!opening;
  languageTrigger.setAttribute("aria-expanded",String(opening));
});
document.addEventListener("click",event=>{if(!event.target?.closest?.(".language-switch"))closeLanguageMenu();});
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&languageMenu?.hidden===false){event.preventDefault();closeLanguageMenu();languageTrigger?.focus();}});
document.addEventListener("click",event=>{
  const button=event.target?.closest?.("[data-lang]");
  if(!button)return;
  const next=String(button.dataset.lang||"en").toLowerCase();
  if(!supportedLanguage(next)||supportedLanguage(fixedLocale))return;
  language=next; closeLanguageMenu();
  if(languageMenu?.contains(button))languageTrigger?.focus();
  try{localStorage.setItem("veyrost-language",language)}catch(_){}
  applyLanguage();
},true);
applyLanguage();
// Storage events from a different tab update shared-language pages without writing back.
function refreshStoredLanguage(){
  if(!languageStorage||supportedLanguage(fixedLocale))return;
  const next=readLanguage(language);
  if(next!==language){language=next;applyLanguage()}
}
window.addEventListener("storage",event=>{
  if(!languageStorage||event.storageArea!==languageStorage)return;
  if(event.key===LANGUAGE_KEY||event.key===null)refreshStoredLanguage();
});
window.addEventListener("pageshow",event=>{if(event.persisted)refreshStoredLanguage()});
// Keep the existing EN/RU/TJ control reachable on phones by placing the same
// control inside the mobile menu; return it to the header at desktop widths.
const languageSwitch=$(".header-actions .language-switch");
if(languageSwitch&&headerActions&&mobile){
  bindResponsiveLanguageSwitch({switcher:languageSwitch,headerActions,mobileNav:mobile,windowRef:window});
}
// Local search and pins own their localized text; avoid a full-document walk on each keystroke.
const languageObserver=new MutationObserver(records=>{if(records.some(record=>record.addedNodes.length&&!record.target.closest?.(".vp-home-search,#vp-dialog,#vp-shortcuts,.vp-app-filter,.vp-apps")))translateDocument()});
languageObserver.observe(document.body,{childList:true,subtree:true});

// Project directory search/filter and a local, public-only comparison workspace.
const projectGrid=$("#project-grid");
if(projectGrid&&Array.isArray(window.VEYROST_PROJECTS)){
 const input=$("#project-search"),filter=$("#project-filter"),count=$("#project-count");
 const compareBar=$("#project-compare-bar"),compareCount=$("#project-compare-count"),compareStorage=$("#project-compare-storage");
 const compareOpen=$("#project-compare-open"),compareClear=$("#project-compare-clear"),compareDialog=$("#project-compare-dialog");
 const compareClose=$("#project-compare-close"),compareContent=$("#project-compare-content"),all=window.VEYROST_PROJECTS;
 const storageKey="veyrost-project-comparison:v1";let selectedIds=[],storageAvailable=true;
 const copy=key=>{const labels=translations[language]||translations.en;return labels[key]??translations.en[key]??key;};
 try{selectedIds=normalizeComparisonIds(JSON.parse(window.localStorage.getItem(storageKey)||"[]"),all);}catch(_){storageAvailable=false;selectedIds=[];}
 const persistSelection=()=>{try{window.localStorage.setItem(storageKey,JSON.stringify(selectedIds));storageAvailable=true;}catch(_){storageAvailable=false;}};
 const renderStaticCompareLabels=()=>{$$("[data-compare-copy]").forEach(node=>node.textContent=copy(node.dataset.compareCopy));$$("[data-compare-aria]").forEach(node=>node.setAttribute("aria-label",copy(node.dataset.compareAria)));};
 const renderCompareBar=()=>{
  if(compareBar)compareBar.hidden=selectedIds.length===0;
  if(compareCount)compareCount.textContent=`${selectedIds.length} / ${PROJECT_COMPARE_LIMIT}`;
  if(compareStorage)compareStorage.textContent=copy(storageAvailable?"compareSaved":"compareVolatile");
  if(compareOpen){compareOpen.disabled=selectedIds.length<2;compareOpen.textContent=copy("compareSelected");}
  if(compareClear){compareClear.disabled=selectedIds.length===0;compareClear.textContent=copy("clearCompare");}
  renderStaticCompareLabels();
 };
 const renderCompareDialog=()=>{
  if(!compareContent)return;
  compareContent.innerHTML=resolveComparisonProjects(selectedIds,all).map(project=>{
   const repositoryUrl=getSafeRepositoryUrl(project.url);
   return `<article class="project-compare-column"><div class="tag purple">${escapeHTML(project.group)}</div><h3>${escapeHTML(project.name)}</h3><dl>
   <div><dt>${escapeHTML(copy("compareDomain"))}</dt><dd>${escapeHTML(project.group)}</dd></div>
   <div><dt>${escapeHTML(copy("compareType"))}</dt><dd>${escapeHTML(project.type)}</dd></div>
   <div><dt>${escapeHTML(copy("compareTechnology"))}</dt><dd>${escapeHTML(project.language)}</dd></div>
   <div><dt>${escapeHTML(copy("compareStatus"))}</dt><dd>${escapeHTML(project.status)}</dd></div>
   <div><dt>${escapeHTML(copy("compareDescriptionLabel"))}</dt><dd>${escapeHTML(project.description)}</dd></div></dl>
   ${repositoryUrl?`<a class="arrow-link" href="${escapeHTML(repositoryUrl)}" target="_blank" rel="noopener noreferrer">${escapeHTML(copy("compareRepository"))}</a>`:""}
   <button class="project-compare-remove" type="button" data-compare-remove="${escapeHTML(project.id)}">${escapeHTML(copy("removeCompare"))}</button></article>`;
  }).join("");
 };
 const render=()=>{
  const query=(input?.value||"").trim().toLowerCase(),group=filter?.value||"All",localeDictionary=dictionaries[language]||{};
  const list=filterProjects(all,{query,group,dictionary:localeDictionary}).filter(p=>p.visibility!=="private"&&getSafeRepositoryUrl(p.url));
  projectGrid.innerHTML=list.length?list.map(p=>{
   const repositoryUrl=getSafeRepositoryUrl(p.url);
   const sourceLink=repositoryUrl?`<a class="arrow-link" href="${escapeHTML(repositoryUrl)}" target="_blank" rel="noopener noreferrer">SOURCE REPOSITORY ↗</a>`:'<span class="tag">SOURCE LINK UNAVAILABLE</span>';
   const selected=selectedIds.includes(p.id);
   const compareControl=repositoryUrl&&p.visibility!=="private"?`<button class="project-compare-toggle" type="button" data-project-compare="${escapeHTML(p.id)}" aria-pressed="${selected}">${escapeHTML(copy(selected?"removeCompare":"addCompare"))}</button>`:"";
   return `<article class="card project-card" data-veyrost-layout-item data-layout-id="project-${escapeHTML(p.id)}">
    <div class="card-foot"><span class="tag purple">${escapeHTML(p.group)}</span><span class="tag">${escapeHTML(p.status)}</span></div>
    <h3>${getProjectProfilePath(p.id)?`<a href="${escapeHTML(getProjectProfilePath(p.id))}" data-project-profile="${escapeHTML(p.id)}">${escapeHTML(p.name)}</a>`:escapeHTML(p.name)}</h3><div class="project-repo">${escapeHTML(p.repo)} · ${escapeHTML(p.language)}</div><p class="description">${escapeHTML(p.description)}</p>
    <div class="project-meta"><span class="tag">${escapeHTML(p.type)}</span>${p.updated?'<span class="tag">'+escapeHTML(p.updated)+'</span>':''}</div>
    ${compareControl?`<div class="project-card-actions">${compareControl}</div>`:""}
    <div class="card-foot"><span class="project-repo">PUBLIC REPOSITORY</span>${sourceLink}</div></article>`;
  }).join(""):'<div class="empty-state">No projects match this search. Try another term or category.</div>';
  const locale=dictionaries[language]||{};
  if(count)count.textContent=`${list.length} ${locale["PUBLIC PROJECTS"]||"PUBLIC PROJECTS"}`;
  renderCompareBar();if(compareDialog?.open)renderCompareDialog();
 };
 function escapeHTML(value){return String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));}
 projectGrid.addEventListener("click",event=>{
  const button=event.target?.closest?.("[data-project-compare]");if(!button)return;
  const result=toggleComparisonId(selectedIds,button.dataset.projectCompare,all);
  if(result.action==="limit"){toast(copy("compareLimit"));return;}
  if(result.action==="invalid"){toast(copy("compareInvalid"));return;}
  selectedIds=result.ids;persistSelection();render();
 });
 compareContent?.addEventListener("click",event=>{
  const button=event.target?.closest?.("[data-compare-remove]");if(!button)return;
  selectedIds=toggleComparisonId(selectedIds,button.dataset.compareRemove,all).ids;persistSelection();render();
 });
 compareOpen?.addEventListener("click",()=>{
  if(selectedIds.length<2)return;renderCompareDialog();
  if(typeof compareDialog?.showModal==="function")compareDialog.showModal();else toast(copy("compareUnsupported"));
 });
 compareClose?.addEventListener("click",()=>compareDialog?.close());
 compareDialog?.addEventListener("click",event=>{if(event.target===compareDialog)compareDialog.close();});
 compareDialog?.addEventListener("close",()=>{if(compareOpen&&!compareOpen.disabled)compareOpen.focus();else input?.focus();});
 compareClear?.addEventListener("click",()=>{selectedIds=[];persistSelection();render();if(compareDialog?.open)compareDialog.close();input?.focus();});
 window.addEventListener("storage",event=>{
  if(event.key!==storageKey&&event.key!==null)return;
  try{selectedIds=normalizeComparisonIds(JSON.parse(event.newValue||"[]"),all);storageAvailable=true;}catch(_){selectedIds=[];storageAvailable=false;}
  render();
 });
 input?.addEventListener("input",render);filter?.addEventListener("change",render);window.addEventListener("veyrost:languagechange",render);render();
}

// Settings switches are deliberately local preferences, not fake cloud controls.
try{document.documentElement.classList.toggle("veyrost-compact",localStorage.getItem("veyrost-setting:compact-layout")==="true");}catch{}
$$("[data-local-toggle]").forEach(button=>{
  const key="veyrost-setting:"+button.dataset.localToggle;
  let saved=null;
  try{saved=localStorage.getItem(key)}catch(_){}
  let systemReducedMotion=false;
  if(saved===null&&button.dataset.localToggle==="reduced-motion"){
    try{systemReducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true}catch(_){}
  }
  const value=saved===null?(systemReducedMotion||button.dataset.default==="true"):saved==="true";
  button.setAttribute("aria-checked",String(value));
  if(button.dataset.localToggle==="compact-layout")document.documentElement.classList.toggle("veyrost-compact",value);
  button.addEventListener("click",()=>{
    const next=button.getAttribute("aria-checked")!=="true";
    button.setAttribute("aria-checked",String(next));
    let persisted=true;
    try{localStorage.setItem(key,String(next))}catch(_){persisted=false}
    if(button.dataset.localToggle==="compact-layout")document.documentElement.classList.toggle("veyrost-compact",next);
    if(button.dataset.localToggle==="reduced-motion"){
      document.documentElement.classList.toggle("reduced-motion",next);
      document.documentElement.classList.toggle("veyrost-motion-full",!next);
      window.dispatchEvent(new Event("veyrost:motionpreferencechange"));
    }
    toast(persisted?"Preference saved on this device.":"Preference changed for this session; browser storage is unavailable.");
  });
});

// Back-to-top button (site expander addition)
(function() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'back-to-top';
  btn.setAttribute('aria-label', 'Back to top');
  btn.textContent = '↑';
  btn.style.cssText = `
    position: fixed;
    bottom: max(28px, env(safe-area-inset-bottom, 0px) + 12px);
    right: 28px;
    width: 46px;
    height: 46px;
    border-radius: 14px;
    border: 1px solid #242c3b;
    background: #10141ef0;
    color: #edf1f8;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
    opacity: 0;
    pointer-events: none;
    transition: opacity .25s ease, transform .25s ease, background .2s;
    z-index: 85;
    backdrop-filter: blur(12px);
    box-shadow: 0 4px 20px #00000040;
  `;
  document.body.appendChild(btn);
  const label=()=>btn.setAttribute("aria-label",({en:"Back to top",ru:"Наверх",tj:"Ба боло"})[language]||"Back to top");
  window.addEventListener("veyrost:languagechange",label);label();

  const toggle = () => {
    const show = window.scrollY > 380;
    btn.style.opacity = show ? '1' : '0';
    btn.style.pointerEvents = show ? 'auto' : 'none';
    btn.tabIndex = show ? 0 : -1;
    btn.setAttribute('aria-hidden', String(!show));
    btn.style.transform = show ? 'translateY(0)' : 'translateY(8px)';
  };
  window.addEventListener('scroll', toggle, { passive: true });
  toggle();

  btn.addEventListener('click', () => {
    const reduced=document.documentElement.classList.contains("reduced-motion");
    window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
    const heading=document.querySelector("main h1");
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
  });

  btn.addEventListener('mouseenter', () => { btn.style.background = '#1a2030'; });
  btn.addEventListener('mouseleave', () => { btn.style.background = '#10141ef0'; });
})();
