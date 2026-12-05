const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const menu=$("#menu-toggle"),nav=$("#mobile-nav");
function closeNav(){nav?.classList.remove("open");nav?.setAttribute("aria-hidden","true");menu?.setAttribute("aria-expanded","false");}
menu?.addEventListener("click",()=>{const open=!nav?.classList.contains("open");nav?.classList.toggle("open",open);nav?.setAttribute("aria-hidden",String(!open));menu.setAttribute("aria-expanded",String(open));});
$$("[data-close-menu]").forEach(a=>a.addEventListener("click",closeNav));
document.addEventListener("keydown",e=>{if(e.key==="Escape"){closeNav();closeLanguage();}});
document.addEventListener("click",e=>{if(nav?.classList.contains("open")&&!e.target?.closest?.("#mobile-nav,#menu-toggle"))closeNav();if(!e.target?.closest?.(".language-switch"))closeLanguage();});
const trigger=$("#language-menu-toggle"),languageMenu=$("#language-menu");
function closeLanguage(){if(languageMenu)languageMenu.hidden=true;trigger?.setAttribute("aria-expanded","false");}
trigger?.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();const open=languageMenu?.hidden===true;if(languageMenu)languageMenu.hidden=!open;trigger.setAttribute("aria-expanded",String(open));});
\nlanguageMenu?.querySelectorAll("a,button").forEach(control=>control.addEventListener("click",closeLanguage));\n