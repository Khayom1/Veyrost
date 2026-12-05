const select=document.querySelector("[data-platform-language-select]")||document.querySelector("#aura-language")||document.querySelector("#spatial-language");
const buttons=[...document.querySelectorAll("[data-lab-language]")];
const current=document.querySelector("#language-current");
const menu=document.querySelector("#language-menu");
const eventName=select?.id==="aura-language"?"veyrost:aura-languagechange":"veyrost:languagechange";
function sync(){if(!select)return;const lang=select.value||"en";if(current)current.textContent=lang.toUpperCase();for(const button of buttons){const active=button.dataset.labLanguage===lang;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));}}
for(const button of buttons)button.addEventListener("click",()=>{if(!select)return;select.value=button.dataset.labLanguage;select.dispatchEvent(new Event("change",{bubbles:true}));sync();if(menu)menu.hidden=true;document.querySelector("#language-menu-toggle")?.setAttribute("aria-expanded","false");});
select?.addEventListener("change",sync);window.addEventListener(eventName,sync);sync();
