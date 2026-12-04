import "../matter-engine.js?v=20261112-2";
import { AuraController } from "../aura-engine.mjs";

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
const closeMobileMenu=({restoreFocus=false}={})=>{
  const wasOpen=Boolean(mobile?.classList.contains("open"));
  mobile?.classList.remove("open");
  mobile?.setAttribute("aria-hidden","true");
  menu?.setAttribute("aria-expanded","false");
  menu?.setAttribute("aria-label",navigationLabel(false));
  if(restoreFocus&&wasOpen)menu?.focus();
};
menu?.addEventListener("click",(event)=>{
  if(menu.dataset.detached==="true"||document.documentElement.classList.contains("veyrost-layout-editing")){
    event.preventDefault();event.stopImmediatePropagation();return;
  }
  const open=!mobile?.classList.contains("open");
  mobile?.classList.toggle("open",open);
  mobile?.setAttribute("aria-hidden",String(!open));
  menu.setAttribute("aria-expanded",String(open));
  menu.setAttribute("aria-label",navigationLabel(open));
});
$$("[data-close-menu]").forEach(link=>link.addEventListener("click",closeMobileMenu));
document.addEventListener("keydown",event=>{if(event.key==="Escape")closeMobileMenu({restoreFocus:true})});
document.addEventListener("click",event=>{
  if(!mobile?.classList.contains("open"))return;
  if(event.target?.closest?.("#mobile-nav,#menu-toggle"))return;
  closeMobileMenu();
});
// Complete site localization: translate every rendered text node, not only navigation labels.
import { dictionaries } from "./veyrost-i18n.js?v=20261203-complete-dictionary1";
import { readLayout, getLayoutOffset, saveLayout } from "./layout-storage.mjs";
import { applyMotionPreference } from "./motion-preferences.mjs?v=20261202-mobilefix1";

applyMotionPreference(window);
import { filterProjects, getSafeRepositoryUrl } from "./project-directory.mjs";
import { normalizeComparisonIds, toggleComparisonId, resolveComparisonProjects, PROJECT_COMPARE_LIMIT } from "./project-compare.mjs?v=20261202-project-compare1";
import { bindResponsiveLanguageSwitch } from "./responsive-language-switch.mjs?v=20261203-header-visible1";
let language="en";
try{language=localStorage.getItem("veyrost-language")||"en"}catch(_){}
if(!dictionaries[language])language="en";
function navigationLabel(open){
  const key=open?"Close navigation":"Open navigation";
  const dictionary=dictionaries[language]||dictionaries.en;
  return dictionary[key]||key;
}
const translations={
 en:{move:"LAYOUT",done:"DONE",auraOn:"AURA",auraOff:"AURA",testTitle:"BUTTON LAB",testState:"STATE: OFF",testCount:"COUNT: 0",testPing:"PING",testReset:"RESET",testActive:"STATE: ON",testPinged:"SIGNAL SENT",editHint:"Layout editing is active. Drag cards or categories to rearrange them.",saved:"Workspace arrangement saved.",menuRisk:"MENU DETACHED · SYSTEM RISK",repairMenu:"REPAIR MENU",menuRestored:"Menu button restored to its original position."},
 ru:{move:"МАКЕТ",done:"ГОТОВО",auraOn:"AURA",auraOff:"AURA",testTitle:"ТЕСТ КНОПОК",testState:"СОСТОЯНИЕ: ВЫКЛ",testCount:"СЧЁТ: 0",testPing:"СИГНАЛ",testReset:"СБРОС",testActive:"СОСТОЯНИЕ: ВКЛ",testPinged:"СИГНАЛ ОТПРАВЛЕН",editHint:"Режим редактирования активен. Перетаскивайте карточки и категории.",saved:"Расположение сохранено.",menuRisk:"КНОПКА МЕНЮ СМЕЩЕНА · РИСК СИСТЕМЫ",repairMenu:"ВОССТАНОВИТЬ МЕНЮ",menuRestored:"Кнопка меню возвращена на исходное место."},
 tj:{move:"ТАРҲ",done:"ТАЙЁР",auraOn:"AURA",auraOff:"AURA",testTitle:"САНҶИШИ ТУГМАҲО",testState:"ҲОЛАТ: ХОМӮШ",testCount:"ШУМОР: 0",testPing:"СИГНАЛ",testReset:"АЗ НАВ",testActive:"ҲОЛАТ: ФАЪОЛ",testPinged:"СИГНАЛ ФИРИСТОДА ШУД",editHint:"Реҷаи таҳрир фаъол аст. Кортҳо ва гурӯҳҳоро ҷойиваз кунед.",saved:"Тарҳ нигоҳ дошта шуд.",menuRisk:"ТУГМАИ МЕНЮ ҶОЙИ ХУДРО ТАРК КАРД · ХАТАРИ СИСТЕМАВӢ",repairMenu:"МЕНЮРО ДУРУСТ КУН",menuRestored:"Тугмаи меню ба ҷойи аслиаш баргашт."}
};
Object.assign(translations.en,{
 addCompare:"ADD TO COMPARE",removeCompare:"REMOVE FROM COMPARE",compareSelected:"COMPARE SELECTED",clearCompare:"Clear selection",
 compareHelp:"Choose up to three public projects. Private records are excluded.",compareSaved:"Saved on this device.",
 compareVolatile:"Selection is available only until this page closes because browser storage is unavailable.",
 compareLimit:"Maximum of three projects can be compared.",compareInvalid:"Only public projects with a verified GitHub source link can be compared.",
 compareTitle:"PROJECT COMPARISON",compareHeading:"Compare selected projects",compareDescription:"Compare domain, type, technology and current status.",
 compareClose:"Close comparison",compareDomain:"Domain",compareType:"Project type",compareTechnology:"Technology",compareStatus:"Current status",
 compareDescriptionLabel:"Description",compareRepository:"Open source repository ↗",compareUnsupported:"Comparison dialog is not supported in this browser."
});
Object.assign(translations.ru,{
 addCompare:"ДОБАВИТЬ ДЛЯ СРАВНЕНИЯ",removeCompare:"УБРАТЬ ИЗ СРАВНЕНИЯ",compareSelected:"СРАВНИТЬ ВЫБРАННОЕ",clearCompare:"Очистить выбор",
 compareHelp:"Выберите до трёх публичных проектов. Закрытые записи исключены.",compareSaved:"Сохранено на этом устройстве.",
 compareVolatile:"Выбор будет доступен только до закрытия страницы: хранилище браузера недоступно.",
 compareLimit:"Можно сравнить не более трёх проектов.",compareInvalid:"Сравнивать можно только публичные проекты с проверенной ссылкой на GitHub.",
 compareTitle:"СРАВНЕНИЕ ПРОЕКТОВ",compareHeading:"Сравнить выбранные проекты",compareDescription:"Сравните направление, тип, технологию и текущий статус.",
 compareClose:"Закрыть сравнение",compareDomain:"Направление",compareType:"Тип проекта",compareTechnology:"Технология",compareStatus:"Текущий статус",
 compareDescriptionLabel:"Описание",compareRepository:"Открыть репозиторий ↗",compareUnsupported:"Этот браузер не поддерживает диалог сравнения."
});
Object.assign(translations.tj,{
 addCompare:"БАРОИ МУҚОИСА ИЛОВА КУН",removeCompare:"АЗ МУҚОИСА ХОРИҶ КУН",compareSelected:"МУҚОИСАИ ИНТИХОБШУДА",clearCompare:"Интихобро пок кун",
 compareHelp:"То се лоиҳаи кушодаро барои муқоиса интихоб кунед. Сабтҳои хусусӣ дохил намешаванд.",compareSaved:"Дар ин дастгоҳ нигоҳ дошта шуд.",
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
      if(el.hasAttribute(name)&&saved[name]===undefined)saved[name]=el.getAttribute(name);
      const source=saved[name];
      if(!source)return;
      const labelKeys={home:"Overview",projects:"Projects",studio:"Workspace",company:"Company",research:"Research",contact:"Contact",auraOff:"AURA OFF",auraOn:"AURA ON",move:"MOVE ITEMS"};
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
  const trigger=$("#language-menu-toggle"); if(trigger) trigger.setAttribute("aria-label",({en:"Language: English",ru:"Язык: русский",tj:"Забон: тоҷикӣ"})[selected]||"Choose language");
}
function applyLanguage(){
  translateDocument();
  syncLanguageControls();
  menu?.setAttribute("aria-label",navigationLabel(Boolean(mobile?.classList.contains("open"))));
  const t=dictionaries[language]||dictionaries.en;
  const edit=$("#layout-toggle");
  if(edit)edit.textContent=edit.getAttribute("aria-pressed")==="true"?(translations[language]||translations.en).done:(translations[language]||translations.en).move;
  const hint=$("#edit-hint");
  if(hint)hint.textContent=(translations[language]||translations.en).editHint;
  const statusNode=$("#aura-status");
  if(statusNode?.dataset.message)statusNode.textContent=(dictionaries[language]||{})[statusNode.dataset.message]||statusNode.dataset.message;
  const toastNode=$("#site-toast");
  if(toastNode?.classList.contains("show")&&toastNode.dataset.sourceMessage)toastNode.textContent=(dictionaries[language]||{})[toastNode.dataset.sourceMessage]||toastNode.dataset.sourceMessage;
  window.dispatchEvent(new Event("veyrost:languagechange"));
  const aura=$("#aura-toggle");
  if(aura){const state=aura.getAttribute("aria-pressed")==="true";aura.textContent=state?(translations[language]||translations.en).auraOn:(translations[language]||translations.en).auraOff;}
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
document.addEventListener("keydown",event=>{if(event.key==="Escape"){closeLanguageMenu();languageTrigger?.focus();}});
document.addEventListener("click",event=>{
  const button=event.target?.closest?.("[data-lang]");
  if(!button)return;
  const next=String(button.dataset.lang||"en").toLowerCase();
  if(!dictionaries[next])return;
  language=next; closeLanguageMenu();
  try{localStorage.setItem("veyrost-language",language)}catch(_){}
  applyLanguage();
},true);
applyLanguage();
// Keep the existing EN/RU/TJ control reachable on phones by placing the same
// control inside the mobile menu; return it to the header at desktop widths.
const languageSwitch=$(".header-actions .language-switch");
if(languageSwitch&&headerActions&&mobile){
  bindResponsiveLanguageSwitch({switcher:languageSwitch,headerActions,mobileNav:mobile,windowRef:window});
}
const languageObserver=new MutationObserver(records=>{if(records.some(record=>record.addedNodes.length))translateDocument()});
languageObserver.observe(document.body,{childList:true,subtree:true});

// Layout editor: movable modules with two-step protection for Menu and Settings.
const movable=()=>$$("[data-veyrost-layout-item]");
function registerMovable(){
  movable().forEach((el,index)=>{
    if(!el.dataset.layoutId)el.dataset.layoutId=el.id||"item-"+index;
    el.dataset.veyrostLayoutItem="true";
    el.style.willChange="transform";
  });
}
function restorePositions(){
  registerMovable();
  let positions;
  try{positions=readLayout(window.localStorage)}catch(_){positions=Object.create(null)}
  movable().forEach(el=>{
    // The primary Menu control belongs to the header and must never inherit
    // a stale user-saved drag offset from an earlier layout-edit session.
    if(el===menu){
      el.style.translate="0px 0px";
      return;
    }
    const {x,y}=getLayoutOffset(positions,el.dataset.layoutId);
    el.style.translate=x+"px "+y+"px";
  });
  // Persist the restored home position so the d