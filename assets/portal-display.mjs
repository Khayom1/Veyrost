// Explicit display preferences shared by the portal and independent public guides.
// Only these two values are read or written; no search, account or project data.
export const DISPLAY_KEYS=Object.freeze(["veyrost-platform:theme","veyrost-platform:text"]);
export const normalizeTheme=value=>["dark","light","system"].includes(value)?value:"dark";
export const normalizeText=value=>value==="large"?"large":"normal";
export function readDisplay(storage){
 let theme="dark",text="normal";
 try{theme=normalizeTheme(storage.getItem(DISPLAY_KEYS[0]));text=normalizeText(storage.getItem(DISPLAY_KEYS[1]));}catch{}
 return {theme,text};
}
export function writeDisplay(storage,field,value){
 const index=field==="theme"?0:field==="text"?1:-1;
 if(index<0)return false;
 try{storage.setItem(DISPLAY_KEYS[index],index===0?normalizeTheme(value):normalizeText(value));return true}catch{return false}
}
export function resetDisplay(storage){
 let ok=true;
 for(const key of DISPLAY_KEYS)try{storage.removeItem(key)}catch{ok=false}
 return ok;
}
export function applyDisplay(root,preferences,systemLight=false){
 root.dataset.platformTheme=preferences.theme==="system"?(systemLight?"light":"dark"):normalizeTheme(preferences.theme);
 root.dataset.platformText=normalizeText(preferences.text);
}
const message={
 en:{saved:"Saved on this browser.",temporary:"Applied for this page only; browser storage is unavailable.",reset:"Display preferences reset. Other data was not changed.",failed:"Display reset could not be saved."},
 ru:{saved:"Сохранено в этом браузере.",temporary:"Применено только на этой странице: хранилище недоступно.",reset:"Настройки отображения сброшены. Другие данные не изменены.",failed:"Не удалось сохранить сброс настроек."},
 tg:{saved:"Дар ҳамин браузер сабт шуд.",temporary:"Танҳо дар ҳамин саҳифа татбиқ шуд; захираи браузер дастнорас аст.",reset:"Танзимоти намоиш барқарор шуд. Маълумоти дигар тағйир наёфт.",failed:"Сабти барқароркунии танзимот муяссар нашуд."}
};
export function displayStatusMessage(language,action,ok){
 const copy=message[language==="tj"?"tg":language]||message.en;
 return action==="reset"?(ok?copy.reset:copy.failed):(ok?copy.saved:copy.temporary);
}
export function mountPublicDisplay(doc=document,win=window){
 const panel=doc.querySelector("[data-public-display]");if(!panel)return null;
 let storage=null;try{storage=win.localStorage}catch{}
 const root=doc.documentElement,theme=panel.querySelector("[data-display-theme]"),size=panel.querySelector("[data-display-size]"),reset=panel.querySelector("[data-display-reset]"),status=panel.querySelector("[data-display-state]");
 if(!theme||!size||!reset||!status)return null;
 const mq=win.matchMedia("(prefers-color-scheme: light)");
 let preferences=readDisplay(storage);
 const apply=()=>{applyDisplay(root,preferences,mq.matches);theme.value=preferences.theme;size.value=preferences.text};
 const change=(field,value)=>{preferences={...preferences,[field]:field==="theme"?normalizeTheme(value):normalizeText(value)};apply();status.textContent=displayStatusMessage(root.lang,"change",writeDisplay(storage,field,value))};
 theme.addEventListener("change",()=>change("theme",theme.value));
 size.addEventListener("change",()=>change("text",size.value));
 reset.addEventListener("click",()=>{const ok=resetDisplay(storage);preferences={theme:"dark",text:"normal"};apply();status.textContent=displayStatusMessage(root.lang,"reset",ok)});
 mq.addEventListener("change",apply);
 win.addEventListener("storage",e=>{if(e.key===null||DISPLAY_KEYS.includes(e.key)){preferences=readDisplay(storage);apply()}});
 win.addEventListener("pageshow",e=>{if(e.persisted){preferences=readDisplay(storage);apply()}});
 apply();theme.disabled=size.disabled=reset.disabled=false;return {apply};
}
if(typeof document!=="undefined")mountPublicDisplay();
