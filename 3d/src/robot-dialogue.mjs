// Shared time-coded robot dialogue and performance director for standalone 3D and Spatial Lab.
const SCRIPT = Object.freeze([
  ["arrival",0,"VEHICLE_APPROACH","assistant","alert","vehicle","signal","turn",null,true],
  ["doors",3.4,"SIDE_DOORS_OPEN","technician","ready","vehicle","check","nod",null,true],
  ["bay-check",5.3,"TECHNICIANS_EXIT","assistant","confident","panel","scan","acknowledge",null,false],
  ["panel-found",7.4,"WALK_TO_SERVICE_PANEL","technician","focused","panel","point","track",null,true],
  ["menu-release",10.8,"INDIVIDUAL_WIRE_CONNECTIONS","assistant","careful","menu","brace","steady",null,true],
  ["mount-stable",12.4,"INDIVIDUAL_WIRE_CONNECTIONS","technician","focused","menu","secure","acknowledge",null,false],
  ["wire-1",14.2,"INDIVIDUAL_WIRE_CONNECTIONS","technician","focused","wire","probe","connect",0,true],
  ["wire-2",16,"INDIVIDUAL_WIRE_CONNECTIONS","assistant","careful","wire","connect","verify",1,false],
  ["wire-3",17.8,"INDIVIDUAL_WIRE_CONNECTIONS","technician","focused","wire","probe","connect",2,true],
  ["wire-4",19.6,"INDIVIDUAL_WIRE_CONNECTIONS","assistant","careful","wire","connect","verify",3,false],
  ["wire-5",21.4,"INDIVIDUAL_WIRE_CONNECTIONS","technician","focused","wire","probe","connect",4,true],
  ["wire-6",23.2,"INDIVIDUAL_WIRE_CONNECTIONS","assistant","careful","wire","connect","verify",5,false],
  ["wire-7",25,"INDIVIDUAL_WIRE_CONNECTIONS","technician","satisfied","wire","probe","connect",6,true],
  ["menu-restored",31.2,"MENU_REINSTALL","technician","satisfied","menu","reinstall","inspect",null,true],
  ["final-check",35.7,"RETURN_TO_VEHICLE","assistant","relieved","panel","confirm","nod",null,true],
  ["return",40.4,"BOARDING_AND_DOORS_CLOSE","technician","calm","vehicle","return","turn",null,false],
  ["departure",44.2,"VEHICLE_DEPARTURE","assistant","complete","vehicle","wave","wave",null,true]
].map(([id,at,stage,actor,emotion,focus,gesture,listenerGesture,wireIndex,speak],index,list)=>Object.freeze({
  id,at,stage,actor,emotion,focus,gesture,listenerGesture,wireIndex:wireIndex??null,speak:speak!==false,index,nextAt:list[index+1]?.[1]??46
})));
const TEXT = Object.freeze({
 en: Object.freeze([
  "Service unit inbound. Clear the bay.","Doors open. Tools are secure.","Work area clear. Moving in.","Panel located. Starting checks.","Hold MENU. Releasing the clips.","Mount stable. Checking each line.","Probe ready. Checking contact one.","One is clean. Feed lead two.","Two is stable. Checking three.","Three is seated. Confirm signal.","Four verified. Checking five.","Five is live. One contact remains.","Final contact checked. Signal is stable.","All seven verified. Reinstalling MENU.","MENU seated. Running the final check.","Interface stable. Returning to the vehicle.","Service complete. Back to standby."
 ]),
 ru: Object.freeze([
  "Сервисный модуль прибыл. Освобождаем зону.","Двери открыты. Инструменты закреплены.","Зона свободна. Заходим вместе.","Панель найдена. Начинаю проверку.","Удерживай MENU. Снимаю фиксаторы.","Крепление стабильно. Проверяем линии.","Зонд готов. Проверяю первый контакт.","Первый чистый. Подай второй провод.","Второй стабилен. Проверяю третий.","Третий установлен. Подтверди сигнал.","Четвёртый проверен. Перехожу к пятому.","Пятый активен. Остался один контакт.","Последний контакт проверен. Сигнал стабилен.","Все семь проверены. Устанавливаю MENU.","MENU установлен. Финальная проверка.","Интерфейс стабилен. Возвращаемся к машине.","Обслуживание завершено. Режим ожидания."
 ]),
 tj: Object.freeze([
  "Мошини хизматрасонӣ омад. Ҷойро холӣ мекунем.","Дарҳо кушодаанд. Асбобҳо омодаанд.","Ҷойи кор озод аст. Якҷоя медароем.","Панел ёфт шуд. Санҷишро оғоз мекунам.","MENU-ро нигоҳ дор. Қулфҳоро мекушоям.","Поя устувор аст. Симҳоро месанҷем.","Зонд омода. Контакти якумро месанҷам.","Якум тоза аст. Сими дуюмро диҳ.","Дуюм устувор. Сеюмро месанҷам.","Сеюм ҷойгир шуд. Сигналро тасдиқ кун.","Чорум санҷида шуд. Панҷумро месанҷам.","Панҷум фаъол аст. Якто монд.","Контакти охирин санҷида шуд. Сигнал устувор аст.","Ҳамаи ҳафт санҷида шуданд. MENU-ро мегузорам.","MENU ҷойгир шуд. Санҷиши ниҳоӣ.","Интерфейс устувор аст. Ба мошин бармегардем.","Хизматрасонӣ анҷом ёфт. Интизор мешавем."
 ])
});
const LANGUAGES=Object.freeze(["en","ru","tj"]);
const languageOf=language=>LANGUAGES.includes(language)?language:"en";
const speechOf=language=>language==="tj"?"tg-TJ":language==="ru"?"ru-RU":"en-US";
export function getDialogueActionAt(time){
 if(typeof time!=="number"||!Number.isFinite(time)||time<0)return null;
 const bounded=Math.min(46,time);
 let selected=SCRIPT[0];
 for(const cue of SCRIPT){if(cue.at>bounded)break;selected=cue;}
 return selected;
}
export function getDialogueCueAtTime(time,language="en"){
 const action=getDialogueActionAt(time);if(!action)return null;
 const selected=languageOf(language);
 const position=action.focus==="vehicle"?[-2.8,1.3,2.2]:action.focus==="menu"?[1,1.3,-2]:action.focus==="wire"?[-.48+(action.wireIndex??0)*.16,1.35,-2.35]:[-1.2,1.3,-2];
 return Object.freeze({...action,text:TEXT[selected][action.index],language:selected,speechLanguage:speechOf(selected),position:Object.freeze(position)});
}
export function getDialogueScript(language="en"){
 const selected=languageOf(language);
 return Object.freeze(SCRIPT.map(action=>getDialogueCueAtTime(action.at,selected)));
}
export function getActiveDialogueCue(snapshot,language="en"){
 if(!snapshot||!Number.isFinite(snapshot.time))return null;
 if(snapshot.running!==true&&snapshot.time<=0)return null;
 return getDialogueCueAtTime(snapshot.time,language);
}
export function createDialogueDirector(onCue=()=>{}){
 if(typeof onCue!=="function")throw new TypeError("onCue must be a function");
 let lastId=null,lastTime=null,lastCue=null;
 return Object.freeze({
  observe(snapshot,language="en"){
   if(!snapshot||snapshot.running!==true||!Number.isFinite(snapshot.time))return null;
   if(lastTime!==null&&snapshot.time<lastTime-1e-6)lastId=null;
   lastTime=snapshot.time;
   const cue=getDialogueCueAtTime(snapshot.time,language);
   if(!cue||cue.id===lastId)return null;
   lastId=cue.id;lastCue=cue;onCue(cue);return cue;
  },
  reset(){lastId=null;lastTime=null;lastCue=null;},
  snapshot(){return Object.freeze({id:lastCue?.id??null,stage:lastCue?.stage??null,actor:lastCue?.actor??null,emotion:lastCue?.emotion??"neutral",time:lastCue?.at??null});}
 });
}
