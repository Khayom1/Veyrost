// Served as an external script. Render all repository data as text.
export function repositoryClient(){
 'use strict';
 const $=id=>document.getElementById(id);
 const app=$('app'),status=$('status'),locale=$('locale');
 locale.value=localStorage.getItem('studio.locale')||(['tg','ru'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en');
 document.documentElement.lang=locale.value;
 locale.onchange=()=>{localStorage.setItem('studio.locale',locale.value);location.reload()};
 const t=(en,ru,tg)=>({en,ru,tg}[locale.value]||en);
 const el=(tag,text,props={})=>Object.assign(document.createElement(tag),{textContent:text??''},props);
 const row=(...items)=>{const box=el('div',null,{className:'row'});box.append(...items);return box};
 const field=(name,input)=>{const label=el('label',name);label.append(input);return label};
 const select=items=>{const box=el('select');for(const [value,label] of items)box.add(new Option(label,value));return box};
 const section=(title,...items)=>{const box=el('section');box.append(el('h2',title),...items);return box};
 const repos=t('Repositories','Репозитории','Репозиторийҳо');
 const create=t('New project','Новый проект','Лоиҳаи нав');
 const pages=location.pathname==='/pages';
 const title=pages?'Studio Pages':repos;
 const nav=document.querySelector('nav');
 for(const [path,label] of [['/repositories',repos],['/pages','Pages'],['/projects/new',create]]){
  nav.insertBefore(el('a',label,{href:path}),locale);
 }
 const messages={
  ACCESS_DENIED:t('Sign in through VEYROST Account.','Войдите через VEYROST Account.','Тавассути VEYROST Account ворид шавед.'),
  FRESH_MFA_REQUIRED:t('Verify MFA again in Account.','Повторите проверку MFA в Account.','MFA-ро дар Account такрор кунед.'),
  CAPACITY:t('Limit reached. Export remains available.','Лимит исчерпан. Экспорт доступен.','Маҳдудият расид. Содирот дастрас аст.'),
  REVISION_CONFLICT:t('New changes exist. Save your text before reloading.','Есть изменения. Сохраните текст перед обновлением.','Тағйирот ворид шудааст. Пеш аз навсозӣ матнро нигоҳ доред.'),
  INVALID_ARGUMENTS:t('Check names, file size and sensitive content.','Проверьте имена, размер и секреты.','Номҳо, андоза ва маълумоти махфиро санҷед.'),
  RATE_LIMITED:t('Try again in a minute.','Повторите через минуту.','Пас аз як дақиқа такрор кунед.')
 };
 let busy=false,dirty=false;
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
 async function task(fn){
  if(busy)return;
  busy=app.disabled=true;
  status.textContent=t('Loading…','Загрузка…','Боргирӣ…');
  try{await fn();status.textContent=''}
  catch(e){status.textContent=messages[e.code]||t('Check the current state before retrying.','Проверьте состояние перед повтором.','Пеш аз такрор ҳолатро санҷед.')}
  finally{busy=app.disabled=false}
 }
 const button=(text,fn,primary=false)=>el('button',text,{type:'button',className:primary?'primary':'',onclick:()=>task(fn)});
 async function call(action,data={}){
  const response=await fetch('/api/cloud-repository',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({action,...data}),redirect:'error',signal:AbortSignal.timeout(20000)});
  const result=await response.json();
  if(!response.ok||result.ok!==true)throw result;
  return result;
 }
 const nameLabel=t('Name','Название','Ном');
 const branchLabel=t('Branch','Ветка','Шоха');
 const fileLabel=t('File','Файл','Файл');
 const sourceLabel=t('Source code','Исходный код','Рамз');
 const input=()=>el('input',null,{maxLength:48,required:true});
 const editor=()=>el('textarea',null,{spellcheck:false,maxLength:65536,oninput:()=>{dirty=true}});
 const privateLabel=t('Private','Приватный','Хусусӣ');
 function upload(path,source){
  const picker=el('input',null,{type:'file'});
  picker.onchange=()=>task(async()=>{
   const file=picker.files[0];
   if(!file)return;
   if(file.size>65536)throw {code:'INVALID_ARGUMENTS'};
   let value;
   try{value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
   catch{throw {code:'INVALID_ARGUMENTS'}}
   if(value.includes('\0'))throw {code:'INVALID_ARGUMENTS'};
   path.value=file.name;source.value=value;source.oninput();
  });
  return field(t('Upload text file (64 KiB)','Загрузить текстовый файл (64 КиБ)','Боркунии файли матнӣ (64 КиБ)'),picker);
 }
 function newProject(){
  const name=input(),source=editor(),path=input();
  path.value='index.html';
  const save=button(t('Create private repository','Создать приватный репозиторий','Сохтани репозиторийи хусусӣ'),async()=>{
   const result=await call('create',{name:name.value,workspace:{name:name.value,active:path.value,files:[{path:path.value,source:source.value}]}});
   dirty=false;
   location.assign('/repositories#'+result.repositoryId);
  },true);
  app.replaceChildren(el('h1',create),section(privateLabel,field(nameLabel,name),upload(path,source),field(fileLabel,path),field(sourceLabel,source),save));
 }
 const consentText=t('Anyone can view these files. I approve publication.','Эти файлы будут доступны всем. Разрешаю публикацию.','Ҳама ин файлҳоро дида метавонанд. Ба нашр розӣ ҳастам.');
 function consent(){
  const box=el('input',null,{type:'checkbox',required:true});
  const label=el('label',null,{className:'check'});label.append(box,consentText);
  return {box,label};
 }
 async function renderPages(base,ref,workspace){
  const state=await call('pages',{repositoryId:base.repositoryId});
  const version={...base,generation:state.generation};
  const current=section(t('Published site','Опубликованный сайт','Сомонаи нашршуда'));
  if(state.url)current.append(el('a',state.url,{href:state.url,rel:'noreferrer noopener',target:'_blank'}),
   button(t('Unpublish','Снять с публикации','Бозхондани нашр'),async()=>{await call('unpublish',version);await load(base.repositoryId,ref.name)}));
  else current.append(t('Offline','Не опубликован','Нашр нашудааст'));
  const assets=workspace.files.map(f=>f.path).filter(p=>/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(html|css|js)$/.test(p));
  const folders=assets.filter(p=>/(^|\/)index\.html$/.test(p)).map(p=>p.slice(0,-10));
  const panel=section(t('Publish from','Источник публикации','Манбаи нашр')+' '+ref.name+' · '+ref.head.slice(0,8));
  if(!folders.length)panel.append(t('Add index.html to this branch.','Добавьте index.html в эту ветку.','Ба ин шоха index.html илова кунед.'));
  else{
   const folder=select(folders.map(f=>[f,'/'+f])),list=el('pre'),{box,label}=consent();
   let paths;
   folder.onchange=()=>{box.checked=false;paths=assets.filter(p=>p.startsWith(folder.value)).map(p=>p.slice(folder.value.length));list.textContent=paths.join('\n')};
   folder.onchange();
   panel.append(field(t('Directory','Каталог','Ҷузвдон'),folder),list,label,
    button(t('Publish','Опубликовать','Нашр кардан'),async()=>{
     if(!box.reportValidity())return;
     await call('publish',{...version,pin:ref.head,branch:ref.name,directory:folder.value,paths,publicConsent:true});
     await load(base.repositoryId,ref.name);
    },true));
  }
  const history=section(t('Deployments','История публикаций','Таърихи нашр'));
  for(const d of state.deployments){
   const active=d.deployment_id===state.active;
   history.append(el('h3',d.branch+' · '+d.commit_id.slice(0,8)+(active?' ✓':'')),
    el('p',new Date(d.created_at).toLocaleString(locale.value)+' · /'+d.directory),el('pre',d.paths.join('\n')));
   if(Array.isArray(d.integrity)&&d.integrity.length)history.append(
    button(t('Download integrity manifest','Скачать манифест целостности','Боргирии санади якпорчагӣ'),()=>{
     const data={format:'veyrost-studio-pages-integrity-v1',deployment:d.deployment_id,revision:d.commit_id,assets:d.integrity};
     const href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
     el('a','',{href,download:'studio-pages-'+d.deployment_id+'.json'}).click();
     setTimeout(()=>URL.revokeObjectURL(href),30000);
    }));
   if(!active){
    const {box,label}=consent();
    history.append(label,button(t('Roll back','Восстановить','Баргардонидан'),async()=>{
     if(!box.reportValidity())return;
     await call('rollback',{...version,pin:d.deployment_id,publicConsent:true});await load(base.repositoryId,ref.name);
    }));
   }
  }
  return state.deployments.length?[current,panel,history]:[current,panel];
 }
 function renderCode(base,repo,ref,workspace){
  const {repositoryId}=base,main=repo.refs.find(r=>r.name==='main');
  const name=input();
  const tools=section(branchLabel, row(field(t('New branch','Новая ветка','Шохаи нав'),name),
   button(t('Create branch','Создать ветку','Сохтани шоха'),async()=>{
    await call('branch',{...base,name:name.value,startCommit:ref.head});await load(repositoryId,name.value);
   }),button(t('Export Git history','Экспорт истории Git','Содироти таърихи Git'),async()=>{
    const data=await call('export_repository',base);
    const href=URL.createObjectURL(new Blob([data.stream]));
    el('a','',{href,download:'studio.fast-import'}).click();setTimeout(()=>URL.revokeObjectURL(href),30000);
   })));
  if(repo.cloneUrl){
   const output=el('div');
   tools.append(el('pre','git clone '+repo.cloneUrl),row(
    button(t('Read token · 5 min','Токен чтения · 5 мин','Токени хондан · 5 дақ'),async()=>{
     const grant=await call('git_grant',{repositoryId});
     const token=el('input',null,{value:grant.secret,readOnly:true,type:'password',autocomplete:'off',onfocus:e=>e.target.select()});
     output.replaceChildren(field(t('Username studio · copy password','Логин studio · скопируйте пароль','Номи корбар studio · рамзро нусха гиред'),token));
     setTimeout(()=>{token.value='';token.parentNode?.remove()},Math.max(0,grant.expiresAt-Date.now()));
    }),button(t('Revoke token','Отозвать токен','Бозхондани токен'),async()=>{
     await call('git_revoke',{repositoryId});output.replaceChildren();
    })),output);
  }
  const files=select(workspace.files.map(f=>[f.path,f.path]));
  const source=editor(),path=input(),message=input();
  source.readOnly=ref.protected;
  const sync=()=>{path.value=files.value;source.value=workspace.files.find(f=>f.path===files.value)?.source??''};
  files.onchange=sync;sync();
  const panel=section(fileLabel,field(fileLabel,files),field(sourceLabel,source));
  if(!ref.protected){
   files.add(new Option('+ '+fileLabel,''));
   const picker=upload(path,source);
   picker.hidden=!!files.value;
   files.onchange=()=>{sync();picker.hidden=!!files.value};
   panel.append(picker,field(t('File path','Путь','Масир'),path),field(t('Commit message','Сообщение коммита','Паёми commit'),message),
    button(t('Commit changes','Сохранить коммит','Сабти тағйирот'),async()=>{
     const next=workspace.files.filter(f=>f.path!==files.value);
     next.push({path:path.value,source:source.value});
     await call('commit',{...base,name:ref.name,expectedHead:ref.head,message:message.value,workspace:{...workspace,active:path.value,files:next}});
     dirty=false;await load(repositoryId,ref.name);
    },true));

  }else panel.append(t('Protected branch. Create a branch to edit.','Защищённая ветка. Создайте ветку для изменений.','Шохаи ҳифзшуда. Барои таҳрир шоха созед.'));
  const pulls=section('Pull requests');
  const open=repo.pulls.filter(p=>p.state==='open');
  if(ref.head!==main.head&&!open.some(p=>p.source_ref===ref.name)){
   const subject=input();
   pulls.append(field(nameLabel,subject),button(ref.name+' → main',async()=>{
    await call('open_pull',{...base,source:ref.name,target:'main',sourceHead:ref.head,targetHead:main.head,title:subject.value});
    await load(repositoryId,ref.name);
   }));
  }
  for(const p of open){
   const diff=el('pre');
   const decide=async approve=>{
    await call('decide_pull',{...base,pullId:p.pull_id,sourceHead:p.source_head,targetHead:p.target_head,approve});
    await load(repositoryId);
   };
   pulls.append(el('h3',p.title+' · '+p.source_ref+' → '+p.target_ref),row(button(t('Compare','Сравнить','Муқоиса'),async()=>{
    const d=await call('compare',{repositoryId,baseCommit:p.target_head,headCommit:p.source_head});
    diff.textContent=d.files.map(f=>f.status+'  '+f.path).join('\n');
   }),button(t('Merge','Объединить','Муттаҳид кардан'),()=>decide(true)),button(t('Close','Закрыть','Пӯшидан'),()=>decide(false))),diff);
  }
  source.oninput=path.oninput=()=>{dirty=true;files.disabled=true;tools.inert=true;pulls.inert=true};
  const history=section(t('Commits','Коммиты','Сабтҳо'),...repo.commits.map(c=>el('p',c.commit_id.slice(0,8)+' · '+c.message)));
  return [tools,panel,...(pulls.children.length>1?[pulls]:[]),history];
 }
 async function load(id,branch='main'){
  if(dirty)throw {code:'REVISION_CONFLICT'};
  const {repositories}=await call('list');
  const repositoryId=repositories.find(r=>r.repositoryId===id)?.repositoryId||repositories[0]?.repositoryId;
  if(!repositoryId){app.replaceChildren(el('h1',title),el('a',create,{href:'/projects/new'}));return}
  const repo=await call('get',{repositoryId});
  const ref=repo.refs.find(r=>r.name===branch)||repo.refs.find(r=>r.name==='main');
  const {workspace}=await call('snapshot',{repositoryId,commitId:ref.head});
  const project=select(repositories.map(r=>[r.repositoryId,r.name])),refs=select(repo.refs.map(r=>[r.name,r.name]));
  project.value=repositoryId;refs.value=ref.name;
  project.onchange=()=>{const value=project.value;project.value=repositoryId;task(()=>load(value))};
  refs.onchange=()=>{const value=refs.value;refs.value=ref.name;task(()=>load(repositoryId,value))};
  const base={repositoryId,expectedRevision:repo.revision};
  const panels=pages?await renderPages(base,ref,workspace):renderCode(base,repo,ref,workspace);
  history.replaceState(null,'','#'+repositoryId);
  app.replaceChildren(el('h1',title),row(field(privateLabel,project),field(branchLabel,refs),
   el('a',pages?repos:'Studio Pages',{href:(pages?'/repositories':'/pages')+'#'+repositoryId})),...panels);
 }
 if(location.pathname==='/projects/new')newProject();
 else task(()=>load(location.hash.slice(1)));
}
