import {prepareSearchRecords,APP_CATEGORIES,appCatalogEntry,appMatchesCategory,searchPresentation,SEARCH_MODES,SEARCH_SCOPES,SEARCH_CATEGORIES,searchDestination,searchTitle,searchDescription,themeValue} from "./platform-core.mjs";
import rawRecords from "./platform-index.mjs";
import {mountShortcuts} from "./portal-shortcuts.mjs";
import {DISPLAY_KEYS,readDisplay,writeDisplay,resetDisplay,applyDisplay,normalizeText,displayStatusMessage,isPreferenceStorageEvent,syncDisplayPreference,displayMedia,observeDisplayMedia} from "./portal-display.mjs";
import {REDUCED_MOTION_STORAGE_KEY,MOTION_MODES,readMotionPreference,writeMotionPreference,applyMotionMode} from "./motion-preferences.mjs";
const records=prepareSearchRecords(rawRecords);
const root=document.documentElement,base=new URL("../",import.meta.url);
const labels={en:["Search","Pages and commands","Close","No results","Theme","Light","Dark","System","Text size","Reset"],ru:["Поиск","Страницы и команды","Закрыть","Нет результатов","Тема","Светлая","Тёмная","Системная","Размер текста","Сброс"],tg:["Ҷустуҷӯ","Саҳифаҳо ва фармонҳо","Пӯшидан","Натиҷа нест","Мавзӯъ","Равшан","Торик","Системавӣ","Андозаи матн","Аз нав"]};
const locale=()=>{const key=root.lang==="tj"?"tg":root.lang;return Object.hasOwn(labels,key)?key:"en"};
const l=()=>labels[locale()]||labels.en;
const searchCopy={en:{notice:"Search within VEYROST. Queries are processed locally by this search.",count:n=>n===1?"1 result":n+" results"},ru:{notice:"Поиск по VEYROST. Этот поиск обрабатывает запросы локально.",count:n=>"Результатов: "+n},tg:{notice:"Ҷустуҷӯ дар VEYROST. Ин ҷустуҷӯ дархостҳоро маҳаллӣ коркард мекунад.",count:n=>"Натиҷаҳо: "+n}};
const copy=()=>searchCopy[locale()]||searchCopy.en;
const scopeCopy={
 en:{label:"Result category",options:["All results","Services & help","Projects & Studio","Account & policies","Company","Research"],suggestions:"Suggested page titles",clear:"Clear search",shown:(n,total)=>n+" of "+total+" results"},
 ru:{label:"Категория результатов",options:["Все результаты","Услуги и помощь","Проекты и Studio","Аккаунт и правила","Компания","Исследования"],suggestions:"Предлагаемые названия страниц",clear:"Очистить поиск",shown:(n,total)=>n+" из "+total+" результатов"},
 tg:{label:"Гурӯҳи натиҷаҳо",options:["Ҳамаи натиҷаҳо","Хизматрасонӣ ва кӯмак","Лоиҳаҳо ва Studio","Ҳисоб ва қоидаҳо","Ширкат","Таҳқиқот"],suggestions:"Номҳои пешниҳодшудаи саҳифаҳо",clear:"Пок кардани ҷустуҷӯ",shown:(n,total)=>n+" аз "+total+" натиҷа"}
};
const sc=()=>scopeCopy[locale()]||scopeCopy.en;
const matchHints={en:{normalized:" · Question words omitted",typo:" · Possible matches",route:" · Published route",intent:" · Related topic"},ru:{normalized:" · Служебные слова опущены",typo:" · Возможные совпадения",route:" · Опубликованный адрес",intent:" · Связанная тема"},tg:{normalized:" · Калимаҳои ёридиҳанда хориҷ шуданд",typo:" · Натиҷаҳои эҳтимолӣ",route:" · Суроғаи нашршуда",intent:" · Мавзӯи вобаста"}};
const hint=mode=>(matchHints[locale()]||matchHints.en)[mode]||"";
const advancedCopy={en:{mode:"Match",modes:["All words","Exact phrase"],scope:"Scope",scopes:["All pages","Exclude account tools"],more:"Show all results",correction:"Possible title"},ru:{mode:"Совпадение",modes:["Все слова","Точная фраза"],scope:"Область",scopes:["Все страницы","Без инструментов аккаунта"],more:"Показать все результаты",correction:"Возможное название"},tg:{mode:"Мувофиқат",modes:["Ҳамаи калимаҳо","Ибораи дақиқ"],scope:"Доира",scopes:["Ҳамаи саҳифаҳо","Бе воситаҳои ҳисоб"],more:"Ҳамаи натиҷаҳоро нишон деҳ",correction:"Унвони эҳтимолӣ"}};
const ac=()=>advancedCopy[locale()]||advancedCopy.en;

let displayStore=null;try{displayStore=window.localStorage}catch{}
const mq=displayMedia(window);let display=readDisplay(displayStore),motionMode=readMotionPreference(displayStore);
function applyMotion(){applyMotionMode(motionMode,window);window.dispatchEvent(new Event("veyrost:motionpreferencechange"))}
applyMotion();
function apply(){applyDisplay(root,display,mq?.matches===true)}
apply();observeDisplayMedia(mq,apply);
function refreshDisplay(key=null){display=syncDisplayPreference(displayStore,display,key);apply();if(dialog.open){syncDisplayControls();displayStatus.textContent=""}}
function refreshMotion(){motionMode=readMotionPreference(displayStore);applyMotion();if(dialog.open){motion.value=motionMode;displayStatus.textContent=""}}
window.addEventListener("storage",e=>{if(!isPreferenceStorageEvent(e,displayStore))return;if(e.key===null||DISPLAY_KEYS.includes(e.key))refreshDisplay(e.key);if(e.key===null||e.key===REDUCED_MOTION_STORAGE_KEY)refreshMotion()});
window.addEventListener("pageshow",e=>{if(e.persisted){refreshDisplay();refreshMotion()}});
const el=(tag,t)=>{const e=document.createElement(tag);if(t)e.textContent=t;return e};
const button=el("button","⌕");button.type="button";button.className="vp-trigger";button.setAttribute("aria-keyshortcuts","Control+K Meta+K");button.setAttribute("aria-haspopup","dialog");button.setAttribute("aria-controls","vp-dialog");button.setAttribute("aria-expanded","false");document.body.append(button);
const dialog=el("dialog");dialog.id="vp-dialog";dialog.className="vp-dialog";dialog.setAttribute("aria-labelledby","vp-title");
const title=el("h2");title.id="vp-title";const close=el("button"),q=el("input"),theme=el("select"),size=el("select"),reset=el("button"),results=el("div"),status=el("p"),notice=el("p");close.type=reset.type="button";q.type="search";q.autocomplete="off";q.maxLength=160;q.spellcheck=false;q.setAttribute("aria-controls","vp-results");q.setAttribute("aria-describedby","vp-dialog-notice");notice.id="vp-dialog-notice";notice.className="vp-search-notice";results.id="vp-results";results.className="vp-results";status.className="vp-result-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");const displayPanel=el("fieldset"),displayHeading=el("legend"),themeLabel=el("label"),sizeLabel=el("label"),motionLabel=el("label"),motion=el("select"),displayStatus=el("p");displayPanel.className="vp-display-settings";theme.id="vp-display-theme";size.id="vp-display-size";themeLabel.htmlFor=theme.id;sizeLabel.htmlFor=size.id;motion.id="vp-display-motion";motionLabel.htmlFor=motion.id;displayStatus.id="vp-display-status";displayStatus.setAttribute("role","status");displayStatus.setAttribute("aria-live","polite");displayPanel.append(displayHeading,themeLabel,theme,sizeLabel,size,motionLabel,motion,reset,displayStatus);const displayDisclosure=el("details"),displaySummary=el("summary");displayDisclosure.className="vp-display-disclosure";displayDisclosure.append(displaySummary,displayPanel);dialog.append(title,close,q,notice,status,results,displayDisclosure);document.body.append(dialog);const supportsModal=typeof dialog.showModal==="function";button.hidden=!supportsModal;if(!supportsModal)dialog.hidden=true;
function option(v,t){const o=el("option",t);o.value=v;return o}
function resultLink(record,path){const a=el("a"),title=el("strong",searchTitle(record,root.lang));a.href=path;a.dataset.vpResult=record.path;a.className="vp-result-link";a.append(title);const description=searchDescription(record,root.lang);if(description){const detail=el("small",description);detail.className="vp-result-description";a.append(detail)}return a}
// Native select and buttons: keyboard and touch accessible without ARIA combobox emulation.
function searchControls(prefix,input,onRender){
 const tools=el("div"),label=el("label"),filter=el("select"),clear=el("button"),suggestions=el("div"),heading=el("p"),buttons=el("div"),advanced=el("details"),advancedSummary=el("summary"),advancedFields=el("div");
 advanced.className="vp-advanced-search";advancedFields.className="vp-advanced-fields";advanced.append(advancedSummary,advancedFields);
 tools.className="vp-search-tools";filter.id=prefix+"-category";label.htmlFor=filter.id;clear.type="button";clear.id=prefix+"-clear";
 suggestions.className="vp-suggestions";suggestions.hidden=true;suggestions.setAttribute("role","group");heading.id=prefix+"-suggestions-label";suggestions.setAttribute("aria-labelledby",heading.id);buttons.className="vp-suggestion-buttons";suggestions.append(heading,buttons);
 const modeLabel=el("label"),mode=el("select"),scopeLabel=el("label"),scope=el("select");mode.id=prefix+"-mode";modeLabel.htmlFor=mode.id;scope.id=prefix+"-scope";scopeLabel.htmlFor=scope.id;
 advancedFields.append(modeLabel,mode,scopeLabel,scope);tools.append(label,filter,advanced,clear);
 const options=()=>({category:filter.value,mode:mode.value,scope:scope.value});
 function localizeControls(){const c=sc(),selected=filter.value||"all";label.textContent=c.label;filter.replaceChildren(...SEARCH_CATEGORIES.map((value,i)=>option(value,c.options[i])));filter.value=SEARCH_CATEGORIES.includes(selected)?selected:"all";clear.textContent=c.clear;heading.textContent=c.suggestions;const a=ac(),m=mode.value,s=scope.value;advancedSummary.textContent={en:"Advanced search",ru:"Расширенный поиск",tg:"Ҷустуҷӯи пешрафта"}[locale()]||"Advanced search";modeLabel.textContent=a.mode;scopeLabel.textContent=a.scope;mode.replaceChildren(...SEARCH_MODES.map((v,i)=>option(v,a.modes[i])));scope.replaceChildren(...SEARCH_SCOPES.map((v,i)=>option(v,a.scopes[i])));mode.value=SEARCH_MODES.includes(m)?m:"all-words";scope.value=SEARCH_SCOPES.includes(s)?s:"all";}
 function reset(){filter.value="all";mode.value="all-words";scope.value="all";input.value="";suggestions.hidden=true;buttons.replaceChildren();}
 function renderSuggestions(match){const {correction,suggestions:items}=match;buttons.replaceChildren();suggestions.hidden=!items.length;for(const name of items){const b=el("button",name);b.type="button";if(name===correction)b.setAttribute("aria-label",ac().correction+": "+name);b.addEventListener("click",()=>{input.value=name;onRender();input.focus()});buttons.append(b)}}
 for(const select of [filter,mode,scope])select.addEventListener("change",onRender);clear.addEventListener("click",()=>{reset();onRender();input.focus()});localizeControls();
 return {tools,suggestions,filter,options,localize:localizeControls,reset,renderSuggestions,collapse:()=>{advanced.open=false}};
}
const dialogControls=searchControls("vp-dialog",q,render);notice.after(dialogControls.tools,dialogControls.suggestions);
const displayCopy={en:["Display settings","Normal","Large","Motion","System preference","Reduce motion","Full motion","Reset theme and text"],ru:["Настройки отображения","Обычный","Крупный","Анимация","Системная настройка","Уменьшить движение","Полная анимация","Сбросить тему и текст"],tg:["Танзимоти намоиш","Муқаррарӣ","Калон","Ҳаракат","Танзими система","Кам кардани ҳаракат","Ҳаракати пурра","Барқарор кардани мавзӯъ ва матн"]};
const displayEntry=document.querySelector("#vp-display-entry");
function syncDisplayControls(){theme.value=display.theme;size.value=display.text;motion.value=motionMode}
function localize(){const c=l(),d=displayCopy[locale()]||displayCopy.en;button.setAttribute("aria-label",c[0]);title.textContent=c[1];close.textContent=c[2];q.placeholder=c[0];q.setAttribute("aria-label",c[0]);displaySummary.textContent=d[0];displayHeading.textContent=d[0];themeLabel.textContent=c[4];theme.replaceChildren(...["light","dark","system"].map((v,i)=>option(v,c[5+i])));sizeLabel.textContent=c[8];size.replaceChildren(option("normal",d[1]),option("large",d[2]));motionLabel.textContent=d[3];motion.replaceChildren(...MOTION_MODES.map((v,i)=>option(v,d[4+i])));syncDisplayControls();reset.textContent=d[7];if(displayEntry)displayEntry.textContent=d[0];notice.textContent=copy().notice;dialogControls.localize();}
function render(){
  const activePath=results.contains(document.activeElement)?document.activeElement.dataset.vpResult:null;
  results.replaceChildren();
  const match=searchPresentation(records,q.value,root.lang,dialogControls.options());
  dialogControls.renderSuggestions(match);
  for(const record of match.results){
    const path=searchDestination(record.path,root.lang,base);
    if(!path)continue;
    results.append(resultLink(record,path));
  }
  const count=results.children.length;status.textContent=count?copy().count(count)+hint(match.mode):l()[3];
  if(activePath){const next=[...results.children].find(a=>a.dataset.vpResult===activePath);(next||q).focus({preventScroll:true})}
}
let opener;function open(settings=false){if(!supportsModal||dialog.open||document.querySelector("dialog[open]"))return;opener=document.activeElement;dialogControls.reset();dialogControls.collapse();displayStatus.textContent="";displayDisclosure.open=settings===true;localize();render();dialog.showModal();button.setAttribute("aria-expanded","true");(settings===true?theme:q).focus()}
window.addEventListener("pagehide",()=>{dialogControls.reset();dialogControls.collapse();results.replaceChildren();status.textContent="";if(dialog.open)dialog.close()});
button.addEventListener("click",()=>open());if(displayEntry&&supportsModal){displayEntry.hidden=false;displayEntry.addEventListener("click",()=>open(true))}close.addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>{
  // A close event can arrive after a new modal has opened or after the user
  // has already focused another control. Do not reset or steal that focus.
  if(dialog.open)return;
  const active=document.activeElement;
  const needsFocus=!active||active===document.body||active===document.documentElement||dialog.contains(active);
  dialogControls.reset();dialogControls.collapse();displayDisclosure.open=false;results.replaceChildren();status.textContent="";button.setAttribute("aria-expanded","false");
  if(needsFocus)(opener?.isConnected?opener:button).focus({preventScroll:true});
  opener=null;
});q.addEventListener("input",e=>{if(!e.isComposing)render()});q.addEventListener("compositionend",render);q.addEventListener("keydown",e=>{
  if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  const links=[...results.querySelectorAll("a")];
  if(!links.length)return;
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){
    e.preventDefault();links[e.key==="ArrowDown"?0:links.length-1].focus();
  }else if(e.key==="Enter"){
    e.preventDefault();location.assign(links[0].href);
  }
});
results.addEventListener("keydown",e=>{
  if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  const links=[...results.querySelectorAll("a")],index=links.indexOf(e.target);
  if(index<0)return;
  if(e.key==="ArrowDown"){e.preventDefault();links[Math.min(index+1,links.length-1)].focus()}
  else if(e.key==="ArrowUp"){e.preventDefault();(index?links[index-1]:q).focus()}
  else if(e.key==="Home"||e.key==="End"){e.preventDefault();links[e.key==="Home"?0:links.length-1].focus()}
});document.addEventListener("keydown",e=>{if(e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.shiftKey)return;if(supportsModal&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){e.preventDefault();open()}});theme.addEventListener("change",()=>{display={...display,theme:themeValue(theme.value)};const ok=writeDisplay(displayStore,"theme",display.theme);apply();displayStatus.textContent=displayStatusMessage(locale(),"change",ok)});size.addEventListener("change",()=>{display={...display,text:normalizeText(size.value)};const ok=writeDisplay(displayStore,"text",display.text);apply();displayStatus.textContent=displayStatusMessage(locale(),"change",ok)});motion.addEventListener("change",()=>{if(!MOTION_MODES.includes(motion.value))return;motionMode=motion.value;const ok=writeMotionPreference(displayStore,motionMode);applyMotion();displayStatus.textContent=displayStatusMessage(locale(),"change",ok)});reset.addEventListener("click",()=>{const ok=resetDisplay(displayStore);display={theme:"dark",text:"normal"};apply();syncDisplayControls();displayStatus.textContent=displayStatusMessage(locale(),"reset",ok)});window.addEventListener("veyrost:languagechange",()=>{displayStatus.textContent="";localize();if(dialog.open)render()});localize();

// Home search uses the same ranked, local-only public index as the global dialog.
const homeQuery=document.querySelector("#vp-home-query"),homeResults=document.querySelector("#vp-home-results"),homeStatus=document.querySelector("#vp-home-status");
if(homeQuery&&homeResults&&homeStatus){
 const homeCopy={en:{label:"Search VEYROST",privacy:"Search within VEYROST only. This search processes queries locally.",placeholder:"Search VEYROST",count:n=>n===1?"1 result":n+" results",none:"No matching results"},ru:{label:"Поиск по VEYROST",privacy:"Поиск только по VEYROST. Этот поиск обрабатывает запросы локально.",placeholder:"Поиск по VEYROST",count:n=>"Результатов: "+n,none:"Ничего не найдено"},tg:{label:"Ҷустуҷӯ дар VEYROST",privacy:"Ҷустуҷӯ танҳо дар VEYROST. Ин ҷустуҷӯ дархостҳоро маҳаллӣ коркард мекунад.",placeholder:"Ҷустуҷӯ дар VEYROST",count:n=>"Натиҷаҳо: "+n,none:"Натиҷае ёфт нашуд"}};
 const hc=()=>homeCopy[locale()]||homeCopy.en;
 const hubCopy={
  en:{title:"Explore VEYROST",description:"Find products, services, guides and account tools in one place.",navigation:"VEYROST products and services",apps:{studio:"VEYROST Studio",services:"Services",orders:"Orders",projects:"Projects",account:"Account",help:"Help Center",research:"Research",privacy:"Privacy Policy",settings:"Settings"}},
  ru:{title:"Возможности VEYROST",description:"Продукты, услуги, руководства и инструменты аккаунта в одном месте.",navigation:"Продукты и услуги VEYROST",apps:{studio:"VEYROST Studio",services:"Услуги",orders:"Заказы",projects:"Проекты",account:"Аккаунт",help:"Центр помощи",research:"Исследования",privacy:"Политика конфиденциальности",settings:"Настройки"}},
  tg:{title:"Имкониятҳои VEYROST",description:"Маҳсулот, хизматрасониҳо, дастурҳо ва воситаҳои ҳисоб дар як ҷо.",navigation:"Маҳсулот ва хизматрасониҳои VEYROST",apps:{studio:"VEYROST Studio",services:"Хизматрасониҳо",orders:"Фармоишҳо",projects:"Лоиҳаҳо",account:"Ҳисоб",help:"Маркази кӯмак",research:"Таҳқиқот",privacy:"Сиёсати махфият",settings:"Танзимот"}}
 };
 const appFilter=document.querySelector("#vp-app-filter"),appCategory=document.querySelector("#vp-app-category"),appCount=document.querySelector("#vp-app-count");
 const appFilterCopy={
 en:{label:"Product category",options:["All products","Build & explore","Account & workspace","Help & information"],count:(n,total)=>n+" of "+total+" links"},
 ru:{label:"Категория продуктов",options:["Все продукты","Разработка и проекты","Аккаунт и рабочая область","Помощь и информация"],count:(n,total)=>n+" из "+total+" ссылок"},
 tg:{label:"Гурӯҳи маҳсулот",options:["Ҳамаи маҳсулот","Таҳия ва лоиҳаҳо","Ҳисоб ва муҳити корӣ","Кӯмак ва маълумот"],count:(n,total)=>n+" аз "+total+" пайванд"}
 };
 function renderAppCategory(){
  if(!appCategory||!appCount)return;
  const links=[...document.querySelectorAll(".vp-apps a[data-vp-app]")];
  let visible=0;for(const link of links){const show=appMatchesCategory(link.dataset.vpApp,appCategory.value);if(!show&&link.contains(document.activeElement))appCategory.focus({preventScroll:true});link.hidden=!show;if(show)visible++;}
  appCount.textContent=(appFilterCopy[locale()]||appFilterCopy.en).count(visible,links.length);
 }
 if(appFilter&&appCategory&&appCount){appCategory.addEventListener("change",renderAppCategory);}
 function localizeHub(){
  const c=hubCopy[locale()]||hubCopy.en;
  const title=document.querySelector("#vp-hub-title"),description=document.querySelector("#vp-hub-description"),nav=document.querySelector(".vp-apps");
  if(title)title.textContent=c.title;
  if(description)description.textContent=c.description;
  if(nav)nav.setAttribute("aria-label",c.navigation);
  for(const link of document.querySelectorAll("[data-status-link]")){const lang=locale();link.href=lang==="ru"?"/status-ru":lang==="tg"?"/status-tg":"/status";link.textContent={en:"Service reachability",ru:"Доступность сервисов",tg:"Дастрасии хизматрасониҳо"}[lang]||"Service reachability";}
  for(const link of document.querySelectorAll(".vp-apps [data-vp-app]")){
   const key=link.dataset.vpApp,label=link.querySelector("strong");
   if(label&&Object.hasOwn(c.apps,key))label.textContent=c.apps[key];
   const desc=link.querySelector("[data-vp-app-description]"),entry=appCatalogEntry(key,locale());if(desc&&entry)desc.textContent=entry.description;
   // Research has dedicated translated public routes; leave account and Studio routes unchanged.
   if(key==="research")link.href=locale()==="ru"?"/research-ru":locale()==="tg"?"/research-tg":"/research";
  }
  if(appFilter&&appCategory&&appCount){
   const words=appFilterCopy[locale()]||appFilterCopy.en,previous=appCategory.value;
   appFilter.querySelector("label").textContent=words.label;
   appCategory.replaceChildren(...APP_CATEGORIES.map((value,i)=>option(value,words.options[i])));
   appCategory.value=APP_CATEGORIES.includes(previous)?previous:"all";
   appCategory.disabled=false;appFilter.hidden=false;renderAppCategory();
  }
 }
 const homeControls=searchControls("vp-home",homeQuery,()=>{expanded=false;renderHome()});homeResults.before(homeControls.tools,homeControls.suggestions);
 let expanded=false;const more=el("button");more.type="button";more.className="vp-more-results";more.hidden=true;homeResults.after(more);more.addEventListener("click",()=>{expanded=true;renderHome();homeResults.querySelectorAll("a")[12]?.focus()});
 const renderHome=()=>{
  const c=hc(),value=homeQuery.value.trim();homeQuery.placeholder=c.placeholder;
  const label=document.querySelector("#vp-search-label"),privacy=document.querySelector("#vp-search-privacy");if(label)label.textContent=c.label;if(privacy)privacy.textContent=c.privacy;
  const opts=homeControls.options(),activePath=homeResults.contains(document.activeElement)?document.activeElement.dataset.vpResult:null;homeResults.replaceChildren();homeResults.hidden=true;more.hidden=true;homeStatus.textContent="";if(!value&&opts.category==="all"&&opts.scope==="all"){homeControls.renderSuggestions({correction:null,suggestions:[]});return;}
  const match=searchPresentation(records,value,root.lang,opts),found=match.results,matches=expanded?found:found.slice(0,12);homeControls.renderSuggestions(match);more.textContent=ac().more;more.hidden=matches.length>=found.length;
  for(const record of matches){const url=searchDestination(record.path,root.lang,base);if(!url)continue;homeResults.append(resultLink(record,url));}
  const count=homeResults.children.length;homeResults.hidden=count===0;homeStatus.textContent=count?(found.length>count?sc().shown(count,found.length):c.count(count))+hint(match.mode):c.none;
  if(activePath){const next=[...homeResults.children].find(a=>a.dataset.vpResult===activePath);(next||homeQuery).focus({preventScroll:true})}
 };
 homeQuery.disabled=false;const searchFallback=document.querySelector("#vp-search-fallback");if(searchFallback)searchFallback.hidden=true;homeQuery.addEventListener("input",e=>{if(!e.isComposing){expanded=false;renderHome()}});homeQuery.addEventListener("compositionend",()=>{expanded=false;renderHome()});
 homeQuery.addEventListener("keydown",e=>{if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;const first=homeResults.querySelector("a");if(e.key==="Escape"){expanded=false;homeControls.reset();renderHome();}else if((e.key==="ArrowDown"||e.key==="ArrowUp")&&first){e.preventDefault();(e.key==="ArrowDown"?first:homeResults.querySelector("a:last-child")).focus();}else if(e.key==="Enter"&&first){e.preventDefault();location.assign(first.href);}});
 homeResults.addEventListener("keydown",e=>{if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;const links=[...homeResults.querySelectorAll("a")],i=links.indexOf(e.target);if(i<0)return;if(e.key==="ArrowDown"){e.preventDefault();links[Math.min(i+1,links.length-1)].focus();}else if(e.key==="ArrowUp"){e.preventDefault();(links[i-1]||homeQuery).focus();}else if(e.key==="Home"||e.key==="End"){e.preventDefault();links[e.key==="Home"?0:links.length-1].focus();}else if(e.key==="Escape"){e.preventDefault();homeQuery.focus();expanded=false;homeControls.reset();renderHome();}});
 window.addEventListener("pagehide",()=>{expanded=false;homeControls.reset();homeControls.collapse();renderHome()});window.addEventListener("veyrost:languagechange",()=>{localizeHub();homeControls.localize();renderHome()});localizeHub();renderHome();mountShortcuts();
}
