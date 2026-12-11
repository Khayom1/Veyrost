// Explicit display preferences shared by the portal and independent public guides.
// Theme and text reset are deliberately scoped to two keys; motion is independent.
import {MOTION_MODES,REDUCED_MOTION_STORAGE_KEY,readMotionPreference,writeMotionPreference,applyMotionMode} from "./motion-preferences.mjs";
export const DISPLAY_KEYS=Object.freeze(["veyrost-platform:theme","veyrost-platform:text"]);
export const normalizeTheme=value=>["dark","light","system"].includes(value)?value:"dark";
export const normalizeText=value=>value==="large"?"large":"normal";
export function readDisplay(storage){
 let theme="dark",text="normal";
 try{theme=normalizeTheme(storage.getItem(DISPLAY_KEYS[0]))}catch{}
 try{text=normalizeText(storage.getItem(DISPLAY_KEYS[1]))}catch{}
 return {theme,text};
}
// Ignore notifications from unrelated storage areas (e.g. sessionStorage).
export function isPreferenceStorageEvent(event,storage){
 return Boolean(storage)&&(!event.storageArea||event.storageArea===storage);
}
// Re-read only the changed preference; preserve independent temporary values.
export function syncDisplayPreference(storage,current,key){
 if(key===null)return readDisplay(storage);
 if(!DISPLAY_KEYS.includes(key))return current;
 const field=key===DISPLAY_KEYS[0]?"theme":"text";
 try{return {...current,[field]:field==="theme"?normalizeTheme(storage.getItem(key)):normalizeText(storage.getItem(key))}}catch{return current}
}
export function displayMedia(win){
 try{return win.matchMedia?.("(prefers-color-scheme: light)")||null}catch{return null}
}
export function observeDisplayMedia(media,listener){
 if(typeof media?.addEventListener==="function")media.addEventListener("change",listener);
 else if(typeof media?.addListener==="function")media.addListener(listener);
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
 const key=language==="tj"?"tg":language;
 const copy=Object.hasOwn(message,key)?message[key]:message.en;
 return action==="reset"?(ok?copy.reset:copy.failed):(ok?copy.saved:copy.temporary);
}
export function mountPublicDisplay(doc=document,win=window){
 const panel=doc.querySelector("[data-public-display]");if(!panel)return null;
 let storage=null;try{storage=win.localStorage}catch{}
 const root=doc.documentElement,theme=panel.querySelector("[data-display-theme]"),size=panel.querySelector("[data-display-size]"),reset=panel.querySelector("[data-display-reset]"),status=panel.querySelector("[data-display-state]");
 if(!theme||!size||!reset||!status)return null;
 const motion=panel.querySelector("[data-display-motion]");
 const mq=displayMedia(win);
 let preferences=readDisplay(storage),motionMode=readMotionPreference(storage);
 function applyMotion(){applyMotionMode(motionMode,win);if(motion)motion.value=motionMode;win.dispatchEvent?.(new Event("veyrost:motionpreferencechange"))}
 const apply=()=>{applyDisplay(root,preferences,mq?.matches===true);theme.value=preferences.theme;size.value=preferences.text};
 const change=(field,value)=>{preferences={...preferences,[field]:field==="theme"?normalizeTheme(value):normalizeText(value)};apply();status.textContent=displayStatusMessage(root.lang,"change",writeDisplay(storage,field,value))};
 theme.addEventListener("change",()=>change("theme",theme.value));
 size.addEventListener("change",()=>change("text",size.value));
 motion?.addEventListener("change",()=>{if(!MOTION_MODES.includes(motion.value))return;motionMode=motion.value;applyMotion();status.textContent=displayStatusMessage(root.lang,"change",writeMotionPreference(storage,motionMode))});
 reset.addEventListener("click",()=>{const ok=resetDisplay(storage);preferences={theme:"dark",text:"normal"};apply();status.textContent=displayStatusMessage(root.lang,"reset",ok)});
 observeDisplayMedia(mq,apply);
 win.addEventListener("storage",e=>{if(!isPreferenceStorageEvent(e,storage))return;if(e.key===null||DISPLAY_KEYS.includes(e.key)){preferences=syncDisplayPreference(storage,preferences,e.key);apply();status.textContent=""}if(e.key===null||e.key===REDUCED_MOTION_STORAGE_KEY){motionMode=readMotionPreference(storage);applyMotion();status.textContent=""}});
 win.addEventListener("pageshow",e=>{if(e.persisted){preferences=readDisplay(storage);motionMode=readMotionPreference(storage);apply();applyMotion();status.textContent=""}});
 apply();applyMotion();theme.disabled=size.disabled=reset.disabled=false;if(motion)motion.disabled=false;return {apply};
}
if(typeof document!=="undefined")mountPublicDisplay();
