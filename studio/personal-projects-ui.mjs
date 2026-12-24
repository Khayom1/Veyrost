export const personalProjectsHtml=binding=>'<!doctype html><html lang="en"><head><meta charset="utf-8">'+
 '<meta name="viewport" content="width=device-width,initial-scale=1">'+
 (binding?'<meta name="studio-personal" content="'+binding+'">':'')+
 '<title>Personal projects · VEYROST Studio</title><link rel="stylesheet" href="/personal-projects.css"></head><body>'+
 '<header><a id="brand" href="/workspace-start">VEYROST <span>STUDIO</span></a><select id="language" aria-label="Language">'+
 '<option value="en">English</option><option value="tg">Тоҷикӣ</option><option value="ru">Русский</option></select></header>'+
 '<main><p class="eyebrow" id="scope">PRIVATE WORKSPACE</p><h1 id="heading" tabindex="-1">Personal projects</h1>'+
 '<p id="intro" class="lede"></p><p id="status" role="status" aria-live="polite"></p><div id="contents">'+
 (binding?'<noscript>Enable JavaScript to open your Studio workspace.</noscript>':'<a id="sign-in" href="/workspace-start">Sign in with VEYROST Account</a>')+
 '</div></main><script defer src="/personal-projects.js"></script></body></html>';

export const personalProjectsCss=`
:root{color-scheme:dark;--base:#0b101a;--panel:#141e2e;--edge:#4e617f;--ink:#f3f6fb;--dim:#b9c7dc;--accent:#91ddfc;
 font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--base)}
*{box-sizing:border-box}body{margin:0}header,main{width:min(100%,63rem);margin:auto;padding:clamp(.85rem,3vw,2rem)}
header{display:flex;align-items:center;justify-content:space-between;gap:.65rem;flex-wrap:wrap;border-bottom:1px solid var(--edge)}
header a{display:inline-flex;gap:.5rem;align-items:center;min-height:2.75rem;color:var(--ink);font-size:.95rem;font-weight:800;letter-spacing:.1em;text-decoration:none}
header span,.eyebrow{color:var(--accent);font-size:.75rem;font-weight:700;letter-spacing:.13em}
h1,h2,h3{line-height:1.18;margin:.2rem 0 .7rem}h1{font-size:clamp(2rem,6vw,3.4rem)}h2{font-size:1.4rem}
h1,h2,h3,p,a,button,label,li,span{overflow-wrap:anywhere}.lede,.dim,#status{color:var(--dim)}.lede{max-width:43rem}
#status{min-height:1.6rem;margin:.6rem 0}#status.error{color:#ffd9a5}a{color:var(--accent)}
.panel{background:var(--panel);border:1px solid var(--edge);border-radius:.9rem;padding:clamp(.8rem,2.5vw,1.5rem);min-width:0}
.layout{display:grid;grid-template-columns:minmax(14rem,1fr) minmax(0,1.45fr);gap:.9rem;align-items:start}
.full{grid-column:1/-1}.stack{display:grid;gap:.85rem}.stack>*{min-width:0}
ul{margin:.65rem 0;padding:0;list-style:none}li+li{margin-top:.45rem}
button,select,input{font:inherit;color:var(--ink);background:var(--base);border:1px solid var(--edge);border-radius:.45rem;min-height:2.75rem;padding:.45rem .7rem}
button{cursor:pointer}button:disabled,input:disabled{cursor:default;opacity:.72}select{max-width:100%}input:not([type=checkbox]){width:100%;min-width:0}
:is(a,select,button,input,h1,h2):focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.primary{background:var(--accent);color:#071627;border-color:var(--accent);font-weight:750}
.list-button{width:100%;text-align:start;display:flex;gap:.4rem .75rem;flex-wrap:wrap;justify-content:space-between;align-items:baseline}
.list-button[aria-current=true]{border-color:var(--accent)}.list-button strong{min-width:0}.count{flex:none;color:var(--dim);font-size:.875rem;font-variant-numeric:tabular-nums}
label:not(.task){display:block;font-weight:600;margin:.65rem 0 .2rem}.actions{display:flex;flex-wrap:wrap;gap:.45rem;margin-top:.85rem}
.tasks li{border-top:1px solid var(--edge)}.task{display:flex;min-height:2.75rem;gap:.65rem;align-items:center;cursor:pointer}
.task span{min-width:0}.task input{flex:none;min-height:0;width:1.125rem;height:1.125rem;accent-color:var(--accent)}
#sign-in{display:inline-flex;min-height:2.75rem;align-items:center}
@media(max-width:41rem){.layout{grid-template-columns:1fr}.full{grid-column:auto}}
@media(max-width:25rem){.actions button{width:100%}}
@media(forced-colors:active){.panel,button,select,input{border:1px solid CanvasText}.primary{border:2px solid ButtonText}}
`;

export function personalProjectsClient(){
 'use strict';
 const words={
  title:['Personal projects','Лоиҳаҳои шахсӣ','Личные проекты'],
  language:['Language','Забон','Язык'],
  scope:['PRIVATE WORKSPACE','ФАЗОИ ХУСУСӢ','ЛИЧНОЕ ПРОСТРАНСТВО'],
  intro:['Plan your own work and keep a checklist. These projects are separate from companies and teams.','Кори худро ба нақша гиред ва рӯйхати вазифаҳоро нигоҳ доред. Ин лоиҳаҳо аз ширкату дастаҳо ҷудоанд.','Планируйте свою работу и ведите список задач. Эти проекты отделены от организаций и команд.'],
  signin:['Sign in with VEYROST Account','Воридшавӣ бо VEYROST Account','Войти через VEYROST Account'],
  list:['Your projects','Лоиҳаҳои шумо','Ваши проекты'],
  pick:['Choose a project or create a new one.','Лоиҳаеро кушоед ё лоиҳаи нав созед.','Откройте проект или создайте новый.'],
  first:['Start your first project','Лоиҳаи аввалро оғоз кунед','Начните первый проект'],
  draft:['Nothing is saved until you choose Create private project. Only you can see the saved project.','То пахш кардани «Сохтани лоиҳаи хусусӣ» чизе захира намешавад. Лоиҳаи захирашударо танҳо шумо мебинед.','Ничего не сохранится, пока вы не нажмёте «Создать частный проект». Сохранённый проект увидите только вы.'],
  createHeading:['New project','Лоиҳаи нав','Новый проект'],
  create:['Create private project','Сохтани лоиҳаи хусусӣ','Создать частный проект'],
  name:['Project name','Номи лоиҳа','Название проекта'],
  description:['Brief description (optional)','Тавсифи кӯтоҳ (ихтиёрӣ)','Краткое описание (необязательно)'],
  tasks:['Tasks','Вазифаҳо','Задачи'],
  noTasks:['No tasks yet. Add the first one below.','Ҳанӯз вазифа нест. Вазифаи аввалро дар поён илова кунед.','Задач пока нет. Добавьте первую ниже.'],
  task:['Task name','Номи вазифа','Название задачи'],
  add:['Add task','Иловаи вазифа','Добавить задачу'],
  edit:['Edit project details','Таҳрири ҷузъиёти лоиҳа','Изменить сведения о проекте'],
  save:['Save details','Захираи ҷузъиёт','Сохранить изменения'],
  cancel:['Cancel','Бекор кардан','Отмена'],
  refresh:['Refresh projects','Нав кардани рӯйхати лоиҳаҳо','Обновить проекты'],
  loading:['Loading…','Дар ҳоли боргирӣ…','Загрузка…'],
  saved:['Saved.','Захира шуд.','Сохранено.'],
  denied:['Your account changed or your session expired. Open Studio again to continue.','Ҳисоб иваз шуд ё муҳлати нишаст гузашт. Барои идома Studio-ро боз кушоед.','Аккаунт сменился или срок сеанса истёк. Откройте Studio заново.'],
  conflict:['This item changed in another tab. Refresh to see the latest version.','Ин ҷузъ дар варақаи дигар тағйир ёфт. Барои дидани нусхаи охирин рӯйхатро нав кунед.','Элемент изменился в другой вкладке. Обновите данные, чтобы увидеть актуальную версию.'],
  changedAway:['This project changed while you were away. The latest details are shown; your draft was not saved.','Дар вақти набуданатон лоиҳа тағйир ёфт. Ҷузъиёти охирин нишон дода шудааст; сиёҳнависи шумо захира нашуд.','Пока вас не было, проект изменился. Показаны актуальные сведения; ваш черновик не сохранён.'],
  blocked:['Too many requests or this workspace reached its current limit.','Дархост аз ҳад зиёд аст ё фазо ба ҳадди ҷории худ расид.','Слишком много запросов или достигнут лимит рабочего пространства.'],
  invalid:['Check the fields and try again.','Майдонҳоро тафтиш кунед ва аз нав кӯшиш кунед.','Проверьте поля и попробуйте снова.'],
  unknown:['Could not confirm the result. Refresh, or retry with the same values.','Натиҷа тасдиқ нашуд. Рӯйхатро нав кунед ё бо ҳамон маълумот такрор кунед.','Не удалось подтвердить результат. Обновите или повторите с теми же данными.']
 };
 const $=id=>document.getElementById(id),lang=$('language'),content=$('contents'),status=$('status'),brand=$('brand');
 const languages=['en','tg','ru'],explicit=/^#lang=(en|tg|ru)$/.exec(location.hash)?.[1];
 let locale=explicit||navigator.language.slice(0,2);
 if(!explicit)try{locale=sessionStorage.getItem('studio.locale')||locale}catch{}
 if(!languages.includes(locale))locale='en';
 function remember(value){
  locale=value;try{sessionStorage.setItem('studio.locale',locale)}catch{}
 }
 function switchLocale(){
  remember(lang.value);try{history.replaceState(null,'','#lang='+locale)}catch{}
 }
 function followLocale(render){
  window.addEventListener('hashchange',()=>{
   const next=/^#lang=(en|tg|ru)$/.exec(location.hash)?.[1];if(next&&next!==locale){remember(next);render();}
  });
 }
 const w=id=>words[id]?.[languages.indexOf(locale)]||'';
 const n=(tag,text='',attrs={})=>{
  const el=document.createElement(tag);el.textContent=text;
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);return el;
 };
 const button=(label,fn,attrs={})=>{
  const b=n('button',label,{type:'button',...attrs});b.addEventListener('click',fn);return b;
 };
 let statusKey='',statusError=false;
 const say=(key='',error=false)=>{statusKey=key;statusError=error;status.textContent=w(key);status.classList.toggle('error',error);};
 function translate(){
  document.documentElement.lang=lang.value=locale;lang.setAttribute('aria-label',w('language'));
  $('heading').textContent=w('title');document.title=w('title')+' · VEYROST Studio';$('scope').textContent=w('scope');
  $('intro').textContent=w('intro');brand.href='/workspace-start#lang='+locale;
  if($('sign-in')){$('sign-in').textContent=w('signin');$('sign-in').href=brand.href;}
  say(statusKey,statusError);
 }
 const binding=document.querySelector('meta[name=studio-personal]')?.content;
 if(!/^[a-f0-9]{64}$/.test(binding||'')){
  lang.onchange=()=>{switchLocale();translate()};followLocale(translate);translate();return;
 }
 let view=[],selected=null,editing=false,denied=false,loaded=false,busy=false,visible=true,epoch=0,abort=new AbortController();
 let drafts={},requests={},resumeId=null,resumeEdit=null;
 const reset=()=>{view=[];selected=null;editing=false;loaded=false;busy=false;drafts={};requests={};resumeEdit=null;};
 function lock(state){content.setAttribute('aria-busy',String(state));content.querySelectorAll('button,input').forEach(el=>el.disabled=state);}
 async function api(value){
  const signal=abort.signal,local=new AbortController(),stop=()=>local.abort(),timer=setTimeout(stop,14000);
  signal.addEventListener('abort',stop,{once:true});
  try{
   const r=await fetch('/api/personal-projects',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json','X-Studio-Personal':binding},body:JSON.stringify(value),signal:local.signal});
   if(!r.ok)throw Error(({400:'invalid',401:'denied',403:'denied',409:'conflict',429:'blocked'})[r.status]||'unknown');
   if(!r.headers.get('content-type')?.startsWith('application/json'))throw Error('unknown');
   const result=await r.json();if(signal.aborted)throw Error('unknown');
   return result;
  }finally{clearTimeout(timer);signal.removeEventListener('abort',stop);}
 }
 async function run(fn,{write=false,focus}={}){
  if(busy||denied||!visible)return;
  const generation=epoch;
  busy=true;lock(true);say('loading');
  try{
   const outcome=await fn();
   if(generation!==epoch||!visible)return;
   show();say(write?'saved':outcome==='changedAway'?'changedAway':'');
  }catch(e){
   if(generation!==epoch||!visible)return;
   const code=['denied','conflict','blocked','invalid'].includes(e?.message)?e.message:'unknown';
   if(code==='denied'){reset();resumeId=null;denied=true;show();$('heading').focus();}
   // Restore the visible UI on failed toggles; keep the unsaved input and exact retry key.
   else show();
   say(code,true);
  }finally{if(generation===epoch&&visible){busy=false;lock(false);if(focus&&!denied)$(focus)?.focus();}}
 }
 async function fetchList(){
  const next=await api({action:'list'});
  if(!Array.isArray(next.projects))throw Error('unknown');
  view=next.projects;loaded=true;
 }
 async function refresh(){
  const id=selected?.id;
  await fetchList();
  if(id&&view.some(p=>p.id===id))await openProject(id);
  else selected=null;
  editing=false;
 }
 async function openProject(id){
  const next=await api({action:'get',projectId:id});
  if(next.project?.id!==id||!Array.isArray(next.project?.tasks))throw Error('unknown');
  if(selected?.id!==id){drafts.taskMemo='';requests.task=null;}
  selected=next.project;editing=false;
 }
 function accept(result,id){
  const item=result.project;
  if(item?.id!==id||!Array.isArray(item.tasks))throw Error('unknown');
  selected=item;
  const current=view.findIndex(p=>p.id===id);
  const summary={id,name:item.name,done:item.tasks.filter(x=>x.done).length,total:item.tasks.length};
  if(current<0)view.unshift(summary);else view[current]=summary;
 }
 function newId(slot,data){
  const signature=JSON.stringify(data);
  if(requests[slot]?.signature===signature)return requests[slot].id;
  const id=crypto.randomUUID();requests[slot]={signature,id};return id;
 }
 function field(form,key,label,max,required=false,initial=''){
  const input=n('input','',{id:'entry-'+key,autocomplete:'off',maxlength:String(max)});
  if(required)input.required=true;input.value=drafts[key]??initial;
  input.oninput=()=>{drafts[key]=input.value;};
  form.append(n('label',label,{for:input.id}),input);return input;
 }
 function detailsForm(container,mode){
  const create=mode==='create',form=n('form'),prefix=create?'new':'edit';
  const name=field(form,prefix+'Name',w('name'),80,true,create?'':selected.name);
  const description=field(form,prefix+'Description',w('description'),300,false,create?'':selected.description);
  const submit=n('button',w(create?'create':'save'),{class:'primary',type:'submit'}),actions=n('div','',{class:'actions'});
  actions.append(submit);if(!create)actions.append(button(w('cancel'),()=>{delete drafts.editName;delete drafts.editDescription;editing=false;show();$('edit-details')?.focus();}));
  form.append(actions);container.append(form);
  form.onsubmit=e=>{
   e.preventDefault();if(!name.value.trim()){say('invalid',true);name.focus();return;}
   const args={name:name.value.trim(),description:description.value};
   void run(async()=>{
    const id=create?newId('project',args):selected.id;
    accept(await api(create?{action:'create',projectId:id,...args}:{action:'update',projectId:id,revision:selected.revision,...args}),id);
    delete drafts[prefix+'Name'];delete drafts[prefix+'Description'];editing=false;
    if(create){requests.project=null;requests.task=null;delete drafts.taskMemo;}
   },{write:true,focus:'project-title'});
  };
 }
 function show(){
  translate();content.replaceChildren();
  if(denied){content.append(n('a',w('signin'),{id:'sign-in',href:brand.href}));return;}
  const layout=n('div','',{class:'layout'}),sidebar=n('div','',{class:'stack'});
  const list=n('section','',{class:'panel','aria-labelledby':'projects-heading'});
  list.append(n('h2',w('list'),{id:'projects-heading'}));
  const first=loaded&&!view.length;
  if(first){
   list.classList.add('full');list.append(n('h3',w('first')),n('p',w('draft'),{class:'dim'}));detailsForm(list,'create');
  }
  if(view.length){
   const ul=n('ul');
   for(const p of view){
    const row=n('li'),item=button('',()=>void run(()=>openProject(p.id),{focus:'project-title'}),{class:'list-button'});
    if(p.id===selected?.id)item.setAttribute('aria-current','true');
    item.append(n('strong',p.name),n('span',p.done+' / '+p.total,{class:'count','aria-label':w('tasks')+' '+p.done+' / '+p.total}));
    row.append(item);ul.append(row);
   }
   list.append(ul);
  }
  list.append(button(w('refresh'),()=>void run(refresh,{focus:'refresh'}),{id:'refresh'}));
  if(first)layout.append(list);else{sidebar.append(list);layout.append(sidebar);}
  if(loaded&&!first){
   const create=n('section','',{class:'panel','aria-labelledby':'new-heading'});
   create.append(n('h2',w('createHeading'),{id:'new-heading'}));detailsForm(create,'create');sidebar.append(create);
   const detail=n('section','',{class:'panel','aria-labelledby':'project-title'});
   detail.append(n('h2',selected?.name||w('title'),{id:'project-title',tabindex:'-1'}));
   if(!selected)detail.append(n('p',w('pick'),{class:'dim'}));
   else{
    const edit=()=>button(w('edit'),()=>{
     delete drafts.editName;delete drafts.editDescription;editing=true;show();$('entry-editName')?.focus();
    },{id:'edit-details'});
    if(editing)detailsForm(detail,'edit');
    else{
     if(selected.description)detail.append(n('p',selected.description,{class:'dim'}));
    }
    detail.append(n('h3',w('tasks')));
    if(!selected.tasks.length)detail.append(n('p',w('noTasks'),{class:'dim'}));
    else{
     const ul=n('ul','',{class:'tasks'});
     for(const [index,t] of selected.tasks.entries()){
      const li=n('li'),label=n('label','',{class:'task'}),id='task-'+index,check=n('input','',{type:'checkbox',id});
      check.checked=t.done;
      check.onchange=()=>{const done=check.checked,p=selected;void run(async()=>{
       accept(await api({action:'setTask',projectId:p.id,taskId:t.id,revision:t.revision,done}),p.id);
      },{write:true,focus:id});};
      label.append(check,n('span',t.title));li.append(label);ul.append(li);
     }
     detail.append(ul);
    }
    const f=n('form'),task=field(f,'taskMemo',w('task'),160,true);
    const controls=n('div','',{class:'actions'});controls.append(n('button',w('add'),{type:'submit',class:'primary'}));f.append(controls);
    f.onsubmit=e=>{
     e.preventDefault();const title=task.value.trim();if(!title){say('invalid',true);task.focus();return;}
     void run(async()=>{
      const id=selected.id,taskId=newId('task',[id,title]);
      accept(await api({action:'addTask',projectId:id,taskId,title}),id);requests.task=null;delete drafts.taskMemo;
     },{write:true,focus:'entry-taskMemo'});
    };detail.append(f);
    if(!editing){const other=n('div','',{class:'actions'});other.append(edit());detail.append(other);}
   }
   layout.append(detail);
  }
  content.append(layout);lock(busy);
 }
 lang.onchange=()=>{switchLocale();show();};followLocale(show);
 function hide(discard=false){
  if(visible){
   resumeId=selected?.id??null;
   // Retain only an idle edit in this document. A write with an uncertain
   // outcome must be reread, never resumed as a second edit or resent.
   resumeEdit=!discard&&editing&&!busy&&selected?{id:selected.id,revision:selected.revision,
    name:drafts.editName??selected.name,description:drafts.editDescription??selected.description}:null;
   delete drafts.editName;delete drafts.editDescription;
   visible=false;epoch++;abort.abort();content.replaceChildren();say('');
  }
  if(discard){reset();resumeId=null;}else{view=[];selected=null;loaded=busy=false;editing=false;}
 }
 function resume(){
  if(visible||document.visibilityState==='hidden')return;
  const id=resumeId,edit=resumeEdit;resumeId=resumeEdit=null;
  visible=true;abort=new AbortController();show();
  void run(async()=>{
   await fetchList();
   if(!id||!view.some(p=>p.id===id))return;
   accept(await api({action:'get',projectId:id}),id);
   // Both reads use this document's current Account/session binding. Do not
   // place drafts in the DOM until the id and saved revision still agree.
   if(edit?.id===selected.id){
    if(edit.revision!==selected.revision)return 'changedAway';
    drafts.editName=edit.name;drafts.editDescription=edit.description;editing=true;
   }
  });
 }
 window.addEventListener('pagehide',()=>hide(true));
 window.addEventListener('pageshow',e=>{if(e.persisted)resume();});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')hide();else resume();});
 show();void run(fetchList);
}
