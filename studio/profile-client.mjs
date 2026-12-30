export function profileClient(){
 'use strict';
 const $=id=>document.getElementById(id),language=$('language'),privateMode=location.pathname==='/profile';
 language.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const t=(en,ru,tg)=>({en,ru,tg}[language.value]||en);
 const el=(tag,text,props={})=>Object.assign(document.createElement(tag),{textContent:text,...props});
 const target=location.pathname.startsWith('/developers/')?location.pathname.slice(12):null;
 let state=null,results=[],query='',after='',epoch=0,serial=0,visible=true,busy=false,controller=new AbortController();
 function clear(){state=null;results=[];query=after='';for(const n of document.querySelectorAll('input,textarea'))n.value='';$('content').replaceChildren()}
 window.addEventListener('pagehide',()=>{visible=false;epoch++;serial++;busy=false;controller.abort();clear()});
 window.addEventListener('pageshow',event=>{if(event.persisted){visible=true;controller=new AbortController();void task(load)}});
 async function api(input){
  const start=epoch,abort=new AbortController(),stop=()=>abort.abort(),pageSignal=controller.signal,timer=setTimeout(stop,12000);
  pageSignal.addEventListener('abort',stop,{once:true});let reader;
  try{
   const url=privateMode?'/api/profile':target?'/api/developers/'+target:'/api/developers?'+new URLSearchParams({query,after});
   const response=await fetch(url,{method:privateMode?'POST':'GET',credentials:privateMode?'same-origin':'omit',cache:'no-store',redirect:'error',
    ...(privateMode?{headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{}),signal:abort.signal});
   if(!visible||epoch!==start||abort.signal.aborted)throw Error('STALE');
   if(!response.ok)throw Error(response.status===401||response.status===403?'ACCESS_DENIED':response.status===404?'NOT_FOUND':response.status===409?'CONFLICT':response.status===429?'CAPACITY':response.status===400?'INVALID_ARGUMENTS':'UNAVAILABLE');
   if(!response.body||!response.headers.get('content-type')?.startsWith('application/json'))throw Error('UNAVAILABLE');
   reader=response.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,chunks=0,text='';
   for(;;){
    const part=await reader.read();if(!visible||epoch!==start||abort.signal.aborted)throw Error('STALE');if(part.done)break;
    size+=part.value.byteLength;if(size>65536||++chunks>1024)throw Error('UNAVAILABLE');
    text+=decoder.decode(part.value,{stream:true});
   }
   return JSON.parse(text+decoder.decode());
  }finally{clearTimeout(timer);pageSignal.removeEventListener('abort',stop);try{void reader?.cancel().catch(()=>{})}catch{}try{reader?.releaseLock()}catch{}}
 }
 async function task(fn){
  if(busy||!visible)return;
  const current=epoch,taskId=++serial;busy=true;$('status').textContent=t('Working…','Выполняется…','Иҷро мешавад…');
  document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=true);
  try{await fn();if(visible&&current===epoch&&taskId===serial)$('status').textContent=t('Up to date.','Обновлено.','Нав карда шуд.')}
  catch(error){
   if(!visible||current!==epoch||taskId!==serial)return;
   if(['ACCESS_DENIED','NOT_FOUND'].includes(error.message))clear();
   $('status').textContent={
    ACCESS_DENIED:t('Access denied. Use a current Account session with recent MFA.','Доступ запрещён. Нужна текущая сессия Account с недавней MFA.','Дастрасӣ рад шуд. Сессияи ҷории Account бо MFA-и нав лозим аст.'),
    NOT_FOUND:t('This profile is unavailable.','Этот профиль недоступен.','Ин профил дастнорас аст.'),
    CONFLICT:t('The profile or username changed. Your form remains; refresh and review before retrying.','Профиль или имя изменились. Форма осталась; обновите и проверьте перед повтором.','Профил ё ном тағйир ёфт. Майдонҳо мемонанд; пеш аз такрор нав карда санҷед.'),
    INVALID_ARGUMENTS:t('Check the fields and confirmation phrase.','Проверьте поля и фразу подтверждения.','Майдонҳо ва ибораи тасдиқро санҷед.'),
    CAPACITY:t('Request or storage limit reached. A published profile can still be withdrawn.','Достигнут лимит запросов или хранения. Опубликованный профиль можно скрыть.','Ҳадди дархост ё нигоҳдорӣ расид. Профили нашршударо ҳанӯз пинҳон кардан мумкин аст.')
   }[error.message]||t('The operation could not be confirmed. Refresh before retrying.','Не удалось подтвердить операцию. Обновите перед повтором.','Амал тасдиқ нашуд. Пеш аз такрор нав кунед.');
  }finally{
   if(current!==epoch||taskId!==serial)return;
   busy=false;if(visible){document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=false);applyPublicationGuard()}
  }
 }
 const button=(label,fn)=>{const b=el('button',label,{type:'button'});b.addEventListener('click',()=>void task(fn));return b};
 function form(title,fields,submit,label){
  const f=el('form',''),box=el('fieldset','');box.append(el('legend',title));
  for(const [name,title,value,max,multi,required] of fields){
   const wrap=el('label',title+' '),input=el(multi?'textarea':'input','',{name,value:value||'',maxLength:max,required:!!required,autocomplete:'off'});
   input.setAttribute('aria-label',title);
   if(name==='username'){input.pattern='[a-z][a-z0-9-]{1,30}[a-z0-9]';input.minLength=3;input.spellcheck=false}
   wrap.append(input);box.append(wrap);
  }
  box.append(el('button',label||t('Save private draft','Сохранить закрытый черновик','Захираи пешнависи хусусӣ'),{type:'submit'}));f.append(box);
  f.addEventListener('submit',event=>{event.preventDefault();const values=Object.fromEntries(new FormData(f));void task(()=>submit(values))});
  return f;
 }
 async function load(){
  const start=epoch,data=await api(privateMode?{action:'get'}:null);
  if(!visible||start!==epoch)return;
  if(privateMode||target)state=data;else results=data.profiles;
  render();
 }
 async function write(value){
  const start=epoch,data=await api(value);
  if(!visible||start!==epoch)return;
  state=data;render();
 }
 function profileCard(profile){
  const card=el('article','');
  card.append(el('h2',profile.displayName),el('p','@'+profile.username),el('pre',profile.biography));
  return card;
 }
 function applyPublicationGuard(){
  const button=$('publish-submit'),editor=$('draft-form');
  if(button)button.disabled=busy||state?.publishingEnabled!==true||editor?.dataset.dirty==='true';
 }
 function render(){
  if(!visible)return;
  const area=$('content');area.replaceChildren();
  if(!privateMode){
   if(target){if(state?.profile)area.append(profileCard(state.profile));return}
   const search=form(t('Find a developer','Найти разработчика','Ҷустуҷӯи таҳиягар'),[
    ['query',t('Username or public name','Имя пользователя или публичное имя','Номи корбар ё номи оммавӣ'),query,80,false,false]
   ],async values=>{query=values.query;after='';await load()},t('Search','Найти','Ҷустуҷӯ'));
   area.append(search);
   for(const profile of results.slice(0,10)){
    const card=profileCard(profile),link=el('a',t('Open profile','Открыть профиль','Кушодани профил'),{href:'/developers/'+profile.username});card.append(link);area.append(card);
   }
   if(!results.length)area.append(el('p',t('No published profiles match.','Нет подходящих опубликованных профилей.','Профили нашршудаи мувофиқ нест.')));
   if(after)area.append(button(t('First page','Первая страница','Саҳифаи аввал'),async()=>{after='';await load()}));
   if(results.length>10)area.append(button(t('Next page','Следующая страница','Саҳифаи баъдӣ'),async()=>{after=results[9].username;await load()}));
   return;
  }
  if(!state)return;
  const p=state.profile;
  if(!p){
   area.append(form(t('Create private profile','Создать закрытый профиль','Сохтани профили хусусӣ'),[
    ['username',t('Permanent username (3–32 lowercase letters, digits or hyphens)','Постоянное имя (3–32 строчных буквы, цифры или дефисы)','Номи доимӣ (3–32 ҳарфи хурд, рақам ё дефис)'),'',32,false,true],
    ['displayName',t('Display name','Отображаемое имя','Номи намоишӣ'),'',80,false,true],
    ['biography',t('Biography','О себе','Тарҷумаи ҳол'),'',512,true,false]
   ],values=>write({action:'create',...values}),t('Create private profile','Создать закрытый профиль','Сохтани профили хусусӣ')));
   area.append(el('p',t('The username is permanent and reserved even when private. No profile is published by this action.','Имя постоянно и зарезервировано даже для закрытого профиля. Создание не публикует профиль.','Ном доимӣ аст ва ҳатто дар ҳолати хусусӣ нигоҳ дошта мешавад. Сохтан профилро нашр намекунад.')));
   return;
  }
  area.append(el('h2','@'+p.username),el('p',p.published?t('A saved snapshot is public. Draft edits stay private until you publish again.','Сохранённая версия публична. Изменения черновика закрыты до повторной публикации.','Нусхаи захирашуда оммавӣ аст. Тағйири пешнавис то нашри такрорӣ хусусӣ мемонад.'):t('This profile is private.','Этот профиль закрыт.','Ин профил хусусӣ аст.')));
  const edit=form(t('Edit private draft','Изменить закрытый черновик','Иваз кардани пешнависи хусусӣ'),[
   ['displayName',t('Display name','Отображаемое имя','Номи намоишӣ'),p.displayName,80,false,true],
   ['biography',t('Biography','О себе','Тарҷумаи ҳол'),p.biography,512,true,false]
  ],values=>write({action:'save',revision:p.revision,expectedUsername:p.username,...values}));
  edit.id='draft-form';edit.dataset.dirty='false';edit.addEventListener('input',()=>{edit.dataset.dirty='true';applyPublicationGuard()});area.append(edit);
  const preview=el('section','');preview.id='publication-preview';
  preview.append(el('h3',t('Saved publication preview','Предпросмотр сохранённой публикации','Пешнамоиши нашри захирашуда')),profileCard({username:p.username,displayName:p.displayName,biography:p.biography}));
  preview.append(el('p',t('Publish exposes only this saved username, display name and biography to anyone. Readers may copy them; withdrawal cannot recall copies. Account identifiers, email, security, organizations and private activity are not added. Save draft changes before publishing.','Публикация открывает всем только сохранённые имя пользователя, имя и описание. Читатели могут их скопировать; скрытие не удалит копии. Данные Account, почта, безопасность, организации и закрытая активность не добавляются. Сначала сохраните черновик.','Нашр танҳо номи корбар, номи намоишӣ ва тарҷумаи ҳоли захирашударо ба ҳама мекушояд. Хонандагон метавонанд нусха гиранд; пинҳон кардан нусхаҳоро бознамегардонад. Шиносаи Account, почта, амният, ташкилотҳо ва фаъолияти хусусӣ илова намешаванд. Аввал пешнависро захира кунед.')));
  const publication=form(t('Publish saved profile','Опубликовать сохранённый профиль','Нашри профили захирашуда'),[
   ['confirmation',t('Type exactly: ','Введите точно: ','Айнан ворид кунед: ')+'PUBLISH '+p.username,'',40,false,true]
  ],values=>write({action:'publish',revision:p.revision,...values}),t('Publish saved profile','Опубликовать сохранённый профиль','Нашри профили захирашуда'));
  publication.querySelector('button').id='publish-submit';preview.append(publication);area.append(preview);
  if(!state.publishingEnabled)area.append(el('p',t('Publication is unavailable until a separate operator release.','Публикация недоступна до отдельного выпуска оператором.','Нашр то иҷозати ҷудогонаи оператор дастнорас аст.')));
  if(p.published){
   const live=el('section','');live.append(el('h3',t('Currently public snapshot','Текущая публичная версия','Нусхаи оммавии ҷорӣ')),profileCard(p.publicProfile));
   live.append(el('a',t('Open public profile','Открыть публичный профиль','Кушодани профили оммавӣ'),{href:'/developers/'+p.username}));
   live.append(button(t('Withdraw profile','Скрыть профиль','Пинҳон кардани профил'),()=>write({action:'withdraw',revision:p.revision,expectedUsername:p.username})));area.append(live);
  }
  area.append(el('h3',t('Private audit history','Закрытая история аудита','Таърихи хусусии аудит')));
  const events=el('ol',''),names={create:t('Created privately','Создан закрытым','Хусусӣ сохта шуд'),save:t('Draft saved','Черновик сохранён','Пешнавис захира шуд'),publish:t('Saved profile published','Сохранённый профиль опубликован','Профили захирашуда нашр шуд'),withdraw:t('Publication withdrawn','Публикация скрыта','Нашр пинҳон шуд')};
  for(const event of state.events)events.append(el('li',event.revision+' · '+names[event.action]+' · '+new Date(event.at).toLocaleString()));area.append(events);applyPublicationGuard();
 }
 function translate(){
  document.documentElement.lang=language.value;
  $('heading').textContent=privateMode?t('Your developer profile','Ваш профиль разработчика','Профили таҳиягари шумо'):t('Developer profiles','Профили разработчиков','Профилҳои таҳиягарон');
  $('scope').textContent=privateMode?t('Manage your private draft and consent to its publication. Recent Account MFA is required.','Управляйте закрытым черновиком и согласием на публикацию. Нужна недавняя MFA Account.','Пешнависи хусусӣ ва ризоияти нашрро идора кунед. MFA-и нави Account лозим аст.'):t('Only explicitly published profile snapshots are listed.','Здесь только явно опубликованные версии профилей.','Танҳо нусхаҳои бо ризоият нашршуда нишон дода мешаванд.');
  $('refresh').textContent=t('Refresh','Обновить','Нав кардан');render();
 }
 language.addEventListener('change',()=>{
  if(!visible||busy)return;
  // Translate the open form without interpreting the action as a save/discard.
  // This synchronous handoff never stores values, reads a different identity,
  // changes the saved preview, or carries typed publication consent forward.
  const editForm=()=>privateMode&&$('content').querySelector('input[name="displayName"]')?.form;
  const before=editForm(),fields=['username','displayName','biography'];
  const typed=before?fields.filter(name=>before.elements.namedItem(name)).map(name=>[name,before.elements.namedItem(name).value]):[];
  const dirty=before?.dataset?.dirty==='true'||(!!state?.profile&&typed.some(([name,value])=>value!==(state.profile[name]??'')));
  epoch++;translate();
  const after=editForm();
  if(after){for(const [name,value] of typed)after.elements.namedItem(name).value=value;
   if(dirty&&after.id==='draft-form')after.dataset.dirty='true';applyPublicationGuard()}
 });
 $('refresh').addEventListener('click',()=>void task(load));
 translate();void task(load);
}
