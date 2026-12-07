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
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&languageMenu?.hidden!==false&&mobile?.classList.contains("open")){event.preventDefault();closeMobileMenu({restoreFocus:true});}});
document.addEventListener("click",event=>{
  if(!mobile?.classList.contains("open"))return;
  if(event.target?.closest?.("#mobile-nav,#menu-toggle"))return;
  closeMobileMenu();
});
// Complete site localization: translate every rendered text node, not only navigation labels.
import { dictionaries } from "./veyrost-i18n.js?v=20261205-public1";
import { readLayout, getLayoutOffset, saveLayout } from "./layout-storage.mjs";
import { applyMotionPreference } from "./motion-preferences.mjs?v=20261202-mobilefix1";
import { createRepairMission, repairDelay, clampPoint, verifyRestoredMenu } from "./repair-mission.mjs?v=1";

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
      const labelKeys={home:"Overview",projects:"Projects",studio:"Workspace",company:"Company",research:"Research",contact:"Contact",orders:"Orders",auraOff:"AURA OFF",auraOn:"AURA ON",move:"MOVE ITEMS"};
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
  const serviceGuide = document.querySelector("[data-service-guide]");
  if (serviceGuide) serviceGuide.href = {en:"services.html", ru:"services-ru.html", tj:"services-tg.html"}[language];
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
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&languageMenu?.hidden===false){event.preventDefault();closeLanguageMenu();languageTrigger?.focus();}});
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
  // Arbitrary pixel offsets are unsafe across viewport and content changes.
  // Keep the published layout in normal document flow outside the editor.
  if(document.documentElement.classList.contains("veyrost-layout-editing"))return;
  movable().forEach(el=>{el.style.translate="0px 0px"});
  try{saveLayout(window.localStorage,movable())}catch(_){}
}
function savePositions({notify=true}={}){
  let saved=false;
  try{saved=saveLayout(window.localStorage,movable())}catch(_){}
  if(notify)toast(saved?"Preference saved on this device.":"Preference changed for this session; browser storage is unavailable.");
  return saved;
}
let editMode=false,drag=null;
const editButton=$("#layout-toggle");
const physicalBodies=new Map();
let physicsWorld=null,physicsFrame=0;
function clearButtonPhysics(){
  if(physicsFrame)cancelAnimationFrame(physicsFrame);
  physicsFrame=0;
  physicalBodies.forEach((body,el)=>{el.style.scale="";el.style.transformOrigin="";el.style.clipPath="";el.style.translate="";});
  physicalBodies.clear();physicsWorld=null;
}
function renderButtonPhysics(){
  if(!editMode||!physicsWorld)return;
  physicsWorld.step(1/60);
  for(const [el,body] of physicalBodies){
    const origin=body.__origin,base=body.__base;
    el.style.translate=(base.x+body.x-origin.x)+"px "+(base.y+body.y-origin.y)+"px";
    const d=body.deformation||{top:0,right:0,bottom:0,left:0},at=body.deformationAt||{top:.5,right:.5,bottom:.5,left:.5};
    const depth=(side,factor=1)=>Math.max(0,Math.min(12,(d[side]||0)*100*factor));
    const pct=v=>v.toFixed(2)+"%";
    const t=(at.top||.5)*100,rr=(at.right||.5)*100,b=(at.bottom||.5)*100,l=(at.left||.5)*100;
    const td=depth("top"),rd=depth("right"),bd=depth("bottom"),ld=depth("left");
    const points=[
      [0,0],[t-18,td*.35],[t,td],[t+18,td*.35],[100,0],
      [100,rr-18],[100-rd,rr],[100,rr+18],
      [100,100],[b+18,100-bd*.35],[b,100-bd],[b-18,100-bd*.35],[0,100],
      [ld*.35,l+18],[ld,l],[ld*.35,l-18]
    ];
    const poly=points.map(([x,y])=>pct(Math.max(0,Math.min(100,x)))+" "+pct(Math.max(0,Math.min(100,y))));    el.style.clipPath="polygon("+poly.join(",")+")";
  }
  physicsFrame=requestAnimationFrame(renderButtonPhysics);
}
function initButtonPhysics(){
  clearButtonPhysics();
  if(!window.VEYROST_MATTER?.MatterWorld)return;
  const pageWidth=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth,window.innerWidth);
  const pageHeight=Math.max(document.documentElement.scrollHeight,document.body.scrollHeight,window.innerHeight);
  physicsWorld=new window.VEYROST_MATTER.MatterWorld(pageWidth,pageHeight,{gravity:0,positionCorrection:.9});
  const catalogs=movable().filter(el=>!el.matches("#layout-toggle,#aura-toggle,#menu-toggle,.menu-repair-button,[disabled]"));
  catalogs.forEach((el,index)=>{
    const rect=el.getBoundingClientRect(),base=offset(el);
    const area=rect.width*rect.height;
    const mass=Math.max(.8,Math.min(4,area/18000));
    const docX=rect.left+window.scrollX,docY=rect.top+window.scrollY;
    const body=physicsWorld.add({id:el.id||el.dataset.layoutId||("catalog-body-"+index),x:docX,y:docY,width:rect.width,height:rect.height,mass,elasticity:.08,friction:.62,maxCompression:.08,material:"soft-rubber"});
    body.__origin={x:docX,y:docY};body.__base=base;
    physicalBodies.set(el,body);el.style.transformOrigin="center";
  });
  physicsFrame=requestAnimationFrame(renderButtonPhysics);
}
const editHint=$("#edit-hint");
const cursor=$("#aura-pointer");

const twoStepArmed=new WeakSet();
const menuRepairNotice=document.createElement("aside");
menuRepairNotice.id="menu-repair-notice";
menuRepairNotice.className="menu-repair-notice";
menuRepairNotice.hidden=true;
menuRepairNotice.setAttribute("role","alert");
menuRepairNotice.setAttribute("aria-live","assertive");
const menuRepairText=document.createElement("span");
menuRepairText.className="menu-repair-message";
const menuRepairButton=document.createElement("button");
menuRepairButton.type="button";
menuRepairButton.className="menu-repair-button";
menuRepairNotice.append(menuRepairText,menuRepairButton);
document.body.append(menuRepairNotice);
let detachedMenuState=false;
function menuIsDetached(){return Boolean(menu&&detachedMenuState);}
let detachedMenuWires=null;
let menuHomePosition=null;
function captureMenuHomePosition(){
  if(!menu)return;
  const rect=menu.getBoundingClientRect();
  menuHomePosition={left:rect.left+window.scrollX,top:rect.top+window.scrollY,width:rect.width,height:rect.height};
}
function syncDetachedMenuWires(detached){
  if(!menu)return;
  if(!detached){
    detachedMenuWires?.remove();detachedMenuWires=null;return;
  }
  // Keep the severed cable at the button's authored home position, never derive it
  // from the detached button's current position or its transform.
  if(!menuHomePosition)return;
  const x=menuHomePosition.left-window.scrollX;
  const y=menuHomePosition.top-window.scrollY;
  if(!detachedMenuWires){
    detachedMenuWires=document.createElement("div");
    detachedMenuWires.className="veyrost-detached-wires";
    detachedMenuWires.setAttribute("aria-hidden","true");
    detachedMenuWires.innerHTML='<svg viewBox="0 0 176 112" focusable="false" role="presentation"><defs><radialGradient id="wall-break-depth" cx="45%" cy="42%" r="65%"><stop stop-color="#020408"/><stop offset=".72" stop-color="#070b11"/><stop offset="1" stop-color="#121a24"/></radialGradient><linearGradient id="wall-break-edge" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#aab0b8" stop-opacity=".72"/><stop offset=".48" stop-color="#525d68" stop-opacity=".8"/><stop offset="1" stop-color="#202a35" stop-opacity=".95"/></linearGradient><linearGradient id="cable-jacket" x1="0" y1="0" x2="1" y2=".18"><stop offset="0" stop-color="#030609"/><stop offset=".38" stop-color="#151e27"/><stop offset=".72" stop-color="#394650"/><stop offset="1" stop-color="#82909a"/></linearGradient><linearGradient id="wire-gold" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#24190e"/><stop offset=".55" stop-color="#916a37"/><stop offset="1" stop-color="#e2b875"/></linearGradient><linearGradient id="wire-teal" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#0c1a1b"/><stop offset=".55" stop-color="#287b78"/><stop offset="1" stop-color="#8bd8ca"/></linearGradient><linearGradient id="wire-red" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#211311"/><stop offset=".55" stop-color="#895044"/><stop offset="1" stop-color="#e0a08a"/></linearGradient><linearGradient id="wire-blue" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#101924"/><stop offset=".55" stop-color="#456b91"/><stop offset="1" stop-color="#9bb9d4"/></linearGradient><linearGradient id="wire-ivory" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#211d17"/><stop offset=".55" stop-color="#9a8a69"/><stop offset="1" stop-color="#e3d0a6"/></linearGradient><linearGradient id="wire-violet" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#1a1423"/><stop offset=".55" stop-color="#68518c"/><stop offset="1" stop-color="#b6a2df"/></linearGradient><linearGradient id="wire-copper" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#28160e"/><stop offset=".55" stop-color="#9d5e35"/><stop offset="1" stop-color="#e3a16b"/></linearGradient><filter id="wall-break-shadow" x="-35%" y="-40%" width="180%" height="190%"><feGaussianBlur stdDeviation="2.6"/></filter></defs><path d="M18 20l11-8 14 4 9-7 14 5 10-6 13 9 11-2 8 10-5 12 7 10-9 9-13 1-8 10-14-4-10 7-13-7-12 3-7-10-12-4 5-12-7-10z" fill="#000" opacity=".72" filter="url(#wall-break-shadow)"/><path d="M20 20l10-7 13 4 10-7 13 5 10-6 12 8 11-2 8 10-5 11 7 10-9 9-12 1-8 9-13-4-10 7-12-7-12 3-7-10-11-4 4-12-7-9z" fill="url(#wall-break-depth)" stroke="url(#wall-break-edge)" stroke-width="2.2" stroke-linejoin="bevel"/><path d="M28 20l9-3 7 4 10-5 9 5 9-4 11 7 9-1 5 8-4 8 5 8-9 5-9-2-8 7-10-4-8 5-9-6-10 2-4-8-8-3 4-9-5-7z" fill="#020509" opacity=".99"/><path d="M22 19l-9-7m16 2l-3-9m36 8l5-9m30 20l10-5m-8 34l11 7m-36 8l-3 10m-32-9l-9 8m-7-34l-10 2" fill="none" stroke="#87919b" stroke-opacity=".62" stroke-width="1.4" stroke-linecap="round"/><g class="wire wire-a"><path d="M52 43C43 37 35 29 22 20" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M52 43C43 37 35 29 22 20" fill="none" stroke="url(#cable-jacket)" stroke-width="5.2" stroke-linecap="round"/><path d="M52 43C43 37 35 29 22 20" fill="none" stroke="url(#wire-gold)" stroke-width="1.35" stroke-linecap="round"/><path d="M22 20l-5-1m5 1l-2-5" stroke="#d8a46b" stroke-width="1" fill="none" stroke-linecap="round"/></g><g class="wire wire-b"><path d="M55 42C53 31 57 20 56 7" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M55 42C53 31 57 20 56 7" fill="none" stroke="url(#cable-jacket)" stroke-width="5.2" stroke-linecap="round"/><path d="M55 42C53 31 57 20 56 7" fill="none" stroke="url(#wire-ivory)" stroke-width="1.35" stroke-linecap="round"/><path d="M56 7l-3-4m3 4l3-4" stroke="#d9b17b" stroke-width="1" fill="none" stroke-linecap="round"/></g><g class="wire wire-c"><path d="M59 42C69 33 81 25 96 17" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M59 42C69 33 81 25 96 17" fill="none" stroke="url(#cable-jacket)" stroke-width="5.2" stroke-linecap="round"/><path d="M59 42C69 33 81 25 96 17" fill="none" stroke="url(#wire-violet)" stroke-width="1.35" stroke-linecap="round"/><path d="M96 17l5-1m-5 1l2-5" stroke="#c0a8dc" stroke-width="1" fill="none" stroke-linecap="round"/></g><g class="wire wire-d"><path d="M61 46C82 44 107 48 139 44" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M61 46C82 44 107 48 139 44" fill="none" stroke="url(#cable-jacket)" stroke-width="5.4" stroke-linecap="round"/><path d="M61 46C82 44 107 48 139 44" fill="none" stroke="url(#wire-red)" stroke-width="1.45" stroke-linecap="round"/><path d="M139 44l5-3m-5 3l5 3" stroke="#e1a07e" stroke-width="1.05" fill="none" stroke-linecap="round"/></g><g class="wire wire-e"><path d="M59 50C72 61 85 72 99 84" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M59 50C72 61 85 72 99 84" fill="none" stroke="url(#cable-jacket)" stroke-width="5.2" stroke-linecap="round"/><path d="M59 50C72 61 85 72 99 84" fill="none" stroke="url(#wire-blue)" stroke-width="1.35" stroke-linecap="round"/><path d="M99 84l5 1m-5-1l2 5" stroke="#9dbbd4" stroke-width="1" fill="none" stroke-linecap="round"/></g><g class="wire wire-f"><path d="M55 51C53 65 57 81 57 99" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M55 51C53 65 57 81 57 99" fill="none" stroke="url(#cable-jacket)" stroke-width="5.2" stroke-linecap="round"/><path d="M55 51C53 65 57 81 57 99" fill="none" stroke="url(#wire-teal)" stroke-width="1.4" stroke-linecap="round"/><path d="M57 99l-3 4m3-4l3 4" stroke="#8bd8ca" stroke-width="1" fill="none" stroke-linecap="round"/></g><g class="wire wire-g"><path d="M51 49C40 60 29 72 17 85" fill="none" stroke="#000" stroke-width="8" opacity=".8" filter="url(#wall-break-shadow)"/><path d="M51 49C40 60 29 72 17 85" fill="none" stroke="url(#cable-jacket)" stroke-width="5.2" stroke-linecap="round"/><path d="M51 49C40 60 29 72 17 85" fill="none" stroke="url(#wire-copper)" stroke-width="1.35" stroke-linecap="round"/><path d="M17 85l-5 1m5-1l-2 5" stroke="#d99a67" stroke-width="1" fill="none" stroke-linecap="round"/></g></svg>';
    (menu.closest(".site-header")||document.body).append(detachedMenuWires);
  }
  // Size the break to the real MENU footprint; keep the aperture centered on its home position.
  // The aperture spans roughly x=20..110 and y=7..76 in the 176x112 SVG viewBox.
  const holeScale=0.90;
  const wireWidth=menuHomePosition.width*(176/90)*holeScale;
  const wireHeight=menuHomePosition.height*(112/69)*holeScale;
  const apertureCenterX=65/176*wireWidth;
  const apertureCenterY=42/112*wireHeight;
  detachedMenuWires.style.width=wireWidth+"px";
  detachedMenuWires.style.height=wireHeight+"px";
  detachedMenuWires.style.left=(x+menuHomePosition.width/2-apertureCenterX)+"px";
  detachedMenuWires.style.top=(y+menuHomePosition.height/2-apertureCenterY)+"px";
}
function updateMenuRepairNotice(){
  if(!menu)return;
  const detached=menuIsDetached();
  syncDetachedMenuWires(detached);
  menu.dataset.detached=String(detached);
  menuRepairNotice.hidden=!detached;
  menu.setAttribute("aria-disabled",String(detached));
  menu.setAttribute("tabindex",detached?"-1":"0");
  menu.setAttribute("aria-expanded","false");
  if(detached)mobile?.classList.remove("open");
  const t=translations[language]||translations.en;
  menuRepairText.textContent=t.menuRisk;
  menuRepairButton.textContent=t.repairMenu;
  document.documentElement.classList.toggle("veyrost-menu-detached",detached);
}
let menuRepairing=false,activeRepair=null;
function restoreMenuControl(){
  // Clear the detached state before leaving the editor, so the normal layout
  // and event handlers are restored together even if the visual mission fails.
  drag=null;detachedMenuState=false;twoStepArmed.delete(menu);
  menu.style.translate="0px 0px";menu.style.visibility="";menu.style.transition="";
  setEditMode(false);updateMenuRepairNotice();closeMobileMenu();captureMenuHomePosition();
  savePositions({notify:false});
  return verifyRestoredMenu(menu,mobile,window.innerWidth);
}
function reduceRepairMotion(){
  return document.documentElement.classList.contains("reduced-motion")||window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}
const moveTo = (el,x,y,walking=false) => {
  el.classList.toggle("is-walking",walking);
  el.style.left=x+"px"; el.style.top=y+"px";
};
menuRepairButton.addEventListener("click",async()=>{
  if(!menu||menuRepairing||!menuIsDetached())return;
  menuRepairing=true;menuRepairButton.disabled=true;menuRepairNotice.classList.add("is-repairing");
  const aborter=new AbortController();activeRepair=aborter;
  const stop=()=>aborter.abort(),wait=ms=>repairDelay(ms,aborter.signal,window);
  const onKey=event=>{if(event.key==="Escape"){event.preventDefault();stop();}};
  const onMotion=()=>{/* The explicit repair request remains active. */};
  let overlay=null,mission=null,restored=false;
  try{
  // Repair is explicitly requested by the user. Always show the mission; the skip control provides instant recovery.
  // Finish any active drag before taking the geometry snapshot.
  finishDrag();
  const rect=menu.getBoundingClientRect();
  const translateParts=(menu.style.translate||"0px 0px").trim().split(/\s+/);
  const deltaX=Number.parseFloat(translateParts[0])||0;
  const deltaY=Number.parseFloat(translateParts[1])||0;
  const targetX=rect.left-deltaX,targetY=rect.top-deltaY;
  overlay=document.createElement("div");overlay.className="veyrost-repair-layer";overlay.setAttribute("aria-hidden","true");
  const vehicle=document.createElement("div");vehicle.className="veyrost-tech-vehicle";
  vehicle.innerHTML='<svg viewBox="0 0 220 100" aria-hidden="true"><path d="M16 58h126l24-29h26l15 29h7v20H16z" fill="#17263a" stroke="#7de6ed" stroke-width="2"/><path d="M145 57l22-24h22l12 24z" fill="#233d54" stroke="#9defff" stroke-width="2"/><path d="M20 64h186" stroke="#a9b8d2" stroke-width="3"/><rect x="28" y="38" width="76" height="22" rx="5" fill="#26354c" stroke="#9b91ff" stroke-width="2"/><path d="M39 49h53M39 55h33" stroke="#8de8ed" stroke-width="2"/><circle cx="52" cy="80" r="13" fill="#080d17" stroke="#9da9c1" stroke-width="4"/><circle cx="52" cy="80" r="4" fill="#70e7df"/><circle cx="176" cy="80" r="13" fill="#080d17" stroke="#9da9c1" stroke-width="4"/><circle cx="176" cy="80" r="4" fill="#70e7df"/><path d="M4 65h12M207 65h10" stroke="#6fe6d0" stroke-width="4" stroke-linecap="round"/><g class="vehicle-door vehicle-door-a"><path d="M42 39h39l-2 35H42z" fill="#21384a" stroke="#8de8ed" stroke-width="1.5"/><path d="M46 43h30v12H46z" fill="#102333" stroke="#6faec2" stroke-width="1"/><path d="M76 59v11" stroke="#a9fff1" stroke-width="1.8" stroke-linecap="round"/><circle cx="76" cy="59" r="1.7" fill="#a9fff1"/></g><g class="vehicle-door vehicle-door-b"><path d="M122 39h39v35h-37z" fill="#21384a" stroke="#8de8ed" stroke-width="1.5"/><path d="M127 43h29v12h-29z" fill="#102333" stroke="#6faec2" stroke-width="1"/><path d="M127 59v11" stroke="#a9fff1" stroke-width="1.8" stroke-linecap="round"/><circle cx="127" cy="59" r="1.7" fill="#a9fff1"/></g></svg><span>VEYROST SERVICE UNIT</span>';
  const makeTechnician=(number,accent)=>{
    const el=document.createElement("div");el.className="veyrost-tech-person";
    el.innerHTML=`<svg viewBox="0 0 100 116" aria-hidden="true">
<defs>
<linearGradient id="robot-metal-${number}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#edf4f8"/><stop offset=".38" stop-color="#91a1af"/><stop offset=".72" stop-color="#536473"/><stop offset="1" stop-color="#263441"/></linearGradient>
<linearGradient id="robot-dark-${number}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#263947"/><stop offset="1" stop-color="#0a121a"/></linearGradient>
<linearGradient id="robot-glass-${number}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#18384a"/><stop offset="1" stop-color="#07131e"/></linearGradient>
</defs>
<path d="M50 2v9m-7-6 7 5 7-5" fill="none" stroke="${accent}" stroke-width="2.4" stroke-linecap="round"/><circle cx="50" cy="3" r="2.5" fill="${accent}"/>
<path d="M32 24l4-10 8-4h12l8 4 4 10-5 9H37z" fill="url(#robot-metal-${number})" stroke="#e3edf4" stroke-width="1.8"/>
<path d="M35 23l6-5h18l6 5-3 7H38z" fill="url(#robot-glass-${number})" stroke="${accent}" stroke-width="1.7"/>
<rect x="41" y="22" width="7" height="4" rx="1.5" fill="${accent}"/><rect x="52" y="22" width="7" height="4" rx="1.5" fill="${accent}"/>
<path d="M50 31v5m-4-1h8" stroke="#dce7ef" stroke-width="2" stroke-linecap="round"/>
<path d="M38 37l-7 5 2 21 8 7h18l8-7 2-21-7-5z" fill="url(#robot-dark-${number})" stroke="#aebdca" stroke-width="1.8"/>
<path d="M39 40l11-4 11 4-2 9H41z" fill="url(#robot-metal-${number})" stroke="${accent}" stroke-width="1.7"/>
<path d="M42 52h16l3 10-11 6-11-6z" fill="#101b25" stroke="${accent}" stroke-width="1.5"/>
<path d="M46 53v8m8-8v8m-4-20v7" stroke="${accent}" stroke-width="2" stroke-linecap="round"/><circle cx="50" cy="58" r="2.5" fill="${accent}"/>
<path d="M38 73l-4 8 5 5 11-7 11 7 5-5-4-8" fill="none" stroke="url(#robot-metal-${number})" stroke-width="5" stroke-linejoin="round"/><path d="M40 78h20" stroke="${accent}" stroke-width="1.4"/>
<g class="robot-arm robot-arm-left"><path d="M33 44L23 53" stroke="url(#robot-metal-${number})" stroke-width="7" stroke-linecap="round"/><circle cx="23" cy="53" r="4.2" fill="#263746" stroke="${accent}" stroke-width="1.6"/><path d="M23 53L19 67" stroke="url(#robot-metal-${number})" stroke-width="6" stroke-linecap="round"/><circle cx="19" cy="67" r="3.2" fill="#172532" stroke="#dce7ef" stroke-width="1.2"/><g class="robot-hand robot-hand-left"><path d="M19 67l-2 8-5 3m7-3 3 5m-8-2 5 1" fill="none" stroke="#e0e9ef" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19" cy="67" r="2.2" fill="${accent}"/></g></g>
<g class="robot-arm robot-arm-right"><path d="M67 44L77 53" stroke="url(#robot-metal-${number})" stroke-width="7" stroke-linecap="round"/><circle cx="77" cy="53" r="4.2" fill="#263746" stroke="${accent}" stroke-width="1.6"/><path d="M77 53L81 67" stroke="url(#robot-metal-${number})" stroke-width="6" stroke-linecap="round"/><circle cx="81" cy="67" r="3.2" fill="#172532" stroke="#dce7ef" stroke-width="1.2"/><g class="robot-hand robot-hand-right"><path d="M81 67l2 8 5 3m-7-3-3 5m8-2-5 1" fill="none" stroke="#e0e9ef" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="81" cy="67" r="2.2" fill="${accent}"/></g><g class="robot-welder"><path d="M82 76l4 5-2 7" fill="none" stroke="#dce7ef" stroke-width="2.2" stroke-linecap="round"/><path d="M82 86l5 2-2 4-5-2z" fill="#263746" stroke="${accent}" stroke-width="1.2"/><path class="welder-beam" d="M85 92l4 5m-4-3 6 1m-6 1 1 6" stroke="${accent}" stroke-width="1.5" stroke-linecap="round"/></g></g>
<g class="robot-leg robot-leg-left"><path d="M42 88l-4 13 5 4 7-13" fill="none" stroke="url(#robot-metal-${number})" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="99" r="2.3" fill="#263746" stroke="${accent}" stroke-width="1"/><path d="M37 105h10" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/></g><g class="robot-leg robot-leg-right"><path d="M57 88l5 13-5 4-7-13" fill="none" stroke="url(#robot-metal-${number})" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="60" cy="99" r="2.3" fill="#263746" stroke="${accent}" stroke-width="1"/><path d="M53 105h10" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/></g><circle cx="50" cy="75" r="2" fill="${accent}"/>
</svg><span>UNIT ${number}</span>`;
    el.insertAdjacentHTML("afterbegin", '<i class="robot-ground-shadow" aria-hidden="true"></i>');
    return el;
  };
  const techA=makeTechnician("01","#6FE6D0"),techB=makeTechnician("02","#A98CFF");
  const carried=menu.cloneNode(true);carried.removeAttribute("id");carried.classList.add("veyrost-carried-menu");
  carried.setAttribute("aria-hidden","true");carried.tabIndex=-1;
  Object.assign(carried.style,{position:"fixed",left:rect.left+"px",top:rect.top+"px",width:rect.width+"px",height:rect.height+"px",margin:"0",zIndex:"2147483647",pointerEvents:"none",translate:"none",transform:"none",transition:"left 1450ms cubic-bezier(.2,.75,.2,1),top 1450ms cubic-bezier(.2,.75,.2,1),opacity 250ms ease"});
  overlay.append(vehicle,techA,techB,carried);document.documentElement.append(overlay);
  mission=createRepairMission(document,language,stop);document.documentElement.append(mission.panel);
  mission.stage("diagnose");mission.skip.focus({preventScroll:true});
  document.addEventListener("keydown",onKey);
  const initialWidth=window.innerWidth;const onResize=()=>{if(Math.abs(window.innerWidth-initialWidth)>32)stop();};
  window.addEventListener("resize",onResize,{passive:true});aborter.signal.addEventListener("abort",()=>window.removeEventListener("resize",onResize),{once:true});
  window.addEventListener("pagehide",stop,{once:true});window.addEventListener("veyrost:motionpreferencechange",onMotion);
  const vw=window.innerWidth,vh=window.innerHeight,clamp=clampPoint;
  const targetLeft=clamp(rect.left,4,vw-rect.width-4),targetTop=clamp(rect.top,4,vh-rect.height-4);
  carried.style.left=targetLeft+"px";carried.style.top=targetTop+"px";
  menu.style.visibility="hidden";
  const robotSize=vw<=760?58:82;
  const robotWidth=robotSize,robotHeight=Math.round(robotSize*1.16);
  const vehicleWidth=Math.min(220,vw-16),vehicleHeight=100;
  const lineY=clamp(targetTop+rect.height/2-vehicleHeight/2,12,Math.max(12,vh-vehicleHeight-12));
  // The service vehicle enters from the right on the same horizontal level as the detached MENU.
  const vehicleX=clamp(targetLeft+rect.width+14,8,Math.max(8,vw-vehicleWidth-8));
  const startVehicleX=vw+vehicleWidth+24;
  // Door anchors are measured from the parked vehicle's cabin, not the viewport edges.
  const doorAX=vehicleX+38,doorBX=vehicleX+124;
  const cabinY=lineY+7;
  const robotStartY=cabinY;
  const robotExitY=lineY+vehicleHeight-robotSize+8;
  const robotAX=clamp(targetLeft-robotWidth-8,4,Math.max(4,vw-robotWidth-4));
  const robotBX=clamp(targetLeft+rect.width+8,4,Math.max(4,vw-robotWidth-4));
  const robotAY=clamp(targetTop+rect.height/2-robotHeight/2,4,Math.max(4,vh-robotHeight-4));
  const robotBY=robotAY;
  vehicle.style.left=startVehicleX+"px";vehicle.style.top=lineY+"px";
  for(const [el,x] of [[techA,doorAX],[techB,doorBX]]){
    Object.assign(el.style,{position:"fixed",left:x+"px",top:robotStartY+"px",right:"auto",bottom:"auto",width:robotSize+"px",height:"auto",margin:"0",transform:"none",translate:"none",opacity:"0",zIndex:"2147483647",pointerEvents:"none"});
  }
  const move=(el,x,y)=>{el.style.left=x+"px";el.style.top=y+"px";};
  await wait(500);
    mission.stage("dispatch");
    await wait(80);
    vehicle.style.left=vehicleX+"px";
    await wait(1580);
    vehicle.classList.add("is-parked");
    mission.stage("approach");
    // Open both side doors before the robots step down from the cabin.
    await wait(180);
    vehicle.classList.add("is-door-open");
    await wait(440);
    techA.style.opacity="1";techB.style.opacity="1";
    await wait(160);
    // Step out from the vehicle's near-side door before walking to the detached control.
    techA.classList.add("is-walking");techB.classList.add("is-walking");
    move(techA,doorAX-8,robotExitY);
    move(techB,doorBX-8,robotExitY);
    await wait(620);
    vehicle.classList.remove("is-door-open");
    await wait(180);
    move(techA,robotAX,robotAY);move(techB,robotBX,robotBY);
    await wait(780);
    techA.classList.remove("is-walking");techB.classList.remove("is-walking");
    mission.stage("repair");
    // Robot B starts the individual seven-cable reconnection while Robot A grips and transports MENU.
    menu.style.visibility="hidden";
    const homeX=clamp(targetX,0,vw-rect.width);
    const homeY=clamp(targetY,0,vh-rect.height);
    techB.classList.add("is-wiring");
    // Place the cable technician immediately beside the opening, on its left.
    // Its right-hand tool then reaches toward the exposed cable roots instead of working in empty space.
    const wireRobotX=clamp(homeX-robotWidth+18,4,vw-robotWidth-4);
    const wireRobotY=clamp(homeY+rect.height/2-robotHeight/2,4,vh-robotHeight-4);
    move(techB,wireRobotX,wireRobotY);

    // Bring the carrier directly behind MENU. Both articulated grippers reach around its edges.
    const carryX=clamp(targetLeft+rect.width/2-robotWidth/2,4,vw-robotWidth-4);
    const carryY=clamp(targetTop-robotHeight+35,4,vh-robotHeight-4);
    move(techA,carryX,carryY);
    await wait(720);
    techA.classList.add("is-grabbing");
    await wait(260);
    carried.style.transition="left 260ms ease,top 260ms cubic-bezier(.2,.8,.2,1),transform 260ms ease";
    carried.classList.add("is-lifting");
    carried.style.top=clamp(targetTop-12,0,vh-rect.height)+"px";
    await wait(320);
    techA.classList.remove("is-grabbing");
    techA.classList.add("is-carrying");
    carried.style.transition="left 1850ms cubic-bezier(.22,.72,.25,1),top 1850ms cubic-bezier(.22,.72,.25,1),transform 260ms ease";
    const destinationX=homeX;
    const destinationY=homeY;
    carried.style.left=destinationX+"px";
    carried.style.top=destinationY+"px";
    move(techA,clamp(destinationX+rect.width/2-robotWidth/2,4,vw-robotWidth-4),clamp(destinationY-robotHeight+35,4,vh-robotHeight-4));

    const wireSequence=(async()=>{
      const letters=["a","b","c","d","e","f","g"];
      for(let i=0;i<letters.length;i++){
        const lead=detachedMenuWires?.querySelector(".wire-"+letters[i]);
        techB.classList.remove("wire-reach-0","wire-reach-1","wire-reach-2","wire-reach-3","wire-reach-4","wire-reach-5","wire-reach-6");
        techB.classList.add("is-wire-reach","wire-reach-"+i);
        lead?.classList.add("is-connecting");
        await wait(420);
        lead?.classList.remove("is-connecting");
        if(!lead)throw new Error("Missing simulated cable "+letters[i]);
        lead.classList.add("is-connected");mission.connect(i+1);
        techB.classList.remove("is-wire-reach");
        await wait(140);
      }
      techB.classList.remove("is-wire-reach");
      techB.classList.add("is-working");
      detachedMenuWires?.classList.add("is-reconnecting");
    })();

    await Promise.all([wait(1900),wireSequence]);
    techA.classList.remove("is-carrying");
    techA.classList.add("is-setting-down");
    carried.classList.remove("is-lifting");
    carried.style.transition="top 360ms cubic-bezier(.2,.8,.2,1),transform 360ms ease";
    carried.style.top=destinationY+"px";
    await wait(400);
    techA.classList.remove("is-setting-down");
    techA.classList.add("is-working");
    mission.stage("verify");
    const repairFx=document.createElement("div");repairFx.className="veyrost-menu-repair-fx";
    repairFx.innerHTML='<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M19 22l10 10-8 8-10-10a14 14 0 0018 18l28 28 9-9-28-28a14 14 0 00-19-17zM91 8l-8 8 7 7-18 18 7 7 18-18 7 7 8-8-21-21z" fill="none" stroke="#8ff4e4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 4v12M44 11l7 8M76 11l-7 8M60 66v15M47 70l-7 8M73 70l7 8" stroke="#d7fbff" stroke-width="3" stroke-linecap="round"/></svg><span>7 CABLES • RECONNECTED</span>';
    Object.assign(repairFx.style,{position:"fixed",left:(homeX+rect.width/2-60)+"px",top:(homeY+rect.height/2-45)+"px",width:"120px",height:"90px",zIndex:"2147483647",pointerEvents:"none"});
    overlay.append(repairFx);
    await wait(900);
    repairFx.classList.add("is-complete");
    await wait(500);
    // Reveal the real MENU only after the repair sequence is complete.
    restored=restoreMenuControl();
    if(!restored)throw new Error("Menu position or navigation verification failed");
    mission.stage("depart");
    carried.style.opacity="0";
    await wait(260);
    techA.classList.remove("is-working");techB.classList.remove("is-working");
    techA.classList.add("is-walking");techB.classList.add("is-walking");
    // Return to the exact cabin anchors. The robots move fully inside the vehicle body.
    move(techA,doorAX,robotStartY);move(techB,doorBX,robotStartY);
    await wait(720);
    // Reopen both doors, fold the robots into the cabin, then close and depart.
    vehicle.classList.add("is-door-open");
    await wait(380);
    techA.classList.add("is-boarding");techB.classList.add("is-boarding");
    await wait(460);
    techA.style.opacity="0";techB.style.opacity="0";
    vehicle.classList.remove("is-door-open");
    await wait(480);
    vehicle.classList.add("is-driving-away");vehicle.style.left=startVehicleX+"px";
    await wait(1250);
    mission.stage("complete");
    await wait(650);
  }catch(error){
    if(!aborter.signal.aborted)console.error("VEYROST repair animation:",error);
  }finally{
    aborter.abort();
    document.removeEventListener("keydown",onKey);
    window.removeEventListener("pagehide",stop);window.removeEventListener("veyrost:motionpreferencechange",onMotion);
    overlay?.remove();mission?.close();
    try{if(!restored)restored=restoreMenuControl();}finally{
      menu.style.visibility="";menu.style.transition="";menuRepairing=false;activeRepair=null;menuRepairButton.disabled=false;menuRepairNotice.classList.remove("is-repairing");
      updateMenuRepairNotice();
    }
    if(restored){menu.focus({preventScroll:true});toast((translations[language]||translations.en).menuRestored);}
    else toast(({en:"Menu reset. Reload the page if navigation remains unavailable.",ru:"Меню сброшено. Обновите страницу, если навигация недоступна.",tj:"Меню барқарор карда шуд. Агар навигатсия дастнорас бошад, саҳифаро нав кунед."})[language]||"Menu reset. Reload if needed.");
  }
});

function offset(el){
  const a=(el.style.translate||"0px 0px").split(/\s+/);
  return {x:Number.parseFloat(a[0])||0,y:Number.parseFloat(a[1])||0};
}
function startDrag(x,y,source){
  if(!editMode||drag||menuRepairing)return false;
  const hit=document.elementFromPoint(x,y),button=hit?.closest?.("button");
  const el=button&&physicalBodies.has(button)?button:hit?.closest?.("[data-veyrost-layout-item]");
  if(!el)return false;
  const p=offset(el),body=physicalBodies.get(el);
  const worldX=x+window.scrollX,worldY=y+window.scrollY;
  if(body&&!physicsWorld.beginDrag(body.id,worldX,worldY))return false;
  drag={el,body,source,startX:x,startY:y,baseX:p.x,baseY:p.y,moved:false,lastX:x,lastY:y,lastTime:performance.now(),vx:0,vy:0};
  return true;
}
function moveDrag(x,y,source){
  if(!drag||drag.source!==source)return;
  const dx=x-drag.startX,dy=y-drag.startY;
  if(Math.hypot(dx,dy)>3)drag.moved=true;
  if(drag.body&&physicsWorld){
    const now=performance.now(),dt=Math.max(.008,(now-drag.lastTime)/1000);
    drag.vx=(x-drag.lastX)/dt;drag.vy=(y-drag.lastY)/dt;
    drag.lastX=x;drag.lastY=y;drag.lastTime=now;physicsWorld.dragTo(x+window.scrollX,y+window.scrollY);
  }else drag.el.style.translate=(drag.baseX+dx)+"px "+(drag.baseY+dy)+"px";
  // Reveal the wall opening on the very first movement that detaches MENU,
  // instead of waiting for pointerup after the drag ends.
  if(drag.el===menu&&drag.moved){detachedMenuState=true;updateMenuRepairNotice();}
}
function finishDrag(){
  if(!drag)return;
  const moved=drag.moved,movedElement=drag.el;
  if(drag.body&&physicsWorld)physicsWorld.endDrag(drag.vx,drag.vy);
  drag=null;
  if(moved)savePositions();
  if(movedElement===menu&&moved){
    // Once detached, MENU remains physically disconnected regardless of where it is released.
    // Only the technician repair sequence or a full page reload may restore it.
    detachedMenuState=true;
    menu.setAttribute("aria-expanded","false");mobile?.classList.remove("open");
  }
  updateMenuRepairNotice();
}
function setEditMode(value){
  editMode=Boolean(value);
  document.documentElement.classList.toggle("veyrost-layout-editing",editMode);
  editButton?.classList.add("visible");
  if(editButton){
    editButton.hidden=false;
    editButton.textContent=editMode?(translations[language]||translations.en).done:(translations[language]||translations.en).move;
    editButton.setAttribute("aria-pressed",String(editMode));
  }
  if(editHint)editHint.hidden=!editMode;
  
  if(editMode)initButtonPhysics();
  else {finishDrag();clearButtonPhysics();restorePositions();}
}
// Header control activation is delegated in the capture phase below.
window.addEventListener("veyrost:reset-layout",()=>{
  activeRepair?.abort();
  drag=null;detachedMenuState=false;twoStepArmed.delete(menu);updateMenuRepairNotice();
  setEditMode(false);
  movable().forEach(el=>{el.style.translate="0px 0px"});
  if(!menuIsDetached())captureMenuHomePosition();
});
document.addEventListener("pointerdown",event=>{
  if(!editMode||menuRepairing||event.button!==0)return;
  if(event.target?.closest?.("#layout-toggle,#menu-repair-notice,.vr-repair-console"))return;
  const physicalButton=event.target?.closest?.("button");
  const target=physicalButton&&physicalBodies.has(physicalButton)?physicalButton:event.target?.closest?.("[data-veyrost-layout-item]");
  if(!target)return;
  if(target===menu&&!menuIsDetached()&&!twoStepArmed.has(target)){
    twoStepArmed.add(target);
    event.preventDefault();event.stopImmediatePropagation();
    toast("Locked for the first attempt. Drag again to move this control.");
    return;
  }
  // Menu requires two attempts only while it is still at its original position; after its first detach, all later drags use one attempt.
  event.preventDefault();event.stopImmediatePropagation();
  startDrag(event.clientX,event.clientY,"pointer");
});
document.addEventListener("pointermove",event=>moveDrag(event.clientX,event.clientY,"pointer"));
document.addEventListener("pointerup",()=>{if(drag?.source==="pointer")finishDrag()});
document.addEventListener("pointercancel",()=>{if(drag?.source==="pointer")finishDrag()});
async function activateAuraControl(){
  if(!controller||!auraButton||auraButton.disabled)return;
  auraButton.disabled=true;
  try{
    if(controller.active){
      if(drag?.source==="hand")finishDrag();
      await controller.stop();
    }else{
      await controller.start();
    }
  }catch(error){
    const message=error?.message||"AURA could not start.";
    if(status){status.style.display="block";status.textContent=message;}
    toast(message);
    auraButton.disabled=false;
    auraButton.setAttribute("aria-pressed","false");
    auraButton.classList.remove("active");
  }finally{
    if(controller&&!controller.starting)auraButton.disabled=false;
  }
}
document.addEventListener("click",event=>{
  if(event.target?.closest?.("#menu-repair-notice,.vr-repair-console"))return;
  const editTarget=event.target?.closest?.("#layout-toggle");
  if(editTarget){
    event.preventDefault();
    event.stopImmediatePropagation();
    if(!menuRepairing)setEditMode(!editMode);
    return;
  }
  const auraTarget=event.target?.closest?.("#aura-toggle");
  if(auraTarget){
    event.preventDefault();
    event.stopImmediatePropagation();
    void activateAuraControl();
    return;
  }
  const menuTarget=event.target?.closest?.("#menu-toggle");
  if(menuTarget&&(menuTarget.dataset.detached==="true"||editMode)){
    event.preventDefault();event.stopImmediatePropagation();return;
  }
  const physicalButton=event.target?.closest?.("button");
  if(editMode&&((physicalButton&&physicalBodies.has(physicalButton))||event.target?.closest?.("[data-veyrost-layout-item]"))){
    event.preventDefault();event.stopImmediatePropagation();
  }
},true);
restorePositions();
// Capture the authored MENU footprint after the initial layout has settled.
const captureInitialMenuHome=()=>{if(!menuIsDetached())captureMenuHomePosition();};
requestAnimationFrame(()=>requestAnimationFrame(captureInitialMenuHome));
if(document.fonts?.ready)document.fonts.ready.then(captureInitialMenuHome).catch(()=>{});
window.addEventListener("resize",()=>{if(!editMode)restorePositions();if(!menuIsDetached())captureMenuHomePosition();},{passive:true});
// MENU lives in a sticky header: refresh its true home coordinates after page scrolling,
// so a first locked tap followed by scrolling cannot leave the wall opening off-screen.
window.addEventListener("scroll",()=>{if(!menuIsDetached())captureMenuHomePosition();},{passive:true});
updateMenuRepairNotice();

// AURA camera controller: single normal arrow cursor; gestures control real site elements.
const video=$("#aura-camera");
const status=$("#aura-status");
const auraButton=$("#aura-toggle");
let controller=null;
if(video&&cursor&&auraButton){
  controller=new AuraController({
    video,cursor,
    onStatus:(state,message)=>{
      const active=state==="active"||state==="paused";
      document.documentElement.classList.toggle("aura-active",active);
      auraButton.classList.toggle("active",active);
      auraButton.setAttribute("aria-pressed",String(active));
      auraButton.textContent=active?(translations[language]||translations.en).auraOn:(translations[language]||translations.en).auraOff;
      auraButton.disabled=state==="starting"||state==="loading";
      if(status){
        status.style.display=state==="off"?"none":"block";
        status.dataset.message=message||state.toUpperCase();
        status.textContent=(dictionaries[language]||{})[status.dataset.message]||status.dataset.message;
      }
    },
    onGesture:(name,detail={})=>{
      if(name==="pinch-start"&&Number.isFinite(detail.x)&&Number.isFinite(detail.y))startDrag(detail.x,detail.y,"hand");
      if(["pinch-end","pinch-cancel","cancel","hand-lost"].includes(name)&&drag?.source==="hand")finishDrag();
      if(name==="emergency-pause")toast("AURA paused.");
      if(name==="resume")toast("AURA resumed.");
    },
    onCursorMove:({x,y})=>moveDrag(x,y,"hand")
  });
  // AURA activation is delegated in the capture phase below.
  window.addEventListener("pagehide",()=>{setEditMode(false);void controller.stop({notify:false})});
}
if(editButton){editButton.hidden=false;editButton.classList.add("visible");}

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
  const list=filterProjects(all,{query,group,dictionary:localeDictionary});
  projectGrid.innerHTML=list.length?list.map(p=>{
   const repositoryUrl=getSafeRepositoryUrl(p.url);
   const sourceLink=p.repositoryVisibility==="public"&&p.visibility==="private"?'<span class="tag">SOURCE LINK WITHHELD</span>':p.visibility==="private"?'<span class="tag">OWNER ACCESS ONLY</span>':repositoryUrl?`<a class="arrow-link" href="${escapeHTML(repositoryUrl)}" target="_blank" rel="noopener noreferrer">SOURCE REPOSITORY ↗</a>`:'<span class="tag">SOURCE LINK UNAVAILABLE</span>';
   const selected=selectedIds.includes(p.id);
   const compareControl=repositoryUrl&&p.visibility!=="private"?`<button class="project-compare-toggle" type="button" data-project-compare="${escapeHTML(p.id)}" aria-pressed="${selected}">${escapeHTML(copy(selected?"removeCompare":"addCompare"))}</button>`:"";
   return `<article class="card project-card" data-veyrost-layout-item data-layout-id="project-${escapeHTML(p.id)}">
    <div class="card-foot"><span class="tag purple">${escapeHTML(p.group)}</span><span class="tag">${escapeHTML(p.status)}</span></div>
    <h3>${escapeHTML(p.name)}</h3><div class="project-repo">${escapeHTML(p.repo)} · ${escapeHTML(p.language)}</div><p class="description">${escapeHTML(p.description)}</p>
    <div class="project-meta"><span class="tag">${escapeHTML(p.type)}</span>${p.updated?'<span class="tag">'+escapeHTML(p.updated)+'</span>':''}</div>
    ${compareControl?`<div class="project-card-actions">${compareControl}</div>`:""}
    <div class="card-foot"><span class="project-repo">${p.visibility==="private"&&p.repositoryVisibility!=="public"?"PRIVATE REPOSITORY":"PUBLIC REPOSITORY"}</span>${sourceLink}</div></article>`;
  }).join(""):'<div class="empty-state">No projects match this search. Try another term or category.</div>';
  const publicMatches=list.filter(p=>p.visibility!=="private").length,privateMatches=list.length-publicMatches,locale=dictionaries[language]||{};
  if(count)count.textContent=language==="en"?`${publicMatches} LINKED + ${privateMatches} UNLINKED`:`${publicMatches} ${locale.LINKED||"LINKED"} + ${privateMatches} ${locale.UNLINKED||"UNLINKED"}`;
  registerMovable();restorePositions();renderCompareBar();if(compareDialog?.open)renderCompareDialog();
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
