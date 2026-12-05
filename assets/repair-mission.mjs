// Local repair mission; cable states are visual simulation, not hardware telemetry.
export const REPAIR_STAGES=Object.freeze(["diagnose","dispatch","approach","repair","verify","depart","complete"]);
const copy={
 en:{title:"VEYROST · SERVICE UNIT",hint:"Local interface repair",skip:"Restore now",wires:"Cable connections (simulation)",stages:["Inspect the damaged control","Dispatch service vehicle","Deploy two technicians","Recover control and reconnect cables","Check alignment and navigation","Return technicians to vehicle","Menu restored"],roles:["01 · Recovery","02 · Wiring"]},
 ru:{title:"VEYROST · СЕРВИСНАЯ БРИГАДА",hint:"Локальное восстановление интерфейса",skip:"Восстановить сейчас",wires:"Подключение кабелей (симуляция)",stages:["Диагностика повреждения","Выезд сервисной машины","Выход двух техников","Возврат кнопки и соединение кабелей","Проверка позиции и навигации","Возвращение техников в машину","Меню восстановлено"],roles:["01 · Возврат","02 · Кабели"]},
 tj:{title:"VEYROST · ХАДАМОТИ ТЕХНИКӢ",hint:"Барқарорсозии маҳаллии интерфейс",skip:"Ҳозир барқарор кардан",wires:"Пайвасти симҳо (симулятсия)",stages:["Ташхиси тугмаи ҷудошуда","Фиристодани мошини хизматрасонӣ","Баромадани ду техник","Баргардонидани тугма ва пайвасти симҳо","Санҷиши мавқеъ ва навигатсия","Бозгашти техникҳо ба мошин","Меню барқарор шуд"],roles:["01 · Барқарорсозӣ","02 · Пайвасти симҳо"]}
};
export function repairDelay(ms,signal,clock=globalThis){
 return new Promise((resolve,reject)=>{
  const cancel=()=>{clock.clearTimeout(timer);signal?.removeEventListener("abort",cancel);reject(new Error("Repair interrupted"));};
  if(signal?.aborted){reject(new Error("Repair interrupted"));return;}
  const timer=clock.setTimeout(()=>{signal?.removeEventListener("abort",cancel);resolve();},Math.max(0,Number(ms)||0));
  signal?.addEventListener("abort",cancel,{once:true});
 });
}
export function clampPoint(x,min,max){return Math.max(min,Math.min(Math.max(min,max),x));}
export function verifyRestoredMenu(menu,nav,width){
 const r=menu?.getBoundingClientRect?.();
 return Boolean(menu&&nav&&r&&r.width>0&&r.height>0&&r.left>=-1&&r.right<=width+1&&menu.dataset.detached==="false"&&menu.getAttribute("aria-disabled")==="false"&&menu.getAttribute("aria-controls")===nav.id&&menu.tabIndex===0);
}
export function createRepairMission(doc,locale,onSkip){
 const c=copy[locale==="tg"?"tj":locale]||copy.en,el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 const panel=el("aside","vr-repair-console");panel.setAttribute("aria-label",c.title);
 const title=el("strong","vr-repair-title",c.title),hint=el("small","vr-repair-hint",c.hint);
 const stage=el("p","vr-repair-stage");stage.setAttribute("role","status");stage.setAttribute("aria-live","polite");
 const progress=el("progress","vr-repair-progress");progress.max=REPAIR_STAGES.length;progress.value=0;progress.setAttribute("aria-label",c.hint);
 const roles=el("div","vr-repair-roles");for(const role of c.roles)roles.append(el("span","",role));
 const wireLabel=el("div","vr-repair-wire-label");wireLabel.textContent=c.wires+" · 0/7";
 const wires=el("div","vr-repair-wire-grid");wires.setAttribute("aria-hidden","true");const lamps=[];
 for(let i=0;i<7;i++){const lamp=el("span","",String(i+1));wires.append(lamp);lamps.push(lamp);}
 const skip=el("button","vr-repair-skip",c.skip);skip.type="button";skip.addEventListener("click",onSkip);
 panel.append(title,hint,stage,progress,roles,wireLabel,wires,skip);
 let index=-1,count=0;
 return {panel,skip,stage(name){const n=REPAIR_STAGES.indexOf(name);if(n<0||n<index)return;index=n;panel.dataset.stage=name;stage.textContent=String(n+1).padStart(2,"0")+" / "+String(REPAIR_STAGES.length).padStart(2,"0")+" · "+c.stages[n];progress.value=n+1;},connect(n){count=Math.max(count,Math.min(7,n));lamps.forEach((lamp,i)=>lamp.classList.toggle("is-connected",i<count));wireLabel.textContent=c.wires+" · "+count+"/7";},close(){panel.remove();}};
}
