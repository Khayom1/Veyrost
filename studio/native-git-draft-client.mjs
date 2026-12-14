// This browser is an explicit private draft client. Only the backend creates
// canonical Git objects; no browser storage is a repository or session store.
export function draftClient(){
 const $=id=>document.getElementById(id),lang=$('language');
 const words={
 title:['Canonical Git editor','Редактор канонического Git','Муҳаррири Git-и аслӣ'],
 intro:['Private cloud drafts are separate from Git history. Save, stage and commit to an existing unprotected branch. Text editing is limited to16 KiB per file.','Приватные облачные черновики отделены от истории Git. Сохраните, подготовьте и зафиксируйте изменения в существующей незащищённой ветке. Текстовый файл — до16 КиБ.','Лоиҳаҳои хусусии абрӣ аз таърихи Git ҷудоанд. Тағйиротро захира, омода ва ба шохаи мавҷудаи муҳофизатнашуда commit кунед. Ҳаҷми файли матнӣ то16 КиБ аст.'],
 createBranch:['Create branch','Создать ветку','Эҷоди шоха'],baseBranch:['Source branch','Исходная ветка','Шохаи манбаъ'],branchName:['New branch name','Имя новой ветки','Номи шохаи нав'],
 repositories:['Repository','Репозиторий','Репозиторий'],branch:['Branch','Ветка','Шоха'],open:['Open private draft','Открыть приватный черновик','Кушодани лоиҳаи хусусӣ'],
 available:['Your saved drafts','Ваши сохранённые черновики','Лоиҳаҳои захирашудаи шумо'],none:['No saved draft.','Сохранённых черновиков нет.','Лоиҳаи захирашуда нест.'],
 noBranch:['Choose an unprotected branch or explicitly create one from a pinned existing branch.','Выберите незащищённую ветку или явно создайте её от выбранной существующей ветки.','Шохаи муҳофизатнашударо интихоб кунед ё онро аз шохаи интихобшудаи мавҷуда эҷод намоед.'],
 refresh:['Refresh repositories and drafts','Обновить репозитории и черновики','Нав кардани репозиторийҳо ва лоиҳаҳо'],
 saved:['Saved to your private draft.','Сохранено в вашем приватном черновике.','Дар лоиҳаи хусусии шумо захира шуд.'],
 working:['Working…','Выполняется…','Дар ҳоли иҷро…'],unsaved:['Unsaved edits. Autosave is pending.','Есть несохранённые изменения. Ожидается автосохранение.','Тағйироти захиранашуда мавҷуд аст. Захираи худкор интизор аст.'],
 busyError:['The backend is busy. Retry.','Сервер занят. Повторите.','Сервер банд аст. Такрор кунед.'],
 conflict:['The draft or branch changed. Your unsaved text is preserved on this page. Copy it before explicitly reloading.','Черновик или ветка изменились. Несохранённый текст оставлен на странице. Скопируйте его перед явной перезагрузкой.','Лоиҳа ё шоха тағйир ёфт. Матни захиранашуда дар ин саҳифа нигоҳ дошта шуд. Пеш аз бозборкунӣ онро нусхабардорӣ кунед.'],
 denied:['The live session or write permission is unavailable. Sign in again and refresh.','Активная сессия или право записи недоступны. Войдите снова и обновите.','Сессияи фаъол ё иҷозати навиштан дастнорас аст. Аз нав ворид шуда, навсозӣ кунед.'],
 invalid:['The file, path, staging selection or request is invalid. No Git update was published.','Файл, путь, подготовленные изменения или запрос недопустимы. Обновление Git не опубликовано.','Файл, роҳ, тағйироти омодашуда ё дархост нодуруст аст. Навсозии Git нашр нашуд.'],
 capacity:['A storage, file, history or audit limit was reached. Reduce the draft or discard it.','Достигнут предел файла, хранилища, истории или аудита. Уменьшите черновик или удалите его.','Ҳадди файл, захира, таърих ё аудит расид. Ҳаҷми лоиҳаро кам кунед ё онро ҳазф намоед.'],
 failed:['The operation could not be confirmed. Reload the saved draft before retrying a commit.','Операция не подтверждена. Перед повтором фиксации загрузите сохранённый черновик.','Амалиёт тасдиқ нашуд. Пеш аз такрори commit лоиҳаи захирашударо боз кунед.'],
 timeout:['The request timed out. Reload the saved draft to check its outcome.','Время ожидания истекло. Загрузите сохранённый черновик, чтобы проверить результат.','Муҳлати интизорӣ гузашт. Барои санҷидани натиҷа лоиҳаи захирашударо боз кунед.'],
 base:['Base commit','Базовый коммит','Commit-и асосӣ'],version:['Draft version','Версия черновика','Версияи лоиҳа'],
 stale:['The saved base is stale. Refresh pins only if this branch has not moved; otherwise copy changes and reopen deliberately.','Сохранённая база устарела. Обновите привязку, только если ветка не сдвинулась; иначе скопируйте изменения и откройте заново.','Асоси захирашуда кӯҳна шудааст. Танҳо агар шоха тағйир наёфта бошад, пайвандро нав кунед; вагарна тағйиротро нусхабардорӣ карда аз нав кушоед.'],
 reload:['Reload saved draft','Загрузить сохранённый черновик','Бозбор кардани лоиҳаи захирашуда'],confirmReload:['Discard unsaved edits when reloading','Удалить несохранённые изменения при загрузке','Ҳангоми бозборкунӣ тағйироти захиранашударо партофтан'],
 refreshPins:['Refresh unchanged branch pins','Обновить привязку неизменённой ветки','Нав кардани пайванди шохаи тағйирнаёфта'],
 save:['Save draft now','Сохранить черновик сейчас','Ҳоло захира кардани лоиҳа'],
 discard:['Discard private draft','Удалить приватный черновик','Ҳазфи лоиҳаи хусусӣ'],confirmDiscard:['Confirm discarding this draft; canonical Git is retained','Подтвердить удаление черновика; Git сохранится','Ҳазфи лоиҳаро тасдиқ кунед; Git нигоҳ дошта мешавад'],
 files:['Repository files','Файлы репозитория','Файлҳои репозиторий'],up:['Parent directory','Родительский каталог','Ҷузвдони болоӣ'],more:['More files','Ещё файлы','Файлҳои бештар'],
 editor:['File content','Содержимое файла','Мазмуни файл'],choose:['Select a file or create one.','Выберите или создайте файл.','Файлро интихоб ё эҷод кунед.'],
 readonly:['This file is read-only here. Binary and large files retain their original object IDs; a binary rename or removal can be staged.','Здесь файл доступен только для чтения. Двоичные и крупные файлы сохраняют исходные идентификаторы объектов; переименование или удаление можно подготовить.','Ин файл дар ин ҷо танҳо барои хондан аст. Файлҳои дуӣ ва калон ID-и аслии худро нигоҳ медоранд; тағйири ном ё ҳазфро омода кардан мумкин аст.'],
 create:['Create file','Создать файл','Эҷоди файл'],path:['New file path','Путь нового файла','Роҳи файли нав'],rename:['Rename file','Переименовать файл','Тағйири номи файл'],target:['New path','Новый путь','Роҳи нав'],
 remove:['Remove file from draft','Удалить файл в черновике','Ҳазфи файл дар лоиҳа'],
 changes:['Draft changes','Изменения черновика','Тағйироти лоиҳа'],empty:['No draft changes.','Изменений нет.','Тағйирот нест.'],
 stage:['Stage change','Подготовить изменение','Омода кардани тағйирот'],unstage:['Unstage change','Убрать из подготовки','Баровардан аз омодагӣ'],
 staged:['Staged','Подготовлено','Омода'],unstaged:['Unstaged','Не подготовлено','Омоданашуда'],
 revert:['Revert draft change','Отменить изменение черновика','Бекор кардани тағйироти лоиҳа'],view:['View draft file','Показать файл черновика','Дидани файли лоиҳа'],
 allDiff:['Preview all changes','Просмотреть все изменения','Дидани ҳамаи тағйирот'],stagedDiff:['Preview staged changes','Просмотреть подготовленные изменения','Дидани тағйироти омодашуда'],
 preview:['Git diff preview','Предпросмотр Git diff','Пешнамоиши Git diff'],message:['Commit message','Сообщение коммита','Паёми commit'],
 attribution:['New commits use VEYROST Studio <review@studio.veyrost.invalid> as author and committer. Your Account identity is recorded only in private audit.','Автор и создатель новых коммитов: VEYROST Studio <review@studio.veyrost.invalid>. Идентификатор Account записывается только в приватный аудит.','Муаллиф ва сабткунандаи commit-ҳои нав VEYROST Studio <review@studio.veyrost.invalid> аст. Шахсияти Account танҳо дар аудити хусусӣ сабт мешавад.'],
 commit:['Commit staged changes','Зафиксировать подготовленные изменения','Commit кардани тағйироти омодашуда'],
 committed:['Canonical commit created','Канонический коммит создан','Commit-и аслӣ сохта шуд'],audit:['Private draft audit','Аудит приватного черновика','Аудити лоиҳаи хусусӣ'],
 createKind:['Create','Создание','Эҷод'],writeKind:['Edit','Изменение','Таҳрир'],renameKind:['Rename','Переименование','Тағйири ном'],removeKind:['Remove','Удаление','Ҳазф']
 };
 let repos=[],drafts=[],current=null,changes=[],entries=[],dir='',nextOffset=null,selected=null,preview='',committed='';
 let dirty=false,paused=false,busy=false,conflicted=false,epoch=0,serial=0,localVersion=0,controller=null,autosave=null,statusKey='saved';
 let repoChoice='',refChoice='';const form={};
 const languageIndex=()=>Math.max(0,['en','ru','tg'].indexOf(lang.value)),t=key=>words[key]?.[languageIndex()]||key;
 const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 const row=()=>node('div',null,{class:'row'});
 function button(key,fn,disabled=false){const b=node('button',t(key),{type:'button'});b.disabled=busy||disabled;b.onclick=fn;return b;}
 function field(title,id,type='text'){const label=node('label',t(title)),input=node('input',null,{id,type,'aria-label':t(title)});
  if(type==='checkbox'){input.checked=form[id]===true;input.onchange=()=>{form[id]=input.checked;};}
  else{input.value=form[id]||'';input.oninput=()=>{form[id]=input.value;};}
  label.append(input);return {label,input};}
 function group(key){const f=node('fieldset');f.append(node('legend',t(key)));return f;}
 const inputChanges=()=>changes.map(c=>({id:c.id,kind:c.kind,path:c.path,target:c.target,content:c.content}));
 const generation=()=>({epoch,serial});
 const currentTask=g=>g.epoch===epoch&&g.serial===serial;
 function status(){ $('status').textContent=t(busy?'working':dirty&&!paused?'unsaved':statusKey)+(committed?' — '+t('committed')+': '+committed:''); }
 async function api(value,c,g){
  const response=await fetch('/api/native-draft',{method:'POST',credentials:'same-origin',redirect:'error',signal:c.signal,
   headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  const reader=response.body?.getReader();if(!reader)throw Error('UNAVAILABLE');
  const parts=[];let bytes=0;
  try{
   while(true){const item=await reader.read();if(item.done)break;if((bytes+=item.value.length)>524288)throw Error('UNAVAILABLE');parts.push(item.value);}
  }finally{void reader.cancel().catch(()=>{});}
  if(!currentTask(g)||c.signal.aborted)throw Error('STALE');
  const all=new Uint8Array(bytes);let at=0;for(const part of parts){all.set(part,at);at+=part.length;}
  let valueOut;try{valueOut=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));}catch{throw Error('UNAVAILABLE')}
  if(!response.ok)throw Error(valueOut?.error||'UNAVAILABLE');
  return valueOut;
 }
 function wipe(){current=null;changes=[];entries=[];selected=null;preview='';committed='';dirty=false;paused=false;conflicted=false;localVersion=0;for(const key of Object.keys(form))delete form[key];}
 async function task(work){
  if(busy)return;
  clearTimeout(autosave);busy=true;controller=new AbortController();serial++;
  const c=controller,g=generation();let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;c.abort();},45000);draw();
  try{await work(c,g);if(currentTask(g)){paused=false;statusKey=dirty?'unsaved':'saved';}}
  catch(error){
   if(!currentTask(g))return;
   paused=true;
   const code=error.message;
   if(['AUTHENTICATION_REQUIRED','ACCESS_DENIED'].includes(code)){wipe();repos=[];drafts=[];statusKey='denied';}
   else if(code==='CONFLICT'){conflicted=true;statusKey='conflict';}
   else statusKey=timedOut?'timeout':code==='CAPACITY'?'capacity':code==='INVALID_ARGUMENTS'&&!committed?'invalid':code==='BUSY'?'busyError':'failed';
  }finally{
   clearTimeout(timer);
   if(currentTask(g)){busy=false;controller=null;draw();if(dirty&&!paused&&!conflicted)schedule();}
  }
 }
 function setCurrent(reply){if(current?.draft?.draftId!==reply.draft.draftId)for(const key of Object.keys(form))delete form[key];current=reply;changes=structuredClone(reply.draft.changes);dirty=false;paused=false;conflicted=false;localVersion++;preview='';}
 async function refresh(c,g){
  const [r,d]=await Promise.all([api({action:'repositories'},c,g),api({action:'list'},c,g)]);
  repos=r.repositories;drafts=d.drafts;
  if(!repos.some(r=>r.repositoryId===repoChoice))repoChoice=repos[0]?.repositoryId||'';
 }
 async function tree(c,g,offset=0){
  const reply=await api({action:'tree',draftId:current.draft.draftId,path:dir,offset},c,g);
  entries=offset?[...entries,...reply.entries]:reply.entries;nextOffset=reply.nextOffset;
 }
 async function load(id,c,g){
  setCurrent(await api({action:'get',draftId:id},c,g));selected=null;entries=[];dir='';nextOffset=null;committed='';
  if(!current.draft.stale)await tree(c,g);
 }
 async function save(c,g){
  if(!dirty||!current)return;
  const version=localVersion,value=await api({action:'save',draftId:current.draft.draftId,revision:current.draft.revision,changes:inputChanges()},c,g);
  current=value;
  if(localVersion===version){changes=structuredClone(value.draft.changes);dirty=false;}
 }
 function schedule(){clearTimeout(autosave);if(dirty&&!busy&&!paused&&!conflicted)autosave=setTimeout(()=>task(save),1000);}
 function changed(){dirty=true;paused=false;localVersion++;preview='';committed='';status();schedule();}
 const changeFor=path=>changes.find(c=>c.path===path);
 function currentContent(){const c=selected&&changeFor(selected.path);return c&&typeof c.content==='string'?c.content:selected?.content??'';}
 function editContent(value){
  if(busy||!current||!selected?.editable||conflicted||current.draft.stale)return;
  const old=changeFor(selected.path);
  if(old?.kind==='remove')return;
  if(old){old.content=value;old.staged=false;if(old.kind==='write'&&!selected.fromChange&&value===selected.content)changes=changes.filter(c=>c!==old);}
  else if(value!==selected.content)changes.push({id:crypto.randomUUID(),kind:'write',path:selected.path,target:null,content:value,mode:selected.entry.mode,baseOid:selected.entry.oid,staged:false});
  changed();drawChanges();
 }
 async function chooseFile(path,c,g){
  const value=await api({action:'file',draftId:current.draft.draftId,path},c,g);
  selected={path,entry:value.entry,content:value.text,editable:value.editable};preview='';
 }
 function chooseChange(change){
  selected={path:change.path,entry:{mode:change.mode,oid:change.baseOid},content:change.content,
   editable:typeof change.content==='string',fromChange:true};draw();
 }
 function editOperation(work){
  task(async(c,g)=>{work();changed();await save(c,g);});
 }
 function drawChoices(){
  const host=$('choices');host.replaceChildren();
  const controls=row(),rLabel=node('label',t('repositories')),rSelect=node('select',null,{id:'repository','aria-label':t('repositories')});
  for(const repo of repos){const option=node('option',repo.name,{value:repo.repositoryId});rSelect.append(option);}
  rSelect.value=repoChoice;rSelect.disabled=busy||dirty;
  rSelect.onchange=()=>{repoChoice=rSelect.value;refChoice='';drawChoices();};rLabel.append(rSelect);
  const bLabel=node('label',t('branch')),bSelect=node('select',null,{id:'branch','aria-label':t('branch')});
  const repo=repos.find(r=>r.repositoryId===repoChoice),refs=Object.keys(repo?.refs||{}).filter(ref=>ref!=='refs/heads/main'&&!repo.protectedRefs?.includes(ref));
  for(const ref of refs)bSelect.append(node('option',ref.slice(11),{value:ref}));
  if(!refs.includes(refChoice))refChoice=refs[0]||'';bSelect.value=refChoice;bSelect.disabled=busy||dirty;
  bSelect.onchange=()=>{refChoice=bSelect.value;};bLabel.append(bSelect);controls.append(rLabel,bLabel);
  controls.append(button('open',()=>task(async(c,g)=>{
   const reply=await api({action:'open',repositoryId:repo.repositoryId,revision:repo.revision,ref:refChoice,oid:repo.refs[refChoice]},c,g);
   setCurrent(reply);selected=null;dir='';await tree(c,g);await refresh(c,g);
  }),!repo||!refChoice||dirty));
  controls.append(button('refresh',()=>task(refresh),dirty));host.append(controls);
  if(!refs.length)host.append(node('p',t('noBranch')));
  const branchGroup=group('createBranch'),baseLabel=node('label',t('baseBranch')),baseSelect=node('select',null,{'aria-label':t('baseBranch'),id:'branch-base'});
  for(const source of Object.keys(repo?.refs||{}))baseSelect.append(node('option',source.slice(11),{value:source}));
  if(!Object.hasOwn(repo?.refs||{},form['branch-base']||''))form['branch-base']='refs/heads/main';
  baseSelect.value=form['branch-base'];baseSelect.disabled=busy||dirty;baseSelect.onchange=()=>{form['branch-base']=baseSelect.value;};baseLabel.append(baseSelect);
  const name=field('branchName','branch-name');name.input.maxLength=48;name.input.disabled=busy||dirty;
  branchGroup.append(baseLabel,name.label,button('createBranch',()=>{
   const baseRef=$('branch-base').value,ref='refs/heads/'+$('branch-name').value;
   task(async(c,g)=>{await api({action:'createBranch',repositoryId:repo.repositoryId,revision:repo.revision,baseRef,baseOid:repo.refs[baseRef],ref},c,g);
    form['branch-name']='';refChoice=ref;await refresh(c,g);});
  },!repo||dirty));host.append(branchGroup);
  host.append(node('h2',t('available')));
  if(!drafts.length)host.append(node('p',t('none')));
  const list=row();
  for(const d of drafts){const name=repos.find(r=>r.repositoryId===d.repositoryId)?.name||d.ref;
   const b=node('button',name+' — '+d.ref.slice(11),{type:'button'});b.disabled=busy||dirty;b.onclick=()=>task((c,g)=>load(d.draftId,c,g));list.append(b);}
  host.append(list);
 }
 function drawChanges(){
  const host=$('changes');if(!host)return;host.replaceChildren(node('h2',t('changes')));
  if(!changes.length)host.append(node('p',t('empty')));
  for(const change of changes){
   const article=node('article',null,{class:'change','data-change':change.id});
   article.append(node('h3',t(change.kind+'Kind')+': '+change.path+(change.target?' → '+change.target:'')),node('p',t(change.staged?'staged':'unstaged')));
   const controls=row(),denied=conflicted||current.draft.stale,locked=dirty||denied;
   if(change.kind!=='remove')controls.append(button('view',()=>chooseChange(change)));
   controls.append(button(change.staged?'unstage':'stage',()=>task(async(c,g)=>{
    setCurrent(await api({action:'stage',draftId:current.draft.draftId,revision:current.draft.revision,changeId:change.id,staged:!change.staged},c,g));
   }),locked));
   controls.append(button('revert',()=>editOperation(()=>{changes=changes.filter(c=>c.id!==change.id);if(selected?.path===change.path)selected=null;}),denied));
   article.append(controls);host.append(article);
  }
 }
 function drawWork(){
  const host=$('work');host.replaceChildren();host.hidden=!current;if(!current)return;
  const d=current.draft,repo=current.repository,locked=conflicted||d.stale;
  host.append(node('h2',repo.name+' — '+d.ref.slice(11)),node('p',t('base')+': '+d.baseOid+' · '+t('version')+': '+d.revision));
  if(d.stale)host.append(node('p',t('stale')));
  const actions=row(),confirmReload=field('confirmReload','confirm-reload','checkbox');
  actions.append(confirmReload.label,button('reload',()=>{if(dirty&&!$('confirm-reload').checked)return;task((c,g)=>load(d.draftId,c,g));}),
   button('save',()=>task(save),!dirty||locked),
   button('refreshPins',()=>task(async(c,g)=>{setCurrent(await api({action:'refresh',draftId:d.draftId,revision:d.revision},c,g));await tree(c,g);}),dirty||!d.stale||repo.refs[d.ref]!==d.baseOid));
  const confirmDiscard=field('confirmDiscard','confirm-discard','checkbox');
  actions.append(confirmDiscard.label,button('discard',()=>{if(!$('confirm-discard').checked)return;task(async(c,g)=>{
   await api({action:'discard',draftId:d.draftId,revision:d.revision},c,g);wipe();await refresh(c,g);
  });}));host.append(actions);
  const grid=node('div',null,{class:'grid'}),files=group('files'),filesBody=node('div',null,{class:'files'});
  files.append(node('p',dir||'/'));
  if(dir)files.append(button('up',()=>task(async(c,g)=>{dir=dir.split('/').slice(0,-1).join('/');await tree(c,g);}),dirty||locked));
  for(const entry of entries){
   const b=node('button',(entry.kind==='directory'?'▸ ':'')+entry.name,{type:'button'});
   b.disabled=busy||dirty||locked||!['directory','file'].includes(entry.kind);
   b.onclick=()=>task(async(c,g)=>{if(entry.kind==='directory'){dir=entry.path;await tree(c,g);}else await chooseFile(entry.path,c,g);});
   filesBody.append(b);
  }
  files.append(filesBody);
  if(nextOffset!==null)files.append(button('more',()=>task((c,g)=>tree(c,g,nextOffset)),dirty||locked));
  const panel=node('section'),editorGroup=group('editor');
  if(!selected)editorGroup.append(node('p',t('choose')));
  else{
   const change=changeFor(selected.path),path=change?.target||selected.path;
   editorGroup.append(node('h3',path));
   if(!selected.editable)editorGroup.append(node('p',t('readonly')));
   const label=node('label',t('editor')),editor=node('textarea',null,{id:'editor','aria-label':t('editor'),spellcheck:'false'});
   editor.value=currentContent();editor.readOnly=busy||locked||!selected.editable||change?.kind==='remove';
   editor.oninput=()=>editContent(editor.value);label.append(editor);editorGroup.append(label);
   if(form['rename-source']!==selected.path){form['rename-source']=selected.path;form['rename-target']=path;}
   const rename=group('rename'),target=field('target','rename-target');target.input.disabled=busy||locked;
   rename.append(target.label,button('rename',()=>editOperation(()=>{
    const next=$('rename-target').value,old=changeFor(selected.path);
    if(old?.kind==='create'){old.path=next;selected.path=next;old.staged=false;}
    else if(old){old.kind='rename';old.target=next;old.staged=false;}
    else changes.push({id:crypto.randomUUID(),kind:'rename',path:selected.path,target:next,content:null,mode:selected.entry.mode,baseOid:selected.entry.oid,staged:false});
   }),locked));editorGroup.append(rename);
   editorGroup.append(button('remove',()=>editOperation(()=>{
    const old=changeFor(selected.path);
    if(old?.kind==='create')changes=changes.filter(c=>c!==old);
    else if(old){old.kind='remove';old.target=null;old.content=null;old.staged=false;}
    else changes.push({id:crypto.randomUUID(),kind:'remove',path:selected.path,target:null,content:null,mode:selected.entry.mode,baseOid:selected.entry.oid,staged:false});
    selected=null;
   }),locked));
  }
  const create=group('create'),path=field('path','create-path');path.input.disabled=busy||dirty||locked;
  create.append(path.label,button('create',()=>editOperation(()=>{
   const file=$('create-path').value;form['create-path']='';changes.push({id:crypto.randomUUID(),kind:'create',path:file,target:null,content:'',mode:'100644',baseOid:null,staged:false});
   selected={path:file,entry:{mode:'100644',oid:null},content:'',editable:true};
  }),dirty||locked||changes.length>=16));
  panel.append(editorGroup,create);grid.append(files,panel);host.append(grid);
  const changeHost=node('section',null,{id:'changes'});host.append(changeHost);drawChanges();
  const review=group('preview'),buttons=row();
  for(const staged of [false,true])buttons.append(button(staged?'stagedDiff':'allDiff',()=>task(async(c,g)=>{
   preview=(await api({action:'preview',draftId:d.draftId,staged},c,g)).diff;
  }),dirty||locked));
  review.append(buttons,node('pre',preview,{id:'diff'}));host.append(review);
  const commit=group('commit'),message=field('message','commit-message');message.input.maxLength=120;message.input.disabled=busy||dirty||locked;
  commit.append(node('p',t('attribution')),message.label,button('commit',()=>{const value=$('commit-message').value;task(async(c,g)=>{
   const result=await api({action:'commit',draftId:d.draftId,revision:d.revision,message:value},c,g);
   setCurrent(result);committed=result.committedOid;form['commit-message']='';selected=null;entries=[];dir='';await tree(c,g);await refresh(c,g);
  });},dirty||locked||!changes.some(c=>c.staged)));host.append(commit);
  const audit=group('audit');
  for(const entry of d.audit)audit.append(node('p',entry.action+' · '+String(entry.details.revision||entry.details.gitRevision||'')+' · '+entry.createdAt));
  host.append(audit);
 }
 function draw(){
  const focused=document.activeElement?.id,selection=focused==='editor'?[$('editor').selectionStart,$('editor').selectionEnd]:null;
  document.documentElement.lang=lang.value;$('title').textContent=t('title');$('intro').textContent=t('intro');
  drawChoices();drawWork();status();
  if(focused&&$(focused)){ $(focused).focus();if(selection)$('editor').setSelectionRange(...selection); }
 }
 lang.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';lang.onchange=draw;
 window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
 window.addEventListener('pagehide',()=>{
  epoch++;serial++;clearTimeout(autosave);controller?.abort();controller=null;busy=false;wipe();repos=[];drafts=[];entries=[];
  $('choices').replaceChildren();$('work').replaceChildren();$('work').hidden=true;$('status').textContent='';
 });
 window.addEventListener('pageshow',event=>{if(event.persisted){draw();task(refresh);}});
 draw();task(refresh);
}
