// Shared persistence is reached only through the admitted private APIs.
export function projectClient(changeLinksFactory){
 'use strict';
 const $=id=>document.getElementById(id),language=$('language');
 language.value=['tg','ru'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const t=(en,ru,tg)=>({en,ru,tg}[language.value]||en);
 const stages=['backlog','active','review','done'],priorities=['low','normal','high','urgent'];
 const stage=s=>({backlog:t('Backlog','Очередь','Навбат'),active:t('In progress','В работе','Дар иҷро'),review:t('In review','На проверке','Дар санҷиш'),done:t('Done','Готово','Анҷомшуда')}[s]||s);
 const priority=p=>({low:t('Low','Низкий','Паст'),normal:t('Normal','Обычный','Муқаррарӣ'),high:t('High','Высокий','Баланд'),urgent:t('Urgent','Срочный','Фаврӣ')}[p]||p);
 const el=(tag,label,props={})=>Object.assign(document.createElement(tag),{textContent:label,...props});
 let organizations=[],orgId=null,projects=[],projectId=null,board=null,opened=null,after=0,commentAfter=0,query='',filter='',subject='',role='',busy=false,visible=true,resume=false,epoch=0,controller=new AbortController();
 let changeLinks=null,lastLocale=language.value,navigationApproved=false;
 function linkContext(){
  if(!opened||!board)return {subjectId:subject,generation:epoch};
  return {kind:'issue',orgId,projectId,issueId:opened.issue.id,projectRevision:opened.projectRevision,
   issueRevision:opened.issue.revision,subjectId:subject,generation:epoch};
 }
 function dirtyForms(except){return [...document.querySelectorAll('form')].filter(f=>f!==except&&f.dataset.dirty==='true')}
 function reconcile(except){
  if(changeLinks&&!changeLinks.canLeave())return false;
  return !dirtyForms(except).length||window.confirm(t('Discard unsaved form edits and continue?','Сбросить несохранённые изменения формы и продолжить?','Тағйироти захиранашудаи майдонҳо пок шуда, идома ёбад?'));
 }
 function transition(fn,except){
  if(busy||!visible||!reconcile(except))return false;
  epoch++;controller.abort();controller=new AbortController();changeLinks?.bind(null);return task(fn);
 }
 function checkSubject(next){
  if(typeof next!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(next)||subject&&next!==subject||changeLinks?.subjectId&&next!==changeLinks.subjectId){epoch++;controller.abort();clear();throw Error('ACCESS_DENIED')}
  subject=next;
 }
 const manager=()=>['owner','administrator','maintainer'].includes(role);
 const writer=()=>manager()||role==='developer';
 const commenter=()=>writer()||role==='reviewer';
 function clear(){
  navigationApproved=false;changeLinks?.clear();
  organizations=[];orgId=null;projects=[];projectId=null;board=opened=null;subject='';role='';after=commentAfter=0;query=filter='';
  for(const input of document.querySelectorAll('input,textarea'))input.value='';
  for(const id of ['orgs','projects','project','issue','create-project'])$(id).replaceChildren();
 }
 window.addEventListener('pagehide',()=>{visible=false;epoch++;controller.abort();clear()});
 window.addEventListener('pageshow',event=>{if(event.persisted){visible=true;controller=new AbortController();if(busy){resume=true;return}queueMicrotask(()=>void task(start))}});
 async function call(input,organizationsApi=false){
  const start=epoch,abort=new AbortController(),stop=()=>abort.abort(),timer=setTimeout(stop,12000);
  const pageSignal=controller.signal;pageSignal.addEventListener('abort',stop,{once:true});let reader;
  try{
   const response=await fetch(organizationsApi?'/api/collaboration':'/api/projects',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:abort.signal});
   if(!visible||epoch!==start||abort.signal.aborted)throw Error('STALE');
   if(!response.ok)throw Error(response.status===401||response.status===403?'ACCESS_DENIED':response.status===409?'CONFLICT':response.status===429?'CAPACITY':response.status===400?'INVALID_ARGUMENTS':'UNAVAILABLE');
   if(!response.body||!response.headers.get('content-type')?.startsWith('application/json'))throw Error('UNAVAILABLE');
   reader=response.body.getReader();let bytes=0,chunks=0,body='';const decoder=new TextDecoder('utf-8',{fatal:true});
   for(;;){
    const item=await reader.read();
    if(!visible||epoch!==start||abort.signal.aborted)throw Error('STALE');
    if(item.done)break;
    bytes+=item.value.byteLength;if(bytes>262144||++chunks>4096)throw Error('UNAVAILABLE');
    body+=decoder.decode(item.value,{stream:true});
   }
   const result=JSON.parse(body+decoder.decode());
   if(changeLinks)await changeLinks.identify();if(result.subjectId!==undefined)checkSubject(result.subjectId);
   if(!visible||epoch!==start||abort.signal.aborted)throw Error('STALE');
   return result;
  }finally{clearTimeout(timer);pageSignal.removeEventListener('abort',stop);try{await reader?.cancel()}catch{}try{reader?.releaseLock()}catch{}}
 }
 async function task(fn){
  if(busy||!visible)return;
  busy=true;$('status').textContent=t('Working…','Выполняется…','Иҷро мешавад…');
  document.querySelectorAll('button,input,select,textarea').forEach(n=>{if(!n.closest('#change-links'))n.disabled=true});
  try{await fn();if(visible)$('status').textContent=t('Saved and up to date.','Сохранено и обновлено.','Захира ва нав карда шуд.')}
  catch(error){
   if(!visible)return;
   if(error.message==='ACCESS_DENIED')clear();
   $('status').textContent={
    ACCESS_DENIED:t('Access denied. Refresh your Account session or ask an organization owner to check membership.','Доступ запрещён. Обновите сессию Account или попросите владельца проверить членство.','Дастрасӣ рад шуд. Сессияи Account-ро нав кунед ё аз соҳиб санҷиши аъзогиро пурсед.'),
    CONFLICT:t('Another member changed this project. Your form remains here; refresh and review before saving again.','Другой участник изменил проект. Форма сохранена на экране; обновите и проверьте данные перед повтором.','Узви дигар лоиҳаро тағйир дод. Майдонҳо дар экран мемонанд; пеш аз такрор нав карда санҷед.'),
    CAPACITY:t('The request or project limit was reached. Existing records are retained.','Достигнут лимит запросов или проекта. Записи сохранены.','Ҳадди дархост ё лоиҳа расид. Сабтҳо нигоҳ дошта мешаванд.'),
    INVALID_ARGUMENTS:t('Check the form fields.','Проверьте поля формы.','Майдонҳоро санҷед.')
   }[error.message]||t('Could not confirm the operation. Refresh before retrying.','Не удалось подтвердить операцию. Обновите перед повтором.','Амал тасдиқ нашуд. Пеш аз такрор нав кунед.');
  }finally{
   busy=false;if(visible)document.querySelectorAll('button,input,select,textarea').forEach(n=>{if(!n.closest('#change-links'))n.disabled=false});
   if(resume&&visible){resume=false;queueMicrotask(()=>void task(start))}else if(visible&&changeLinks){changeLinks.bind(linkContext());void changeLinks.refresh()}
  }
 }
 const button=(label,fn)=>{const b=el('button',label,{type:'button'});b.addEventListener('click',()=>void transition(fn));return b};
 function form(legend,fields,submit,label){
  const f=el('form',''),box=el('fieldset','');box.append(el('legend',legend));
  for(const [name,title,kind,value,options,max] of fields){
   const wrap=el('label',title+' ');let input;
   if(kind==='select'){
    input=el('select','',{name});
    for(const option of options)input.append(el('option',option.label,{value:option.value}));
    input.value=value??'';
   }else if(kind==='textarea')input=el('textarea','',{name,value:value??'',rows:5,maxLength:max||4000});
   else input=el('input','',{name,type:kind||'text',value:value??'',maxLength:max||160,autocomplete:'off'});
   if(['title','name','body'].includes(name))input.required=true;
   if(kind==='date'){input.min='2000-01-01';input.max='2100-12-31'}
   input.setAttribute('aria-label',title);wrap.append(input);box.append(wrap);
  }
  box.append(el('button',label||t('Save','Сохранить','Захира кардан'),{type:'submit'}));f.append(box);
  f.addEventListener('input',()=>{f.dataset.dirty='true'});f.addEventListener('change',()=>{f.dataset.dirty='true'});
  f.addEventListener('submit',event=>{event.preventDefault();const values=Object.fromEntries(new FormData(f));void transition(()=>submit(values,f),f)});
  return f;
 }
 const option=(value,label)=>({value,label});
 const none=()=>option('',t('None','Нет','Нест'));
 async function loadOrganizations(){
  const data=await call({action:'list'},true);organizations=data.organizations;subject=data.subjectId;
  if(!organizations.some(o=>o.id===orgId)){orgId=organizations[0]?.id||null;projectId=null;board=opened=null}
  if(orgId)await loadProjects();render();
 }
 async function loadProjects(){
  const data=await call({action:'list',orgId});projects=data.projects;role=data.role;subject=data.subjectId;
  if(!projects.some(p=>p.id===projectId)){projectId=null;board=opened=null}
  if(projectId)await loadBoard();
 }
 async function loadBoard(){
  board=await call({action:'board',orgId,projectId,after,query,status:filter});role=board.role;
  if(opened){opened=await call({action:'issue',orgId,projectId,issueId:opened.issue.id,after:commentAfter})}
 }
 async function mutate(action,values={}){
  const result=await call({action,orgId,projectId,revision:board.project.revision,...values});
  await loadProjects();render();return result;
 }
 function issueFields(issue={}){
  issue=issue||{};
  const former=issue.assignee&&!board.members.some(m=>m.subjectId===issue.assignee)?[option(issue.assignee,t('Former member · ','Бывший участник · ','Узви собиқ · ')+issue.assignee)]:[];
  return [
   ['title',t('Title','Заголовок','Сарлавҳа'),'text',issue.title||'',null,160],
   ['body',t('Description','Описание','Тавсиф'),'textarea',issue.body||'',null,4000],
   ['status',t('Status','Статус','Ҳолат'),'select',issue.status||'backlog',stages.map(s=>option(s,stage(s)))],
   ['priority',t('Priority','Приоритет','Афзалият'),'select',issue.priority||'normal',priorities.map(p=>option(p,priority(p)))],
   ['assignee',t('Assignee','Исполнитель','Масъул'),'select',issue.assignee||'',[none(),...former,...board.members.map(m=>option(m.subjectId,m.subjectId))]],
   ['milestoneId',t('Milestone','Этап','Марҳила'),'select',issue.milestoneId||'',[none(),...board.milestones.map(m=>option(m.id,m.title))]]
  ];
 }
 function issueForm(legend,issue,submit){
  const f=form(legend,issueFields(issue),async d=>{
   const labelIds=Array.from(f.querySelectorAll('input[name="labelIds"]:checked'),i=>i.value);
   await submit({...d,assignee:d.assignee||null,milestoneId:d.milestoneId||null,labelIds});
  });
  f.elements.body.required=false;
  const group=el('fieldset','');group.append(el('legend',t('Labels (up to eight)','Метки (до восьми)','Нишонаҳо (то ҳашт)')));
  for(const label of board.labels){
   const wrap=el('label',label.name),input=el('input','',{name:'labelIds',type:'checkbox',value:label.id,checked:(issue?.labelIds||[]).includes(label.id)});
   wrap.prepend(input);group.append(wrap);
  }
  f.firstElementChild.insertBefore(group,f.querySelector('button[type="submit"]'));return f;
 }
 function render(){
  if(!visible)return;
  $('orgs').replaceChildren();
  const select=el('select','',{id:'organization-select'});select.setAttribute('aria-label',t('Organization','Организация','Ташкилот'));
  for(const o of organizations)select.append(el('option',o.name,{value:o.id}));select.value=orgId||'';
  select.addEventListener('change',()=>{const next=select.value;if(transition(async()=>{orgId=next;projectId=null;board=opened=null;after=0;await loadProjects();render()})===false)select.value=orgId||''});
  $('orgs').append(select);
  $('create-project').replaceChildren();
  if(orgId&&manager())$('create-project').append(form(t('Create shared project','Создать общий проект','Сохтани лоиҳаи муштарак'),[
   ['name',t('Name','Название','Ном'),'text','',null,80],['description',t('Description','Описание','Тавсиф'),'text','',null,500]
  ],async d=>{const result=await call({action:'create',orgId,...d});projectId=result.projectId;after=0;await loadProjects();render()},t('Create project','Создать проект','Сохтани лоиҳа')));
  const list=$('projects');list.replaceChildren();
  for(const p of projects)list.append(button(p.name+(p.archived?' · '+t('Archived','Архив','Бойгонӣ'):''),async()=>{projectId=p.id;after=0;opened=null;await loadBoard();render()}));
  if(!projects.length)list.append(el('p',t('No shared projects.','Общих проектов нет.','Лоиҳаи муштарак нест.')));
  const area=$('project');area.replaceChildren();$('issue').replaceChildren();if(!board)return;
  const p=board.project;area.append(el('h2',p.name),el('p',p.description));
  if(p.archived)area.append(el('p',t('Archived project: records are read-only.','Архивный проект: записи доступны для чтения.','Лоиҳаи бойгонӣ: сабтҳо танҳо барои хондананд.')));
  if(manager())area.append(form(t('Project settings','Настройки проекта','Танзимоти лоиҳа'),[
   ['name',t('Name','Название','Ном'),'text',p.name,null,80],['description',t('Description','Описание','Тавсиф'),'text',p.description,null,500],
   ['archived',t('Archive','Архив','Бойгонӣ'),'select',String(p.archived),[option('false',t('Active','Активный','Фаъол')),option('true',t('Archived','В архиве','Дар бойгонӣ'))]]
  ],d=>mutate('settings',{...d,archived:d.archived==='true'})));
  area.append(form(t('Search issues','Поиск задач','Ҷустуҷӯи масъалаҳо'),[
   ['query',t('Literal text','Точный текст','Матни айнӣ'),'text',query,null,80],
   ['status',t('Status','Статус','Ҳолат'),'select',filter,[option('',t('All','Все','Ҳама')),...stages.map(s=>option(s,stage(s)))]]
  ],async d=>{query=d.query;filter=d.status;after=0;await loadBoard();render()},t('Search','Найти','Ҷустуҷӯ')));
  const columns=el('div','',{className:'board'});area.append(columns);
  for(const status of stages){
   const column=el('section','',{className:'column'});column.append(el('h3',stage(status)));
   for(const issue of board.issues.slice(0,32).filter(i=>i.status===status)){
    const card=el('article','');card.append(button('#'+issue.number+' '+issue.title,async()=>{commentAfter=0;opened=await call({action:'issue',orgId,projectId,issueId:issue.id,after:0});renderIssue()}),
     el('p',priority(issue.priority)));
    for(const id of issue.labelIds){const label=board.labels.find(l=>l.id===id);if(label)card.append(el('span',label.name,{className:'label'}))}
    column.append(card);
   }
   columns.append(column);
  }
  if(after>0)area.append(button(t('First page','Первая страница','Саҳифаи аввал'),async()=>{after=0;await loadBoard();render()}));
  if(board.issues.length>32)area.append(button(t('Next issues','Следующие задачи','Масъалаҳои баъдӣ'),async()=>{after=board.issues[31].number;await loadBoard();render()}));
  if(writer()&&!p.archived)area.append(issueForm(t('New issue','Новая задача','Масъалаи нав'),null,async d=>{const r=await mutate('create_issue',d);opened=await call({action:'issue',orgId,projectId,issueId:r.issueId,after:0});renderIssue()}));
  if(manager()&&!p.archived){
   const labelForm=form(t('Create or edit label','Создать или изменить метку','Сохтан ё иваз кардани нишона'),[
    ['labelId',t('Existing label','Существующая метка','Нишонаи мавҷуда'),'select','',[option('',t('New label','Новая метка','Нишонаи нав')),...board.labels.map(l=>option(l.id,l.name))]],
    ['name',t('Label name','Название метки','Номи нишона'),'text','',null,28],['color',t('Color','Цвет','Ранг'),'color','#4555aa']
   ],d=>mutate('label',{...d,labelId:d.labelId||null}));
   labelForm.elements.labelId.addEventListener('change',()=>{const l=board.labels.find(x=>x.id===labelForm.elements.labelId.value);labelForm.elements.name.value=l?.name||'';labelForm.elements.color.value=l?.color||'#4555aa'});
   area.append(labelForm);
   const milestoneForm=form(t('Create or edit milestone','Создать или изменить этап','Сохтан ё иваз кардани марҳила'),[
    ['milestoneId',t('Existing milestone','Существующий этап','Марҳилаи мавҷуда'),'select','',[option('',t('New milestone','Новый этап','Марҳилаи нав')),...board.milestones.map(m=>option(m.id,m.title))]],
    ['title',t('Title','Заголовок','Сарлавҳа'),'text','',null,80],['dueOn',t('Due date (optional)','Срок (необязательно)','Муҳлат (ихтиёрӣ)'),'date',''],
    ['closed',t('State','Состояние','Ҳолат'),'select','false',[option('false',t('Open','Открыт','Кушода')),option('true',t('Closed','Закрыт','Баста'))]]
   ],d=>mutate('milestone',{...d,milestoneId:d.milestoneId||null,dueOn:d.dueOn||null,closed:d.closed==='true'}));
   milestoneForm.elements.milestoneId.addEventListener('change',()=>{const m=board.milestones.find(x=>x.id===milestoneForm.elements.milestoneId.value);milestoneForm.elements.title.value=m?.title||'';milestoneForm.elements.dueOn.value=m?.dueOn||'';milestoneForm.elements.closed.value=String(m?.closed||false)});
   area.append(milestoneForm);
  }
  area.append(el('h3',t('Recent activity','Последние действия','Фаъолияти охирин')));
  const events=el('ol','');
  const actions={create:t('Project created','Создан проект','Лоиҳа сохта шуд'),settings:t('Settings changed','Изменены настройки','Танзимот иваз шуд'),label:t('Label changed','Изменена метка','Нишона иваз шуд'),milestone:t('Milestone changed','Изменён этап','Марҳила иваз шуд'),create_issue:t('Issue created','Создана задача','Масъала сохта шуд'),edit_issue:t('Issue updated','Обновлена задача','Масъала нав шуд'),comment:t('Comment added','Добавлен комментарий','Шарҳ илова шуд'),edit_comment:t('Comment edited','Изменён комментарий','Шарҳ иваз шуд')};
  for(const event of board.events)events.append(el('li',event.revision+' · '+(actions[event.action]||event.action)+' · '+event.actor+' · '+new Date(event.at).toLocaleString()));
  area.append(events);renderIssue();
 }
 function renderIssue(){
  const area=$('issue');area.replaceChildren();if(!visible||!opened||!board){changeLinks?.bind(null);return}
  const issue=opened.issue;area.append(el('h2','#'+issue.number+' '+issue.title),el('pre',issue.body));
  if(writer()&&!board.project.archived)area.append(issueForm(t('Edit issue','Изменить задачу','Иваз кардани масъала'),issue,d=>mutate('edit_issue',{...d,issueId:issue.id,issueRevision:issue.revision})));
  area.append(el('h3',t('Comments','Комментарии','Шарҳҳо')));
  for(const comment of opened.comments.slice(0,16)){
   const row=el('article','');row.append(el('p',comment.author+' · '+new Date(comment.updatedAt).toLocaleString()),el('pre',comment.body));
   if(commenter()&&!board.project.archived&&comment.author===subject)row.append(form(t('Edit your comment','Изменить свой комментарий','Иваз кардани шарҳи худ'),[
    ['body',t('Comment','Комментарий','Шарҳ'),'textarea',comment.body,null,2000]
   ],d=>mutate('edit_comment',{...d,issueId:issue.id,number:comment.number,commentRevision:comment.revision})));
   area.append(row);
  }
  if(commentAfter>0)area.append(button(t('First comments','Первые комментарии','Шарҳҳои аввал'),async()=>{commentAfter=0;opened=await call({action:'issue',orgId,projectId,issueId:issue.id,after:0});renderIssue()}));
  if(opened.comments.length>16)area.append(button(t('More comments','Ещё комментарии','Шарҳҳои дигар'),async()=>{commentAfter=opened.comments[15].number;opened=await call({action:'issue',orgId,projectId,issueId:issue.id,after:commentAfter});renderIssue()}));
  if(commenter()&&!board.project.archived)area.append(form(t('Add comment','Добавить комментарий','Иловаи шарҳ'),[
   ['body',t('Comment','Комментарий','Шарҳ'),'textarea','',null,2000]
  ],d=>mutate('comment',{...d,issueId:issue.id}),t('Post comment','Отправить комментарий','Фиристодани шарҳ')));
  changeLinks?.bind(linkContext());
 }
 function translate(){
  document.documentElement.lang=language.value;
  $('heading').textContent=t('Shared projects and issues','Общие проекты и задачи','Лоиҳаҳо ва масъалаҳои муштарак');
  $('description').textContent=t('Organization members share saved projects. Changes require Save; refreshing discards unsaved form edits.','Участники организации работают с сохранёнными проектами. Нажмите «Сохранить»; обновление сбросит несохранённую форму.','Аъзоёни ташкилот лоиҳаҳои захирашударо истифода мебаранд. «Захира кардан»-ро пахш кунед; навсозӣ тағйироти захиранашударо пок мекунад.');
  $('refresh').textContent=t('Refresh','Обновить','Нав кардан');
  $('language-label').textContent=t('Language','Язык','Забон');language.setAttribute('aria-label',t('Language','Язык','Забон'));render();
 }
 async function openResolved(value){
  const i=value.link.issue;
  const orgs=await call({action:'list'},true);
  if(!orgs.organizations.some(o=>o.id===i.orgId))throw Error('ACCESS_DENIED');
  const listing=await call({action:'list',orgId:i.orgId});
  if(!listing.projects.some(p=>p.id===i.projectId))throw Error('ACCESS_DENIED');
  const nextBoard=await call({action:'board',orgId:i.orgId,projectId:i.projectId,after:0,query:'',status:''});
  const nextIssue=await call({action:'issue',orgId:i.orgId,projectId:i.projectId,issueId:i.issueId,after:0});
  if(nextBoard.project.id!==i.projectId||nextIssue.issue.id!==i.issueId||nextIssue.projectRevision!==i.projectRevision||
   nextIssue.issue.revision!==i.issueRevision||nextBoard.project.revision!==i.projectRevision)throw Error('CONFLICT');
  organizations=orgs.organizations;projects=listing.projects;orgId=i.orgId;projectId=i.projectId;board=nextBoard;opened=nextIssue;
  role=nextBoard.role;after=commentAfter=0;query=filter='';render();
 }
 async function start(){
  if(changeLinks){await changeLinks.identify();if(await changeLinks.resolveFragment(location.hash,'issue'))return}
  await loadOrganizations();
 }
 if(typeof changeLinksFactory==='function'){
  changeLinks=changeLinksFactory({enabled:true,mount:$('change-links'),page:'issue',getLocale:()=>language.value,getContext:linkContext,
   isCurrent:()=>visible,onIdentityDenied:()=>{epoch++;controller.abort();clear();$('status').textContent=t('Access changed. Reload after signing in.','Доступ изменился. Войдите снова и обновите страницу.','Дастрасӣ тағйир ёфт. Аз нав ворид шуда, саҳифаро нав кунед.')},
   beforeNavigate:({resolving})=>{if(resolving)return true;navigationApproved=reconcile();return navigationApproved},applyResolved:openResolved});
  document.addEventListener('click',event=>{if(event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.target.closest?.('a[href]')){navigationApproved=reconcile();if(!navigationApproved)event.preventDefault()}});
  window.addEventListener('hashchange',()=>void transition(start));
 }
 window.addEventListener('beforeunload',event=>{const approved=navigationApproved;navigationApproved=false;if(!approved&&dirtyForms().length){event.preventDefault();event.returnValue=''}});
 language.addEventListener('change',()=>{if(busy||!reconcile()){language.value=lastLocale;return}lastLocale=language.value;epoch++;translate();changeLinks?.relabel();void changeLinks?.refresh()});
 $('refresh').addEventListener('click',()=>void transition(loadOrganizations));
 translate();void task(start);
}
