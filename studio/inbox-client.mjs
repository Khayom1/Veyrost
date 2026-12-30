export function inboxClient(){
 'use strict';
 const copy={
 en:{title:'Private activity inbox',description:'Current discussion and project activity from your organizations. Refresh manually; no email, push or background delivery.',
  refresh:'Refresh',working:'Working…',ready:'Up to date.',denied:'Access is unavailable. Refresh after signing in.',conflict:'The signed-in account changed. Refresh before marking activity read.',
  unavailable:'The operation could not be confirmed. Refresh before retrying.',capacity:'The private resource limit was reached. Existing read states can still advance.',
  organizations:'Choose organization',filters:'Filter activity',search:'Search current titles and channel names',type:'Activity type',all:'All activity',discussion:'Discussions',project:'Projects',
  unreadOnly:'Unread only',apply:'Apply filters',empty:'No matching accessible activity.',noOrganizations:'No active organizations are available.',
  unread:'Unread activity across accessible sources',read:'Read',notRead:'Unread',mark:'Mark this and earlier source activity read',
  more:'Next page',first:'Newest activity',moduleDiscussion:'Open Discussions',moduleProject:'Open Projects',
  limits:'Read status is private to this account. A mark also reads earlier activity in the same channel or project. Author hiding applies before counts and search. Only current metadata is shown; these links open the general module. History is retained; first acknowledgements and latest read watermarks are recorded, not every intermediate read.',
  post:'Message posted',reply:'Thread reply',create:'Project created',settings:'Project settings changed',label:'Project label changed',milestone:'Project milestone changed',
  create_issue:'Issue created',edit_issue:'Issue updated',comment:'Issue comment added',edit_comment:'Issue comment edited'},
 ru:{title:'Личная лента активности',description:'Текущая активность обсуждений и проектов ваших организаций. Обновляйте вручную; без писем, push и фоновой доставки.',
  refresh:'Обновить',working:'Выполняется…',ready:'Обновлено.',denied:'Доступ недоступен. Войдите и обновите.',conflict:'Аккаунт входа изменился. Обновите перед отметкой прочтения.',
  unavailable:'Результат не подтверждён. Обновите перед повтором.',capacity:'Достигнут лимит приватных ресурсов. Существующие отметки прочтения можно продвигать.',
  organizations:'Выберите организацию',filters:'Фильтр активности',search:'Поиск по текущим заголовкам и названиям каналов',type:'Тип активности',all:'Вся активность',discussion:'Обсуждения',project:'Проекты',
  unreadOnly:'Только непрочитанное',apply:'Применить фильтры',empty:'Доступной активности по фильтрам нет.',noOrganizations:'Нет активных организаций.',
  unread:'Непрочитанная активность из доступных источников',read:'Прочитано',notRead:'Не прочитано',mark:'Прочитать эту и более раннюю активность источника',
  more:'Следующая страница',first:'Новая активность',moduleDiscussion:'Открыть обсуждения',moduleProject:'Открыть проекты',
  limits:'Отметки приватны для этого аккаунта. Отметка также читает более раннюю активность канала или проекта. Скрытие авторов применяется до подсчёта и поиска. Показаны текущие данные; ссылки открывают общий раздел. История сохраняется: записываются первая отметка и последняя граница прочтения, а не все промежуточные чтения.',
  post:'Сообщение добавлено',reply:'Ответ в ветке',create:'Проект создан',settings:'Настройки проекта изменены',label:'Метка проекта изменена',milestone:'Этап проекта изменён',
  create_issue:'Задача создана',edit_issue:'Задача обновлена',comment:'Комментарий к задаче добавлен',edit_comment:'Комментарий к задаче изменён'},
 tg:{title:'Паёмдони хусусии фаъолият',description:'Фаъолияти ҷории муҳокимаҳо ва лоиҳаҳои ташкилотҳои шумо. Дастӣ нав кунед; бе почтаи электронӣ, push ё ирсоли пасзамина.',
  refresh:'Нав кардан',working:'Иҷро мешавад…',ready:'Нав карда шуд.',denied:'Дастрасӣ нест. Ворид шуда, нав кунед.',conflict:'Ҳисоби воридшуда иваз шуд. Пеш аз қайди хондан нав кунед.',
  unavailable:'Натиҷа тасдиқ нашуд. Пеш аз такрор нав кунед.',capacity:'Маҳдудияти захираҳои хусусӣ расид. Қайдҳои мавҷудаи хонданро пеш бурдан мумкин аст.',
  organizations:'Ташкилотро интихоб кунед',filters:'Филтри фаъолият',search:'Ҷустуҷӯи сарлавҳаҳо ва номҳои ҷории каналҳо',type:'Навъи фаъолият',all:'Ҳамаи фаъолият',discussion:'Муҳокимаҳо',project:'Лоиҳаҳо',
  unreadOnly:'Танҳо нохонда',apply:'Истифодаи филтрҳо',empty:'Фаъолияти дастрас бо ин филтрҳо нест.',noOrganizations:'Ташкилоти фаъол дастрас нест.',
  unread:'Фаъолияти нохонда аз манбаъҳои дастрас',read:'Хонда шуд',notRead:'Нохонда',mark:'Ин ва фаъолияти қаблии манбаъро хондашуда қайд кунед',
  more:'Саҳифаи навбатӣ',first:'Фаъолияти навтарин',moduleDiscussion:'Кушодани муҳокимаҳо',moduleProject:'Кушодани лоиҳаҳо',
  limits:'Қайди хондан танҳо барои ин ҳисоб хусусӣ аст. Қайд фаъолияти пешинаи ҳамин канал ё лоиҳаро низ фаро мегирад. Пинҳон кардани муаллиф пеш аз ҳисоб ва ҷустуҷӯ татбиқ мешавад. Маълумоти ҷорӣ нишон дода мешавад; пайвандҳо бахши умумиро мекушоянд. Таърих нигоҳ дошта мешавад: қайди аввал ва ҳадди охирини хондан сабт мешаванд, на ҳар хониши мобайнӣ.',
  post:'Паём илова шуд',reply:'Ҷавоби ришта',create:'Лоиҳа сохта шуд',settings:'Танзимоти лоиҳа иваз шуд',label:'Тамғаи лоиҳа иваз шуд',milestone:'Марҳилаи лоиҳа иваз шуд',
  create_issue:'Масъала сохта шуд',edit_issue:'Масъала нав шуд',comment:'Шарҳи масъала илова шуд',edit_comment:'Шарҳи масъала иваз шуд'}
 };
 const $=id=>document.getElementById(id);
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
 const requestedLanguage=()=>/^#lang=(en|ru|tg)$/.exec(location.hash)?.[1];
 let lang=requestedLanguage()||'en',epoch=0,visible=true,busy=false,controller=null;
 const state={subject:null,org:null,organizations:[],items:[],next:null,cursor:null,kind:'all',query:'',unreadOnly:false};
 const t=key=>copy[lang][key]||key;
 const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node};
 const button=(text,handler)=>{const b=el('button',text);b.type='button';b.addEventListener('click',handler);return b};
 const current=token=>visible&&token===epoch;
 const stale=()=>{const e=Error('Stale page');e.stale=true;return e};
 function wipe(){
  epoch++;controller?.abort();controller=null;busy=false;state.subject=null;state.org=null;state.organizations=[];state.items=[];state.next=null;state.cursor=null;state.kind='all';state.query='';state.unreadOnly=false;
  for(const id of ['organizations','filters','items','pagination','summary'])$(id).replaceChildren();
  $('status').textContent='';$('refresh').disabled=false;
 }
 function labels(){
  document.documentElement.lang=$('language').value=lang;document.title=t('title')+' · VEYROST Studio';
  $('heading').textContent=t('title');$('description').textContent=t('description');$('refresh').textContent=t('refresh');$('limits').textContent=t('limits');
  $('organizations').setAttribute('aria-label',t('organizations'));$('filters').setAttribute('aria-label',t('filters'));
  $('items').setAttribute('aria-label',t('all'));$('pagination').setAttribute('aria-label',t('more'));
 }
 function controls(disabled){for(const node of document.querySelectorAll('button, #filters input, #filters select'))node.disabled=disabled}
 async function request(value,token){
  if(!current(token))throw stale();
  const abort=new AbortController();controller=abort;const timer=setTimeout(()=>abort.abort(),8000);
  try{
   const response=await fetch('/api/inbox',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal:abort.signal});
   if(!current(token))throw stale();
   const reader=response.body?.getReader();if(!reader)throw Error('Unavailable');
   const chunks=[];let length=0;
   while(true){
    const part=await reader.read();if(!current(token)){await reader.cancel();throw stale()}
    if(part.done)break;length+=part.value.length;if(length>65536){await reader.cancel();throw Error('Unavailable')}chunks.push(part.value);
   }
   const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   if(!response.ok){const error=Error('Request failed');error.code=data?.error;throw error}
   if(!uuid(data?.subjectId))throw Error('Invalid response');
   return data;
  }finally{clearTimeout(timer);if(controller===abort)controller=null}
 }
 async function operate(work){
  if(busy||!visible)return;
  const token=++epoch;busy=true;controls(true);$('status').textContent=t('working');
  try{await work(token);if(current(token))$('status').textContent=t('ready')}
  catch(error){
   if(current(token)&&!error.stale){
    const code=error.code;
    if(['ACCESS_DENIED','CONFLICT'].includes(code)){state.subject=null;state.org=null;state.items=[];state.query='';state.kind='all';state.unreadOnly=false;for(const id of ['organizations','filters','items','pagination','summary'])$(id).replaceChildren()}
    $('status').textContent=t(code==='ACCESS_DENIED'?'denied':code==='CONFLICT'?'conflict':code==='CAPACITY'?'capacity':'unavailable');
   }
  }finally{if(current(token)){busy=false;controls(false)}}
 }
 function assertSubject(data){if(data.subjectId!==state.subject){const e=Error('Account changed');e.code='CONFLICT';throw e}}
 function renderOrganizations(){
  const section=$('organizations');section.replaceChildren(el('h2',t('organizations')));
  if(!state.organizations.length){section.append(el('p',t('noOrganizations')));return}
  for(const org of state.organizations){
   const b=button(org.name,()=>operate(async token=>{
    state.org=org.id;state.cursor=null;state.next=null;$('items').replaceChildren();$('pagination').replaceChildren();$('summary').replaceChildren();
    renderOrganizations();renderFilters();controls(true);await load(token,null);
   }));b.setAttribute('aria-pressed',String(state.org===org.id));section.append(b);
  }
 }
 function renderFilters(){
  const section=$('filters');section.replaceChildren();if(!state.org)return;
  const form=el('form'),field=el('fieldset'),legend=el('legend',t('filters'));field.append(legend);
  const kind=el('select');kind.name='kind';kind.setAttribute('aria-label',t('type'));
  for(const value of ['all','discussion','project']){const option=el('option',t(value));option.value=value;kind.append(option)}kind.value=state.kind;
  const kindLabel=el('label',t('type'));kindLabel.append(kind);
  const query=el('input');query.name='query';query.setAttribute('aria-label',t('search'));query.type='search';query.maxLength=80;query.value=state.query;
  const queryLabel=el('label',t('search'));queryLabel.append(query);
  const unread=el('select');unread.name='unreadOnly';unread.setAttribute('aria-label',t('unreadOnly'));
  for(const [value,key] of [['false','all'],['true','unreadOnly']]){const option=el('option',t(key));option.value=value;unread.append(option)}unread.value=String(state.unreadOnly);
  const unreadLabel=el('label',t('unreadOnly'));unreadLabel.append(unread);
  const submit=el('button',t('apply'));submit.type='submit';field.append(kindLabel,queryLabel,unreadLabel,submit);form.append(field);
  form.addEventListener('submit',event=>{event.preventDefault();void operate(async token=>{
   state.kind=kind.value;state.query=query.value;state.unreadOnly=unread.value==='true';state.cursor=null;
   $('items').replaceChildren();$('pagination').replaceChildren();await load(token,null);
  })});section.append(form);
 }
 function renderItems(data){
  const items=$('items');items.replaceChildren();$('summary').textContent=t('unread')+': '+data.unreadCount;
  if(!data.items.length)items.append(el('p',t('empty')));
  const owner=state.subject,orgId=state.org;
  for(const item of data.items){
   const article=el('article',undefined,item.read?'read':'unread');article.dataset.source=item.sourceId;article.dataset.position=String(item.position);
   article.append(el('h2',item.title),el('p',t(item.action)+' · '+item.context,'metadata'),el('p',new Date(item.at).toLocaleString(lang),'metadata'),
    el('p',t(item.read?'read':'notRead')));
   if(!item.read)article.append(button(t('mark'),()=>operate(async token=>{
    const result=await request({action:'mark',orgId,kind:item.kind,sourceId:item.sourceId,position:item.position,expectedSubject:owner},token);
    assertSubject(result);await load(token,state.cursor);
   })));
   const link=el('a',t(item.kind==='discussion'?'moduleDiscussion':'moduleProject'));
   const path=item.kind==='discussion'?'/discussions':'/projects';
   // Handoff only the supported language. Keep identifiers, filters and cursor off the destination URL.
   link.href=path+(requestedLanguage()?'#lang='+lang:'');article.append(link);items.append(article);
  }
  const nav=$('pagination');nav.replaceChildren();
  if(state.cursor)nav.append(button(t('first'),()=>operate(token=>load(token,null))));
  if(data.nextCursor)nav.append(button(t('more'),()=>operate(token=>load(token,data.nextCursor))));
 }
 async function load(token,cursor){
  const orgId=state.org;if(!orgId)return;
  const data=await request({action:'list',orgId,kind:state.kind,query:state.query,unreadOnly:state.unreadOnly,cursor},token);
  if(!current(token))throw stale();assertSubject(data);
  if(data.organizationId!==orgId||!Array.isArray(data.items)||data.items.length>20||!Number.isInteger(data.unreadCount)||data.unreadCount<0||
   data.items.some(item=>!['discussion','project'].includes(item.kind)||!uuid(item.sourceId)||!Number.isInteger(item.position)||
    typeof item.title!=='string'||item.title.length>160||typeof item.context!=='string'||item.context.length>80||
    !Object.hasOwn(copy.en,item.action)||typeof item.read!=='boolean'||!Number.isFinite(Date.parse(item.at))))throw Error('Invalid response');
  state.cursor=cursor;state.items=data.items;state.next=data.nextCursor;renderItems(data);
 }
 function refresh(){
  return operate(async token=>{
   const previous=state.org;
   for(const id of ['organizations','filters','items','pagination','summary'])$(id).replaceChildren();
   const data=await request({action:'organizations'},token);if(!current(token))throw stale();
   if(!Array.isArray(data.organizations)||data.organizations.length>32||data.organizations.some(org=>!uuid(org.id)||typeof org.name!=='string'||org.name.length>80))throw Error('Invalid response');
   if(state.subject!==data.subjectId){state.query='';state.kind='all';state.unreadOnly=false}
   state.subject=data.subjectId;state.organizations=data.organizations;state.org=data.organizations.some(x=>x.id===previous)?previous:null;state.cursor=null;
   renderOrganizations();renderFilters();controls(true);if(state.org)await load(token,null);
  });
 }
 $('refresh').addEventListener('click',()=>void refresh());
 $('language').addEventListener('change',()=>{lang=Object.hasOwn(copy,$('language').value)?$('language').value:'en';try{history.replaceState(history.state,'','#lang='+lang)}catch{}wipe();labels();void refresh()});
 window.addEventListener('pagehide',()=>{visible=false;wipe()});
 window.addEventListener('pageshow',event=>{if(event.persisted){visible=true;wipe();labels();void refresh()}});
 labels();void refresh();
}
