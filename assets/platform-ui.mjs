import {search,searchDestination,searchTitle,themeValue} from "./platform-core.mjs";
import records from "./platform-index.mjs";
const root=document.documentElement,base=new URL("../",import.meta.url);
const labels={en:["Search","Pages and commands","Close","No results","Theme","Light","Dark","System","Text size","Reset"],ru:["Поиск","Страницы и команды","Закрыть","Нет результатов","Тема","Светлая","Тёмная","Системная","Размер текста","Сброс"],tg:["Ҷустуҷӯ","Саҳифаҳо ва фармонҳо","Пӯшидан","Натиҷа нест","Мавзӯъ","Равшан","Торик","Системавӣ","Андозаи матн","Аз нав"]};
const locale=()=>root.lang==="tj"?"tg":root.lang;
const l=()=>labels[locale()]||labels.en;
const searchCopy={en:{notice:"Search within VEYROST. Queries are processed locally by this search.",count:n=>n===1?"1 result":n+" results"},ru:{notice:"Поиск по VEYROST. Этот поиск обрабатывает запросы локально.",count:n=>"Результатов: "+n},tg:{notice:"Ҷустуҷӯ дар VEYROST. Ин ҷустуҷӯ дархостҳоро маҳаллӣ коркард мекунад.",count:n=>"Натиҷаҳо: "+n}};
const copy=()=>searchCopy[locale()]||searchCopy.en;
const read=(k,d)=>{try{return localStorage.getItem("veyrost-platform:"+k)||d}catch{return d}};
const write=(k,v)=>{try{localStorage.setItem("veyrost-platform:"+k,v)}catch{}};
const mq=matchMedia("(prefers-color-scheme: light)");let preference=themeValue(read("theme","dark"));
function apply(){root.dataset.platformTheme=preference==="system"?(mq.matches?"light":"dark"):preference;root.dataset.platformText=read("text","normal")==="large"?"large":"normal";}
apply();mq.addEventListener("change",apply);
const el=(tag,t)=>{const e=document.createElement(tag);if(t)e.textContent=t;return e};
const button=el("button","⌕");button.type="button";button.className="vp-trigger";button.setAttribute("aria-keyshortcuts","Control+K Meta+K");button.setAttribute("aria-haspopup","dialog");button.setAttribute("aria-controls","vp-dialog");button.setAttribute("aria-expanded","false");document.body.append(button);
const dialog=el("dialog");dialog.id="vp-dialog";dialog.className="vp-dialog";dialog.setAttribute("aria-labelledby","vp-title");
const title=el("h2");title.id="vp-title";const close=el("button"),q=el("input"),theme=el("select"),size=el("select"),reset=el("button"),results=el("div"),status=el("p"),notice=el("p");close.type=reset.type="button";q.type="search";q.autocomplete="off";q.maxLength=160;q.spellcheck=false;q.setAttribute("aria-controls","vp-results");q.setAttribute("aria-describedby","vp-dialog-notice");notice.id="vp-dialog-notice";notice.className="vp-search-notice";results.id="vp-results";results.className="vp-results";status.className="vp-result-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");dialog.append(title,close,q,notice,theme,size,reset,status,results);document.body.append(dialog);
function option(v,t){const o=el("option",t);o.value=v;return o}
function localize(){const c=l();button.setAttribute("aria-label",c[0]);title.textContent=c[1];close.textContent=c[2];q.placeholder=c[0];q.setAttribute("aria-label",c[0]);theme.setAttribute("aria-label",c[4]);theme.replaceChildren(...["light","dark","system"].map((v,i)=>option(v,c[5+i])));theme.value=preference;size.setAttribute("aria-label",c[8]);size.replaceChildren(option("normal","A"),option("large","A+"));size.value=read("text","normal");reset.textContent=c[9];notice.textContent=copy().notice;}
function render(){
  results.replaceChildren();
  for(const record of search(records,q.value)){
    const path=searchDestination(record.path,root.lang,base);
    if(!path)continue;
    const a=el("a",searchTitle(record,root.lang));a.href=path;results.append(a);
  }
  const count=results.children.length;status.textContent=count?copy().count(count):l()[3];
}
let opener;function open(){if(dialog.open||document.querySelector("dialog[open]"))return;opener=document.activeElement;localize();render();dialog.showModal();button.setAttribute("aria-expanded","true");q.focus()}
button.addEventListener("click",open);close.addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>{q.value="";results.replaceChildren();status.textContent="";button.setAttribute("aria-expanded","false");if(opener?.isConnected)opener.focus();else button.focus()});q.addEventListener("input",render);q.addEventListener("keydown",e=>{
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
});document.addEventListener("keydown",e=>{if(e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.shiftKey)return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){e.preventDefault();open()}});theme.addEventListener("change",()=>{preference=themeValue(theme.value);write("theme",preference);apply()});size.addEventListener("change",()=>{write("text",size.value);apply()});reset.addEventListener("click",()=>{preference="dark";write("theme",preference);write("text","normal");apply();localize()});window.addEventListener("veyrost:languagechange",()=>{localize();if(dialog.open)render()});localize();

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
 function localizeHub(){
  const c=hubCopy[locale()]||hubCopy.en;
  const title=document.querySelector("#vp-hub-title"),description=document.querySelector("#vp-hub-description"),nav=document.querySelector(".vp-apps");
  if(title)title.textContent=c.title;
  if(description)description.textContent=c.description;
  if(nav)nav.setAttribute("aria-label",c.navigation);
  for(const link of document.querySelectorAll(".vp-apps [data-vp-app]")){
   const key=link.dataset.vpApp,label=link.querySelector("strong");
   if(label&&Object.hasOwn(c.apps,key))label.textContent=c.apps[key];
   // Research has dedicated translated public routes; leave account and Studio routes unchanged.
   if(key==="research")link.href=locale()==="ru"?"/research-ru":locale()==="tg"?"/research-tg":"/research";
  }
 }
 const renderHome=()=>{
  const c=hc(),value=homeQuery.value.trim().slice(0,160);homeQuery.placeholder=c.placeholder;
  const label=document.querySelector("#vp-search-label"),privacy=document.querySelector("#vp-search-privacy");if(label)label.textContent=c.label;if(privacy)privacy.textContent=c.privacy;
  homeResults.replaceChildren();homeResults.hidden=!value;homeStatus.textContent="";if(!value)return;
  const matches=search(records,value).slice(0,12);
  for(const record of matches){const url=searchDestination(record.path,root.lang,base);if(!url)continue;const a=el("a",searchTitle(record,root.lang));a.href=url;homeResults.append(a);}
  const count=homeResults.children.length;homeResults.hidden=count===0;homeStatus.textContent=count?c.count(count):c.none;
 };
 homeQuery.disabled=false;homeQuery.addEventListener("input",renderHome);
 homeQuery.addEventListener("keydown",e=>{if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;const first=homeResults.querySelector("a");if(e.key==="Escape"){homeQuery.value="";renderHome();}else if((e.key==="ArrowDown"||e.key==="ArrowUp")&&first){e.preventDefault();(e.key==="ArrowDown"?first:homeResults.querySelector("a:last-child")).focus();}else if(e.key==="Enter"&&first){e.preventDefault();location.assign(first.href);}});
 homeResults.addEventListener("keydown",e=>{if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;const links=[...homeResults.querySelectorAll("a")],i=links.indexOf(e.target);if(i<0)return;if(e.key==="ArrowDown"){e.preventDefault();links[Math.min(i+1,links.length-1)].focus();}else if(e.key==="ArrowUp"){e.preventDefault();(links[i-1]||homeQuery).focus();}else if(e.key==="Home"||e.key==="End"){e.preventDefault();links[e.key==="Home"?0:links.length-1].focus();}else if(e.key==="Escape"){e.preventDefault();homeQuery.focus();homeQuery.value="";renderHome();}});
 window.addEventListener("veyrost:languagechange",()=>{localizeHub();renderHome()});localizeHub();renderHome();
}
