const PAGE_BY_LOCALE=Object.freeze({en:"request-help.html",ru:"request-help-ru.html",tj:"request-help-tg.html"});
const CTA_COPY=Object.freeze({en:"REQUEST OPEN-SOURCE HELP ↗",ru:"ЗАПРОСИТЬ ПОМОЩЬ С ОТКРЫТЫМ КОДОМ ↗",tj:"ДАРХОСТИ КӮМАКИ КУШОДА ↗"});
export function normalizeRequestHelpLocale(value){const locale=String(value??"").trim().toLowerCase();if(locale==="tg")return"tj";return Object.hasOwn(PAGE_BY_LOCALE,locale)?locale:"en";}
export function requestHelpPageForLocale(locale){return PAGE_BY_LOCALE[normalizeRequestHelpLocale(locale)];}
export function requestHelpCtaForLocale(locale){return CTA_COPY[normalizeRequestHelpLocale(locale)];}
function readPreference(storage){try{return storage?.getItem("veyrost-language")??"";}catch{return"";}}
function writePreference(storage,locale){try{storage?.setItem("veyrost-language",locale);}catch{/* Route navigation still works without storage. */}}
export function bindRequestHelpLocale({documentRef=globalThis.document,windowRef=globalThis.window,storage}={}){
 if(!documentRef?.documentElement)return()=>{};
 let store=storage;if(store===undefined){try{store=windowRef?.localStorage;}catch{store=null;}}
 const root=documentRef.documentElement;
 const routeLocale=normalizeRequestHelpLocale(root.dataset?.requestHelpLocale||root.lang);
 const saved=normalizeRequestHelpLocale(readPreference(store));
 const selected=readPreference(store)?saved:routeLocale;
 if(!readPreference(store))writePreference(store,selected);
 if(readPreference(store)&&routeLocale!==selected&&windowRef?.location?.replace)windowRef.location.replace(PAGE_BY_LOCALE[selected]);
 const links=[...documentRef.querySelectorAll("[data-request-help-link]")],languageLinks=[...documentRef.querySelectorAll("[data-request-help-language]")];
 const locale=()=>normalizeRequestHelpLocale(readPreference(store)||root.dataset?.language||root.dataset?.requestHelpLocale||root.lang);
 const sync=()=>{const key=locale();for(const link of links){const label=requestHelpCtaForLocale(key);link.setAttribute("href",requestHelpPageForLocale(key));link.textContent=label;link.setAttribute("aria-label",label.replace(/\\s*↗$/,""));}};
 const handlers=languageLinks.map(link=>{const onClick=()=>writePreference(store,normalizeRequestHelpLocale(link.dataset?.requestHelpLanguage));link.addEventListener("click",onClick);return{link,onClick};});
 windowRef?.addEventListener("veyrost:languagechange",sync);sync();
 return()=>{windowRef?.removeEventListener("veyrost:languagechange",sync);for(const {link,onClick} of handlers)link.removeEventListener("click",onClick);};
}
if(typeof document!=="undefined")bindRequestHelpLocale();
