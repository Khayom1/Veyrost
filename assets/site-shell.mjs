import { getDushanbeDate } from "./order-date.mjs";
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const deadlineInput=$("#deadline");if(deadlineInput)deadlineInput.min=getDushanbeDate();
const menu=$("#menu-toggle"),nav=$("#mobile-nav");
const trigger=$("#language-menu-toggle"),languageMenu=$("#language-menu");
const labels={en:["Open navigation","Close navigation"],ru:["Открыть навигацию","Закрыть навигацию"],tg:["Кушодани меню","Пӯшидани меню"],tj:["Кушодани меню","Пӯшидани меню"]};
function navLabel(open){return (labels[document.documentElement.lang]||labels.en)[Number(open)];}
function closeNav(restore=false){const open=nav?.classList.contains("open");nav?.classList.remove("open");nav?.setAttribute("aria-hidden","true");menu?.setAttribute("aria-expanded","false");menu?.setAttribute("aria-label",navLabel(false));if(restore&&open)menu?.focus();}
function closeLanguage(restore=false){const open=languageMenu&&!languageMenu.hidden;if(languageMenu)languageMenu.hidden=true;trigger?.setAttribute("aria-expanded","false");if(restore&&open)trigger?.focus();}
menu?.setAttribute("aria-label",navLabel(false));
menu?.addEventListener("click",()=>{if(!nav)return;const open=!nav.classList.contains("open");closeLanguage();nav.classList.toggle("open",open);nav.setAttribute("aria-hidden",String(!open));menu.setAttribute("aria-expanded",String(open));menu.setAttribute("aria-label",navLabel(open));});
$$("[data-close-menu]").forEach(a=>a.addEventListener("click",()=>closeNav()));
trigger?.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();if(!languageMenu)return;const open=languageMenu.hidden;closeNav();languageMenu.hidden=!open;trigger.setAttribute("aria-expanded",String(open));});
document.addEventListener("keydown",e=>{if(e.key!=="Escape")return;if(languageMenu&&!languageMenu.hidden){e.preventDefault();closeLanguage(true);}else if(nav?.classList.contains("open")){e.preventDefault();closeNav(true);}});
document.addEventListener("click",e=>{if(nav?.classList.contains("open")&&!e.target?.closest?.("#mobile-nav,#menu-toggle"))closeNav();if(!e.target?.closest?.(".language-switch"))closeLanguage();});
languageMenu?.querySelectorAll("a,button").forEach(control=>control.addEventListener("click",()=>closeLanguage(control.tagName==="BUTTON")));
