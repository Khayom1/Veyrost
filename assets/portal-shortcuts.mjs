// Pinned shortcuts are selected explicitly. Never record visits, searches, or arbitrary URLs.
import {isPreferenceStorageEvent} from "./portal-display.mjs";
export const SHORTCUT_KEY="veyrost-platform:shortcuts";
export const SHORTCUT_IDS=Object.freeze(["studio","services","orders","projects","account","help","research","privacy","settings"]);
export const SHORTCUT_LIMIT=5;
export function normalizeShortcuts(value){
 if(!Array.isArray(value))return [];
 return [...new Set(value.filter(id=>typeof id==="string"&&SHORTCUT_IDS.includes(id)))].slice(0,SHORTCUT_LIMIT);
}
export function readShortcuts(storage){
 try{return normalizeShortcuts(JSON.parse(storage.getItem(SHORTCUT_KEY)||"[]"))}catch{return []}
}
export function updateShortcuts(current,id,action){
 const list=normalizeShortcuts(current);
 if(!SHORTCUT_IDS.includes(id))return list;
 if(action==="remove")return list.filter(x=>x!==id);
 if(action==="add"&&!list.includes(id)&&list.length<SHORTCUT_LIMIT)return [...list,id];
 const index=list.indexOf(id),next=action==="earlier"?index-1:action==="later"?index+1:index;
 if(index>=0&&next>=0&&next<list.length&&next!==index){[list[index],list[next]]=[list[next],list[index]];}
 return list;
}
export function persistShortcuts(storage,current){
 try{const list=normalizeShortcuts(current);if(list.length)storage.setItem(SHORTCUT_KEY,JSON.stringify(list));else storage.removeItem(SHORTCUT_KEY);return true}catch{return false}
}
const copy={
 en:{heading:"Pinned shortcuts",label:"Choose a shortcut",add:"Pin",remove:"Remove",clear:"Clear all",empty:"No shortcuts pinned. Choose up to five. No visit history is saved.",saved:"Shortcuts saved on this browser.",temporary:"Shortcuts changed for this page only; storage unavailable.",full:"Five shortcuts is the limit.",list:"Your pinned shortcuts",added:"Pinned",removed:"Not pinned"},
 ru:{heading:"Закреплённые ссылки",label:"Выберите ссылку",add:"Закрепить",remove:"Убрать",clear:"Очистить",empty:"Нет закреплённых ссылок. Выберите до пяти. История посещений не сохраняется.",saved:"Ссылки сохранены в этом браузере.",temporary:"Ссылки изменены только на этой странице: хранилище недоступно.",full:"Можно закрепить не более пяти ссылок.",list:"Ваши закреплённые ссылки",added:"Закреплено",removed:"Не закреплено"},
 tg:{heading:"Пайвандҳои интихобшуда",label:"Пайвандро интихоб кунед",add:"Илова",remove:"Хориҷ",clear:"Пок кардани ҳама",empty:"Пайванд интихоб нашудааст. То панҷ пайванд интихоб кунед. Таърихи боздид сабт намешавад.",saved:"Пайвандҳо дар ҳамин браузер сабт шуданд.",temporary:"Пайвандҳо танҳо дар ҳамин саҳифа тағйир ёфтанд; захира дастнорас аст.",full:"То панҷ пайванд интихоб кардан мумкин аст.",list:"Пайвандҳои интихобкардаи шумо",added:"Интихоб шудааст",removed:"Интихоб нашудааст"}
};
export function mountShortcuts(doc=document,win=window){
 const panel=doc.querySelector("#vp-shortcuts"),nav=doc.querySelector(".vp-apps");if(!panel||!nav)return null;
 const earlier=panel.querySelector("[data-pin-earlier]"),later=panel.querySelector("[data-pin-later]");
 const heading=panel.querySelector("h3"),label=panel.querySelector("label"),select=panel.querySelector("select"),add=panel.querySelector("[data-pin-add]"),remove=panel.querySelector("[data-pin-remove]"),clear=panel.querySelector("[data-pin-clear]"),list=panel.querySelector("[data-pin-list]"),empty=panel.querySelector("[data-pin-empty]"),status=panel.querySelector("[data-pin-status]");
 if([heading,label,select,add,remove,clear,list,empty,status,earlier,later].some(x=>!x))return null;
 let storage=null;try{storage=win.localStorage}catch{}
 let selected=readShortcuts(storage);
 const lang=()=>doc.documentElement.lang==="tj"?"tg":doc.documentElement.lang;
 const c=()=>Object.hasOwn(copy,lang())?copy[lang()]:copy.en;
 const moveCopy={en:["Move earlier","Move later"],ru:["Переместить выше","Переместить ниже"],tg:["Ба аввал наздиктар","Ба охир наздиктар"]};
 function items(){
  const links=[...nav.querySelectorAll("a[data-vp-app]")];
  return SHORTCUT_IDS.flatMap(id=>{const source=links.find(a=>a.dataset.vpApp===id);return source?[{id,href:source.href,title:source.querySelector("strong")?.textContent||id}]:[]})
 }
 function render(){
  const words=c(),previous=select.value,links=items(),focused=doc.activeElement,focusedId=list.contains(focused)?focused.dataset.pinId:null;
  heading.textContent=words.heading;label.textContent=words.label;add.textContent=words.add;remove.textContent=words.remove;clear.textContent=words.clear;
  [earlier.textContent,later.textContent]=moveCopy[lang()]||moveCopy.en;
  empty.textContent=words.empty;empty.hidden=selected.some(id=>links.some(item=>item.id===id));list.setAttribute("aria-label",words.list);
  select.replaceChildren(...links.map(item=>{const o=doc.createElement("option");o.value=item.id;o.textContent=item.title+(selected.includes(item.id)?" — "+words.added:"");return o}));
  if(links.some(x=>x.id===previous))select.value=previous;
  list.replaceChildren(...selected.flatMap(id=>{const item=links.find(x=>x.id===id);if(!item)return [];const a=doc.createElement("a");a.href=item.href;a.textContent=item.title;a.dataset.pinId=id;return [a]}));
  select.disabled=false;add.disabled=selected.includes(select.value)||selected.length>=SHORTCUT_LIMIT;remove.disabled=!selected.includes(select.value);clear.disabled=!selected.length;
  const index=selected.indexOf(select.value);earlier.disabled=index<=0;later.disabled=index<0||index>=selected.length-1;
  if(focusedId){const replacement=[...list.querySelectorAll("a")].find(a=>a.dataset.pinId===focusedId);(replacement||select).focus({preventScroll:true})}
 }
 function save(next){selected=next;render();status.textContent=persistShortcuts(storage,selected)?c().saved:c().temporary}
 select.addEventListener("change",render);
 add.addEventListener("click",()=>{if(selected.length>=SHORTCUT_LIMIT){status.textContent=c().full;return}save(updateShortcuts(selected,select.value,"add"));select.focus()});
 remove.addEventListener("click",()=>{save(updateShortcuts(selected,select.value,"remove"));select.focus()});
 clear.addEventListener("click",()=>{save([]);select.focus()});
 for(const [button,action] of [[earlier,"earlier"],[later,"later"]])button.addEventListener("click",()=>{if(button.disabled)return;save(updateShortcuts(selected,select.value,action));select.focus()});
 win.addEventListener("veyrost:languagechange",()=>{status.textContent="";render()});
 win.addEventListener("storage",e=>{if(isPreferenceStorageEvent(e,storage)&&(e.key===null||e.key===SHORTCUT_KEY)){selected=readShortcuts(storage);render()}});
 win.addEventListener("pageshow",e=>{if(e.persisted){selected=readShortcuts(storage);render()}});
 render();return {render};
}
