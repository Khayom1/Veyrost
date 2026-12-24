// Shared persistence is reached only through the admitted private APIs.
export function projectClient(bindTeamLanguage,scopeHintFactory){
 'use strict';
 const $=id=>document.getElementById(id),language=$('language');
 language.value=['tg','ru'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 bindTeamLanguage(language);
 const scopeHint=scopeHintFactory();
 const t=(en,ru,tg)=>({en,ru,tg}[language.value]||en);
 const stages=['backlog','active','review','done'],priorities=['low','normal','high','urgent'];
 const helpPrefix='[Help] ', helpTitleLimit=160-helpPrefix.length;
 const isHelp=issue=>issue.title.startsWith(helpPrefix)&&issue.title.length>helpPrefix.length;
 const issueTitle=issue=>isHelp(issue)?issue.title.slice(helpPrefix.length):issue.title;
 const helpLabel=()=>t('Help request','Просьба о помощи','Дархости кумак');
 const stage=s=>({backlog:t('Backlog','Очередь','Навбат'),active:t('In progress','В работе','Дар иҷро'),review:t('In review','На проверке','Дар санҷиш'),done:t('Done','Готово','Анҷомшуда')}[s]||s);
 const priority=p=>({low:t('Low','Низкий','Паст'),normal:t('Normal','Обычный','Муқаррарӣ'),high:t('High','Высокий','Баланд'),urgent:t('Urgent','Срочный','Фаврӣ')}[p]||p);
 const el=(tag,label,props={})=>Object.assign(document.createElement(tag),{textContent:label,...props});
 let organizations=[],orgId=null,projects=[],projectId=null,board=null,opened=null,after=0,commentAfter=0,query='',filter='',subject='',role='',busy=false,visible=true,resume=false,epoch=0,controller=new AbortController();
 const manager=()=>['owner','administrator','maintainer'].includes(role);
 const writer=()=>manager()||role==='developer';
 const commenter=()=>writer()||role==='reviewer';
 // At most one transient draft, bound to the current verified actor and project.
 // No browser storage, URL state, queued post, or drafts retained on departure.
 let helpDraft=null;
 // Only the live new-issue form that encountered an uncertain write is eligible for one read-only recheck.
 const interruptedIssues=new WeakMap();
 function discardHelpDraft(){
  if(helpDraft){helpDraft.title=helpDraft.body='';helpDraft.open=false;helpDraft=null}
  const panel=document.querySelector('.project-help');
  if(panel){for(const node of panel.querySelectorAll('input,textarea'))node.value='';panel.remove()}
 }
 function clear(){
  discardHelpDraft();
  organizations=[];orgId=null;projects=[];projectId=null;board=opened=null;subject='';role='';after=commentAfter=0;query=filter='';
  for(const input of document.querySelectorAll('input,textarea'))input.value='';
  for(const id of ['orgs','projects','project','issue','create-project'])$(id).replaceChildren();
 }
 window.addEventListener('pagehide',()=>{visible=false;epoch++;controller.abort();clear()});
 window.addEventListener('pageshow',event=>{if(event.persisted){visible=true;controller=new AbortController();if(busy){resume=true;return}void task(loadOrganizations)}});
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
   return JSON.parse(body+decoder.decode());
  }finally{clearTimeout(timer);pageSignal.removeEventListener('abort',stop);try{await reader?.cancel()}catch{}try{reader?.releaseLock()}catch{}}
 }
 async function task(fn,{write=false}={}){
  if(busy||!visible)return;
  busy=true;$('status').textContent=t('Working…','Выполняется…','Иҷро мешавад…');
  document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=true);
  try{await fn();if(visible)$('status').textContent=write?
   t('Saved and up to date.','Сохранено и обновлено.','Захира ва нав карда шуд.'):
   t('Up to date.','Обновлено.','Нав карда шуд.')}
  catch(error){
   if(!visible)return;
   if(error.message==='ACCESS_DENIED')clear();
   $('status').textContent={
    ACCESS_DENIED:t('Access denied. Refresh your Account session or ask an organization owner to check membership.','Доступ запрещён. Обновите сессию Account или попросите владельца проверить членство.','Дастрасӣ рад шуд. Сессияи Account-ро нав кунед ё аз соҳиб санҷиши аъзогиро пурсед.'),
    CONFLICT:t('Another member changed this project. Your form remains here; refresh and review before saving again.','Другой участник изменил проект. Форма сохранена на экране; обновите и проверьте данные перед повтором.','Узви дигар лоиҳаро тағйир дод. Майдонҳо дар экран мемонанд; пеш аз такрор нав карда санҷед.'),
    CAPACITY:t('The request or project limit was reached. Existing records are retained.','Достигнут лимит запросов или проекта. Записи сохранены.','Ҳадди дархост ё лоиҳа расид. Сабтҳо нигоҳ дошта мешаванд.'),
    INVALID_ARGUMENTS:t('Check the form fields.','Проверьте поля формы.','Майдонҳоро санҷед.'),
    ISSUE_SAVED:t('Issue saved. Refresh the board before making more changes.','Задача сохранена. Обновите доску перед следующими изменениями.','Масъала сабт шуд. Пеш аз тағйири дигар тахтаро нав кунед.'),
    PROJECT_SAVED:t('Project saved. Refresh to open it.','Проект сохранён. Обновите страницу, чтобы открыть его.','Лоиҳа захира шуд. Барои кушодани он саҳифаро нав кунед.'),
   HELP_SAVED:t('Help request saved. Refresh to open it.','Просьба о помощи сохранена. Обновите страницу, чтобы открыть её.','Дархости кумак сабт шуд. Барои кушодан саҳифаро нав кунед.')
   }[error.message]||t('Could not confirm the operation. Refresh before retrying.','Не удалось подтвердить операцию. Обновите перед повтором.','Амал тасдиқ нашуд. Пеш аз такрор нав кунед.');
  }finally{
   busy=false;if(visible)document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=false);
   if(resume&&visible){resume=false;queueMicrotask(()=>void task(loadOrganizations))}
  }
 }
 const button=(label,fn)=>{const b=el('button',label,{type:'button'});b.addEventListener('click',()=>void task(fn));return b};
 function form(legend,fields,submit,label,{write=true}={}){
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
  f.addEventListener('submit',event=>{event.preventDefault();const values=Object.fromEntries(new FormData(f));void task(()=>submit(values,f),{write})});
  return f;
 }
 const option=(value,label)=>({value,label});
 const none=()=>option('',t('None','Нет','Нест'));
 async function loadOrganizations(){
  const data=await call({action:'list'},true);
  if(subject&&data.subjectId!==subject)clear();
  organizations=data.organizations;subject=data.subjectId;
  const version=epoch,requested=await scopeHint.consume(subject,organizations);
  if(!visible||version!==epoch)throw Error('STALE');
  if(requested!==null||!organizations.some(o=>o.id===orgId)){discardHelpDraft();
   // Unmatched or expired handoffs never guess another company's board. Direct
   // entry with multiple organizations also asks for an explicit selection.
   orgId=requested||((requested===null&&organizations.length===1)?organizations[0].id:null);
   projects=[];role='';projectId=null;board=opened=null;
  }
  if(orgId)await loadProjects();render();
 }
 async function loadProjects(){
  const data=await call({action:'list',orgId});
  if(data.subjectId!==subject)throw Error('ACCESS_DENIED');
  projects=data.projects;role=data.role;
  if(!writer())discardHelpDraft();
  if(!projects.some(p=>p.id===projectId)){discardHelpDraft();projectId=null;board=opened=null}
  if(projectId)await loadBoard();
 }
 async function readBoard(id,offset){
  const organization=orgId,actor=subject;
  // A search is scoped to the selected project. Don't send an old search to a
  // different board, or discard it unless the new board actually opens.
  const sameProject=id===projectId;
  const result=await call({action:'board',orgId:organization,projectId:id,after:offset,query:sameProject?query:'',status:sameProject?filter:''});
  if(result.subjectId!==actor||subject!==actor)throw Error('ACCESS_DENIED');
  if(orgId!==organization||result.project?.id!==id||result.project?.orgId!==organization)throw Error('UNAVAILABLE');
  return result;
 }
 function setBoard(result){
  board=result;role=board.role;
  if(!writer()||board.project.archived)discardHelpDraft();
 }
 async function loadBoard(){
  setBoard(await readBoard(projectId,after));
  if(opened){opened=await call({action:'issue',orgId,projectId,issueId:opened.issue.id,after:commentAfter})}
 }
 function focusProject(){$('project-heading')?.focus()}
 function showProject(id,next){
  // Only commit the new write target after its board has been read for
  // the same authorized account and company. Until then keep the old view.
  discardHelpDraft();projectId=id;after=commentAfter=0;query=filter='';opened=null;
  setBoard(next);render();focusProject();
 }
 async function activateProject(id){showProject(id,await readBoard(id,0))}
 async function createProject(fields){
  const result=await call({action:'create',orgId,...fields});
  try{
   const listed=await call({action:'list',orgId});
   if(listed.subjectId!==subject)throw Error('ACCESS_DENIED');
   if(!listed.projects.some(p=>p.id===result.projectId))throw Error('UNAVAILABLE');
   const next=await readBoard(result.projectId,0);
   projects=listed.projects;
   showProject(result.projectId,next);
  }catch(error){
   if(['ACCESS_DENIED','STALE'].includes(error.message))throw error;
   throw Error('PROJECT_SAVED');
  }
 }
 async function createIssue(values,submitted){
  const ownerProject=projectId;
  const proof={subject,orgId,projectId,role,revision:board.project.revision};
  interruptedIssues.delete(submitted);
  let result;
  try{
   result=await call({action:'create_issue',orgId,projectId,revision:proof.revision,draftSubject:proof.subject,...values});
   if(typeof result?.issueId!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(result.issueId))throw Error('UNAVAILABLE');
  }
  catch(error){
   if(visible&&submitted.isConnected&&!['ACCESS_DENIED','STALE','CONFLICT','CAPACITY','INVALID_ARGUMENTS'].includes(error.message))
    interruptedIssues.set(submitted,proof);
   throw error;
  }
  // A valid create receipt confirms the write independently of the following list and detail reads.
  submitted.elements.title.value=submitted.elements.body.value='';opened=null;commentAfter=0;
  try{
   await loadProjects();render();
   if(projectId!==ownerProject||!board)throw Error('UNAVAILABLE');
   opened=await call({action:'issue',orgId,projectId,issueId:result.issueId,after:0});renderIssue();$('issue-heading')?.focus();
  }catch(error){
   if(error.message==='ACCESS_DENIED'||error.message==='STALE')throw error;
   throw Error('ISSUE_SAVED');
  }
 }
 async function mutate(action,values={}){
  const result=await call({action,orgId,projectId,revision:board.project.revision,...values});
  await loadProjects();render();return result;
 }
 function issueFields(issue={}){
  issue=issue||{};
  const former=issue.assignee&&!board.members.some(m=>m.subjectId===issue.assignee)?[option(issue.assignee,t('Former member · ','Бывший участник · ','Узви собиқ · ')+issue.assignee)]:[];
  return [
   ['title',t('Title','Заголовок','Сарлавҳа'),'text',issue.title?issueTitle(issue):'',null,issue.title&&isHelp(issue)?helpTitleLimit:160],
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
   if(issue&&isHelp(issue)){
    if(!d.title.trim())throw Error('INVALID_ARGUMENTS');
    d.title=helpPrefix+d.title.trim();
   }
   await submit({...d,assignee:d.assignee||null,milestoneId:d.milestoneId||null,labelIds},f);
  });
  f.elements.body.required=false;
  if(!issue)f.id='new-issue-form';
  const group=el('fieldset','');group.append(el('legend',t('Labels (up to eight)','Метки (до восьми)','Нишонаҳо (то ҳашт)')));
  for(const label of board.labels){
   const wrap=el('label',label.name),input=el('input','',{name:'labelIds',type:'checkbox',value:label.id,checked:(issue?.labelIds||[]).includes(label.id)});
   wrap.prepend(input);group.append(wrap);
  }
  f.firstElementChild.insertBefore(group,f.querySelector('button[type="submit"]'));return f;
 }
 function askForHelp(project){
  if(helpDraft?.subject!==subject||helpDraft?.orgId!==orgId||helpDraft?.projectId!==project.id)
   helpDraft={subject,orgId,projectId:project.id,title:'',body:'',open:false};
  const draft=helpDraft;
  const org=organizations.find(item=>item.id===orgId)?.name||'';
  const scope=el('p',t(
   'Visible to members of '+org+' with access to '+project.name+'. This is not public.',
   'Видно участникам организации '+org+' с доступом к проекту '+project.name+'. Публикации нет.',
   'Танҳо аъзои «'+org+'» бо дастрасӣ ба лоиҳаи «'+project.name+'» онро мебинанд. Ин оммавӣ нест.'
  ),{id:'help-audience'});
  const panel=el('details','',{className:'project-help',open:draft.open});
  const current=()=>visible&&helpDraft===draft&&panel.isConnected;
  panel.append(el('summary',t('Ask for help','Попросить о помощи','Кумак пурсидан')),scope);
  const f=form(helpLabel(),[
   ['title',t('What are you stuck on?','С чем нужна помощь?','Дар чӣ кумак лозим аст?'),'text',draft.title,null,helpTitleLimit],
   ['body',t('What happened, what have you tried, and what would help?','Что случилось, что вы уже пробовали и какая помощь нужна?','Чӣ шуд, чиро санҷидед ва чӣ кумак лозим аст?'),'textarea',draft.body,null,4000]
  ],async(d,submitted)=>{
   const title=d.title.trim();
   if(!title||!d.body.trim())throw Error('INVALID_ARGUMENTS');
   // Same authorization, revision, limits, and persisted issue as the board.
   const result=await call({action:'create_issue',orgId,projectId,revision:board.project.revision,draftSubject:draft.subject,
    title:helpPrefix+title,body:d.body,status:'backlog',priority:'normal',assignee:null,milestoneId:null,labelIds:[]});
   draft.title=draft.body='';
   draft.open=false;
   submitted.elements.title.value=submitted.elements.body.value='';
   panel.open=false;
   opened=null;after=commentAfter=0;query=filter='';
   try{
    await loadBoard();
    opened=await call({action:'issue',orgId,projectId,issueId:result.issueId,after:0});
    render();$('issue-heading').focus();
   }catch(error){
    if(error.message==='ACCESS_DENIED'||error.message==='STALE')throw error;
    throw Error('HELP_SAVED');
   }
  },t('Post to this project','Отправить в этот проект','Дар ин лоиҳа фиристодан'));
  f.setAttribute('aria-describedby','help-audience');
  f.addEventListener('input',()=>{if(current()){draft.title=f.elements.title.value;draft.body=f.elements.body.value;draft.open=panel.open}});
  panel.addEventListener('toggle',()=>{if(current())draft.open=panel.open});
  const hint=el('p',t('Replies appear as comments on the request. Don’t include passwords or private keys.',
   'Ответы появятся в комментариях. Не указывайте пароли или закрытые ключи.',
   'Ҷавобҳо дар шарҳҳои дархост пайдо мешаванд. Рамзҳо ё калидҳои махфиро нафиристед.'));
  f.firstElementChild.insertBefore(hint,f.firstElementChild.children[1]);
  panel.append(f);return panel;
 }
 function render(){
  if(!visible)return;
  $('orgs').replaceChildren();
  if(organizations.length){
   const select=el('select','',{id:'organization-select'});select.setAttribute('aria-label',t('Organization','Организация','Ташкилот'));
   if(!orgId){const prompt=el('option',t('Choose a company or team','Выберите компанию или команду','Ширкат ё дастаро интихоб кунед'),{value:'',disabled:true});select.append(prompt);}
   for(const o of organizations)select.append(el('option',o.name,{value:o.id}));select.value=orgId||'';
   select.addEventListener('change',()=>void task(async()=>{
    discardHelpDraft();orgId=select.value;projectId=null;board=opened=null;after=0;
    await loadProjects();render();$('organization-select')?.focus();
   }));
   $('orgs').append(select);
  }else if(subject){
   $('orgs').append(el('p',t(
    'Create or join a team from your Studio workspace to see shared projects here.',
    'Создайте команду или вступите в неё в рабочем пространстве Studio, чтобы увидеть здесь общие проекты.',
    'Дар фазои кории Studio даста созед ё ба даста ҳамроҳ шавед, то лоиҳаҳои муштаракро дар ин ҷо бинед.'
   )),el('a',t('Open Studio workspace','Открыть рабочее пространство Studio','Кушодани фазои кории Studio'),{href:'/workspace-start#lang='+language.value}));
  }
  $('create-project').replaceChildren();
  if(orgId&&manager())$('create-project').append(form(t('Create shared project','Создать общий проект','Сохтани лоиҳаи муштарак'),[
   ['name',t('Name','Название','Ном'),'text','',null,80],['description',t('Description','Описание','Тавсиф'),'text','',null,500]
  ],createProject,t('Create project','Создать проект','Сохтани лоиҳа')));
  const list=$('projects');list.replaceChildren();
  for(const p of projects){
   const current=board?.project.id===p.id&&projectId===p.id;
   const pick=el('button',p.name+(p.archived?' · '+t('Archived','Архив','Бойгонӣ'):''),{type:'button'});
   if(current)pick.setAttribute('aria-current','true');
   pick.addEventListener('click',()=>{
    if(!visible||busy)return;
    if(board?.project.id===p.id&&projectId===p.id){focusProject();return;}
    void task(()=>activateProject(p.id));
   });
   list.append(pick);
  }
  if(orgId&&!projects.length){
   list.append(el('p',t('No shared projects.','Общих проектов нет.','Лоиҳаи муштарак нест.')));
   list.append(el('p',manager()?t(
    'Create the first shared project to start adding tasks.','Создайте первый общий проект, чтобы добавлять задачи.','Барои иловаи вазифаҳо лоиҳаи аввалини муштаракро созед.'
   ):t(
    'Ask a team manager to create the first shared project.','Попросите руководителя команды создать первый общий проект.','Аз роҳбари даста хоҳиш кунед, ки лоиҳаи аввалини муштаракро созад.'
   )));
  }
  const area=$('project');area.replaceChildren();$('issue').replaceChildren();if(!board)return;
  const p=board.project;area.append(el('h2',p.name,{id:'project-heading',tabIndex:-1}),el('p',p.description));
  if(p.archived)area.append(el('p',t('Archived project: records are read-only.','Архивный проект: записи доступны для чтения.','Лоиҳаи бойгонӣ: сабтҳо танҳо барои хондананд.')));
  if(writer()&&!p.archived)area.append(askForHelp(p));
  if(manager())area.append(form(t('Project settings','Настройки проекта','Танзимоти лоиҳа'),[
   ['name',t('Name','Название','Ном'),'text',p.name,null,80],['description',t('Description','Описание','Тавсиф'),'text',p.description,null,500],
   ['archived',t('Archive','Архив','Бойгонӣ'),'select',String(p.archived),[option('false',t('Active','Активный','Фаъол')),option('true',t('Archived','В архиве','Дар бойгонӣ'))]]
  ],d=>mutate('settings',{...d,archived:d.archived==='true'})));
  area.append(form(t('Search issues','Поиск задач','Ҷустуҷӯи масъалаҳо'),[
   ['query',t('Literal text','Точный текст','Матни айнӣ'),'text',query,null,80],
   ['status',t('Status','Статус','Ҳолат'),'select',filter,[option('',t('All','Все','Ҳама')),...stages.map(s=>option(s,stage(s)))]]
  ],async d=>{query=d.query;filter=d.status;after=0;await loadBoard();render()},t('Search','Найти','Ҷустуҷӯ'),{write:false}));
  if(!board.issues.length)area.append(el('p',query||filter?t(
   'No tasks match this search or status.','Нет задач, подходящих под этот поиск или статус.','Ягон вазифа ба ин ҷустуҷӯ ё ҳолат мувофиқ нест.'
  ):after>0?t('No tasks on this page.','На этой странице нет задач.','Дар ин саҳифа вазифае нест.'):
  writer()&&!p.archived?t(
   'No tasks yet. Use New issue below to add the first one.','Задач пока нет. Воспользуйтесь формой «Новая задача» ниже.','Ҳанӯз вазифае нест. Бо «Масъалаи нав» вазифаи аввалро илова кунед.'
  ):t('No tasks yet.','Задач пока нет.','Ҳанӯз вазифае нест.')));
  const columns=el('div','',{className:'board'});area.append(columns);
  for(const status of stages){
   const column=el('section','',{className:'column'});column.append(el('h3',stage(status)));
   for(const issue of board.issues.slice(0,32).filter(i=>i.status===status)){
    const card=el('article',''),help=isHelp(issue);
    const openIssue=button('#'+issue.number+' '+issueTitle(issue),async()=>{
     commentAfter=0;opened=await call({action:'issue',orgId,projectId,issueId:issue.id,after:0});renderIssue();
     // Opening private help reveals details far below the board. Follow the activation,
     // but don't take focus back from a different control chosen while the read was pending.
     if(help&&(document.activeElement===document.body||document.activeElement===openIssue))$('issue-heading')?.focus();
    });
    card.append(openIssue,el('p',priority(issue.priority)));
    if(help){
     const badge=el('span',helpLabel(),{id:'project-help-type-'+issue.number,className:'label project-help-badge'});
     openIssue.setAttribute('aria-describedby',badge.id);card.append(badge);
    }
    for(const id of issue.labelIds){const label=board.labels.find(l=>l.id===id);if(label)card.append(el('span',label.name,{className:'label'}))}
    column.append(card);
   }
   columns.append(column);
  }
  if(after>0)area.append(button(t('First page','Первая страница','Саҳифаи аввал'),async()=>{after=0;await loadBoard();render()}));
  if(board.issues.length>32)area.append(button(t('Next issues','Следующие задачи','Масъалаҳои баъдӣ'),async()=>{after=board.issues[31].number;await loadBoard();render()}));
  if(writer()&&!p.archived)area.append(issueForm(t('New issue','Новая задача','Масъалаи нав'),null,createIssue));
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
  for(const event of board.events){
   const row=el('li',''),stamp=el('span',event.revision+' · '+(actions[event.action]||event.action)+' · '+event.actor+' · '+new Date(event.at).toLocaleString(),{id:'project-activity-'+event.revision});
   row.append(stamp);
   // The board can be filtered or paginated. A reply already identifies its exact
   // discussion, even when that issue has no visible card. Keep IDs out of URLs.
   if((event.action==='comment'||event.action==='edit_comment')&&event.issueId){
    const open=button(t('Open discussion','Открыть обсуждение','Кушодани муҳокима'),async()=>{
     const next=await call({action:'issue',orgId,projectId,issueId:event.issueId,after:0});
     if(next.issue?.id!==event.issueId)throw Error('UNAVAILABLE');
     opened=next;commentAfter=0;renderIssue();
     if(document.activeElement===document.body||document.activeElement===open)$('issue-comments-heading')?.focus();
    });
    open.setAttribute('aria-describedby',stamp.id);row.append(' ',open);
   }
   events.append(row);
  }
  area.append(events);renderIssue();
 }
 function renderIssue(){
  const area=$('issue');area.replaceChildren();if(!visible||!opened||!board)return;
  const issue=opened.issue;
  area.append(el('h2','#'+issue.number+' '+issueTitle(issue),{id:'issue-heading',tabIndex:-1}));
  if(isHelp(issue))area.append(el('span',helpLabel(),{className:'label project-help-badge'}));
  area.append(el('pre',issue.body));
  if(writer()&&!board.project.archived)area.append(issueForm(t('Edit issue','Изменить задачу','Иваз кардани масъала'),issue,d=>mutate('edit_issue',{...d,issueId:issue.id,issueRevision:issue.revision})));
  const discussion=el('h3',t('Comments','Комментарии','Шарҳҳо'),{id:'issue-comments-heading',tabIndex:-1});
  discussion.setAttribute('aria-describedby','issue-heading');area.append(discussion);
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
 }
 function translate(){
  document.documentElement.lang=language.value;
  $('heading').textContent=t('Shared projects and issues','Общие проекты и задачи','Лоиҳаҳо ва масъалаҳои муштарак');
  $('description').textContent=t('Organization members share saved projects. Changes require Save. Save edits before refreshing. After an interrupted task submission, refresh to check the board before trying again. Help drafts stay in this project until you leave.','Участники организации работают с сохранёнными проектами. Изменения нужно сохранять. Сохраняйте правки до обновления. Если отправка задачи прервалась, обновите доску перед повтором. Черновик просьбы о помощи остаётся до выхода из проекта.','Аъзоён дар лоиҳаҳои муштарак кор мекунанд. Тағйиротро захира кунед. Пеш аз навсозӣ таҳрирҳоро сабт кунед. Агар фиристодани вазифа қатъ шавад, пеш аз такрор тахтаро нав кунед. Пешнависи дархости кумак то баромадан аз лоиҳа мемонад.');
  $('refresh').textContent=t('Refresh','Обновить','Нав кардан');render();
 }
 language.addEventListener('change',()=>{epoch++;translate()});
 $('refresh').addEventListener('click',()=>void task(async()=>{
  const previous=$('new-issue-form'),proof=interruptedIssues.get(previous),start=epoch;
  await loadOrganizations();
  const next=$('new-issue-form');
  if(!proof||!next||!visible||epoch!==start||subject!==proof.subject||orgId!==proof.orgId||
   projectId!==proof.projectId||role!==proof.role||!writer()||board?.project.archived||board?.project.revision!==proof.revision)return;
  // A changed board might already contain the task. Never replay a write or restore into a different revision.
  // Keep only values offered by the newly authorized form (members can change independently of the board).
  for(const field of next.querySelectorAll('[name]')){
   if(field.type==='checkbox'){
    field.checked=Array.from(previous.querySelectorAll('input[type="checkbox"]')).some(old=>old.value===field.value&&old.checked);
   }else{
    const old=previous.elements.namedItem(field.name);
    if(old&&(field.tagName!=='SELECT'||Array.from(field.options).some(o=>o.value===old.value)))field.value=old.value;
   }
  }
 }));
 translate();void task(loadOrganizations);
}
