import {search,safePath,themeValue} from "./platform-core.mjs";
import records from "./platform-index.mjs";
const root=document.documentElement,base=new URL("../",import.meta.url);
const labels={en:["Search","Pages and commands","Close","No results","Theme","Light","Dark","System","Text size","Reset"],ru:["Поиск","Страницы и команды","Закрыть","Нет результатов","Тема","Светлая","Тёмная","Системная","Размер текста","Сброс"],tg:["Ҷустуҷӯ","Саҳифаҳо ва фармонҳо","Пӯшидан","Натиҷа нест","Мавзӯъ","Равшан","Торик","Системавӣ","Андозаи матн","Аз нав"]};
const l=()=>labels[root.lang==="tj"?"tg":root.lang]||labels.en;
const read=(k,d)=>{try{return localStorage.getItem("veyrost-platform:"+k)||d}catch{return d}};
const write=(k,v)=>{try{localStorage.setItem("veyrost-platform:"+k,v)}catch{}};
const mq=matchMedia("(prefers-color-scheme: light)");let preference=themeValue(read("theme","dark"));
function apply(){root.dataset.platformTheme=preference==="system"?(mq.matches?"light":"dark"):preference;root.dataset.platformText=read("text","normal")==="large"?"large":"normal";}
apply();mq.addEventListener("change",apply);
const el=(tag,t)=>{const e=document.createElement(tag);if(t)e.textContent=t;return e};
const button=el("button","⌕");button.type="button";button.className="vp-trigger";button.setAttribute("aria-keyshortcuts","Control+K Meta+K");document.body.append(button);
const dialog=el("dialog");dialog.className="vp-dialog";dialog.setAttribute("aria-labelledby","vp-title");
const title=el("h2");title.id="vp-title";const close=el("button"),q=el("input"),theme=el("select"),size=el("select"),reset=el("button"),results=el("div");close.type=reset.type="button";q.type="search";q.autocomplete="off";results.className="vp-results";results.setAttribute("aria-live","polite");dialog.append(title,close,q,theme,size,reset,results);document.body.append(dialog);
function option(v,t){const o=el("option",t);o.value=v;return o}
function localize(){const c=l();button.setAttribute("aria-label",c[0]);title.textContent=c[1];close.textContent=c[2];q.placeholder=c[0];q.setAttribute("aria-label",c[0]);theme.setAttribute("aria-label",c[4]);theme.replaceChildren(...["light","dark","system"].map((v,i)=>option(v,c[5+i])));theme.value=preference;size.setAttribute("aria-label",c[8]);size.replaceChildren(option("normal","A"),option("large","A+"));size.value=read("text","normal");reset.textContent=c[9];}
function render(){results.replaceChildren();const matches=search(records,q.value).filter(x=>safePath(x.path));for(const x of matches){const a=el("a",x.title);a.href=new URL(x.path,base).href;results.append(a)}if(!matches.length)results.append(el("p",l()[3]));}
let opener;function open(){if(dialog.open)return;opener=document.activeElement;localize();render();dialog.showModal();q.focus()}
button.addEventListener("click",open);close.addEventListener("click",()=>dialog.close());dialog.addEventListener("close",()=>opener?.focus());q.addEventListener("input",render);q.addEventListener("keydown",e=>{const a=results.querySelector("a");if(e.key==="ArrowDown"){e.preventDefault();a?.focus()}if(e.key==="Enter"&&a)location.assign(a.href)});document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();open()}});theme.addEventListener("change",()=>{preference=themeValue(theme.value);write("theme",preference);apply()});size.addEventListener("change",()=>{write("text",size.value);apply()});reset.addEventListener("click",()=>{preference="dark";write("theme",preference);write("text","normal");apply();localize()});window.addEventListener("veyrost:languagechange",()=>{localize();if(dialog.open)render()});localize();
