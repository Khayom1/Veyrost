import {createChangeLinksClient,changeLinksCss} from './change-links-client.mjs';
// Private canonical Git view. No source is persisted in browser storage.
export function nativeGitWorkspaceRoute(req,{changeLinks=false}={}){
 if(typeof changeLinks!=='boolean')throw TypeError('changeLinks must be boolean');
 const url=new URL(req.url),headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
 if(req.method!=='GET'||url.origin!=='https://studio.veyrost.com'||url.search)return null;
 if(url.pathname==='/native-git-workspace.js')return new Response('('+workspaceClient.toString()+')('+(changeLinks?createChangeLinksClient.toString():'null')+');',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
 if(url.pathname==='/native-git-workspace.css')return new Response(workspaceCss+(changeLinks?changeLinksCss:''),{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
 if(url.pathname!=='/git-workspace')return null;
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<title>Git workspace · VEYROST Studio</title><link rel="stylesheet" href="/native-git-workspace.css"></head><body>'+
  '<header><a id="ws-back" href="/git-repositories">Repositories</a><select id="ws-language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></header>'+
  '<main><h1 id="ws-title"></h1><p id="ws-description"></p><p id="ws-status" role="status" aria-live="polite"></p>'+
  '<fieldset id="ws-controls"><legend id="ws-selection"></legend><label id="ws-repository-label" for="ws-repository"></label><select id="ws-repository"></select>'+
  '<label id="ws-branch-label" for="ws-branch"></label><select id="ws-branch"></select><button id="ws-refresh" type="button"></button>'+
  '<button id="ws-files" type="button"></button><button id="ws-history" type="button"></button>'+
  '<label id="ws-search-label" for="ws-query"></label><input id="ws-query" maxlength="128" type="search" autocomplete="off"><button id="ws-search" type="button"></button></fieldset>'+
  '<p id="ws-pin"></p><div id="ws-content"></div>'+(changeLinks?'<section id="change-links" hidden></section>':'')+'</main><script src="/native-git-workspace.js" defer></script></body></html>',
  {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
const workspaceCss=":root{color-scheme:light dark;font:1rem/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:72rem;margin:auto;padding:1rem}header{display:flex;align-items:center;justify-content:space-between;gap:1rem}h1,h2,h3,p,li{overflow-wrap:anywhere}fieldset,article,section{min-width:0;border:1px solid GrayText;border-radius:.5rem;padding:1rem;margin:.75rem 0}button,input,select{font:inherit;min-height:2.75rem;max-width:100%;box-sizing:border-box;margin:.25rem}button{cursor:pointer;padding:.4rem .7rem}label{display:inline-block;margin:.25rem}pre{white-space:pre;overflow:auto;max-width:100%;padding:.75rem;background:color-mix(in srgb,CanvasText 7%,Canvas)}ul{padding-left:1.25rem}#ws-status{min-height:1.5rem}#ws-pin{font-family:monospace}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,pre:focus-visible{outline:3px solid Highlight;outline-offset:3px}.markdown{overflow-wrap:anywhere}.markdown pre{white-space:pre-wrap}@media(max-width:40rem){header,main{padding:.75rem}fieldset,article,section{padding:.75rem}label{display:block}button{display:block;width:100%;margin:.3rem 0}select,input{width:100%;min-width:0}pre{font-size:.8rem}}";
function workspaceClient(changeLinksFactory){
 'use strict';
 const $=id=>document.getElementById('ws-'+id),lang=$('language');
 lang.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const t=(en,ru,tg)=>({en,ru,tg}[lang.value]||en);
 const el=(tag,text,props={})=>Object.assign(document.createElement(tag),{textContent:text,...props});
 const content=$('content'),urls=new Set();
 let repos=[],repo=null,ref='',oid='',epoch=0,visible=true,busy=false,controller;
 let changeLinks=null,linkSubject='',viewedOid='',currentView={kind:'tree',path:'',offset:0},painted=0,lastLocale=lang.value;
 const linkContext=()=>repo?.orgId&&viewedOid?{kind:'commit',repositoryId:repo.repositoryId,repositoryRevision:repo.revision,oid:viewedOid,subjectId:linkSubject,generation:epoch}:{subjectId:linkSubject,generation:epoch};
 function unbind(){viewedOid='';changeLinks?.bind(null)}
 function transition(fn){if(busy||!visible||changeLinks&&!changeLinks.canLeave())return false;epoch++;changeLinks?.bind(null);void task(fn);return true}
 const live=start=>visible&&start===epoch&&!controller?.signal.aborted;
 function show(...nodes){painted++;content.replaceChildren(...nodes)}
 function clear(){
  changeLinks?.clear();linkSubject='';viewedOid='';currentView={kind:'tree',path:'',offset:0};
  show();$('pin').textContent='';$('query').value='';
  repos=[];repo=null;ref='';oid='';$('repository').replaceChildren();$('branch').replaceChildren();
  for(const url of urls)URL.revokeObjectURL(url);urls.clear();
 }
 window.addEventListener('pagehide',()=>{epoch++;visible=false;controller?.abort();clear()});
 window.addEventListener('pageshow',event=>{visible=true;if(event.persisted){busy=false;queueMicrotask(()=>task(start))}});
 async function request(data,raw=false){
  const start=epoch,response=await fetch('/api/native-git',{method:'POST',credentials:'same-origin',redirect:'error',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:controller.signal,cache:'no-store'});
  if(!live(start))throw Error('cancel');
  if(!response.ok)throw Error([401,403].includes(response.status)?'signin':response.status===409?'conflict':response.status===413?'quota':'failed');
  if(raw){if(changeLinks)linkSubject=await changeLinks.identify();if(!live(start))throw Error('cancel');return response}
  const value=await response.json();if(changeLinks)linkSubject=await changeLinks.identify();
  if(!live(start))throw Error('cancel');return value;
 }
 async function task(fn){
  if(busy||!visible)return;busy=true;controller=new AbortController();const start=epoch;
  const previous={repos,repo,ref,oid,viewedOid,currentView,painted};
  const timer=setTimeout(()=>controller.abort(),45000);
  $('controls').disabled=true;content.inert=true;if(changeLinks)document.getElementById('change-links').inert=true;lang.disabled=true;$('status').textContent='…';
  try{await fn();if(live(start))$('status').textContent=''}
  catch(error){
   if(!visible||start!==epoch)return;
   if(error.message==='ACCESS_DENIED')error=Error('signin');
   if(error.message==='signin')clear();
   else if(painted===previous.painted&&previous.repo){({repos,repo,ref,oid,viewedOid,currentView}=previous);
    $('repository').replaceChildren(...repos.map(r=>el('option',r.name,{value:r.repositoryId})));$('repository').value=repo.repositoryId;
    $('branch').replaceChildren(...Object.keys(repo.refs).map(name=>el('option',name.slice(11),{value:name})));$('branch').value=ref;pin();}
   $('status').textContent=error.message==='signin'?t('Sign in and verify MFA in Account.','Войдите и подтвердите MFA в Account.','Ба Account ворид шуда, MFA-ро тасдиқ кунед.'):
    error.message==='conflict'?t('Repository changed. Refresh before continuing.','Репозиторий изменился. Обновите его.','Репозиторий тағйир ёфт. Онро навсозӣ кунед.'):
    error.message==='quota'?t('This view exceeds its safe resource limit. Use the verified Git bundle.','Этот просмотр превышает безопасный лимит. Используйте проверенный Git bundle.','Ин намоиш аз маҳдудияти бехатар гузашт. Git bundle-и санҷидашударо истифода баред.'):
    t('Request failed or this Git object cannot be displayed safely.','Ошибка запроса или объект Git нельзя безопасно показать.','Дархост иҷро нашуд ё ин объекти Git бехатар намоиш дода намешавад.');
  }finally{clearTimeout(timer);if(start===epoch){busy=false;$('controls').disabled=false;content.inert=false;lang.disabled=false;if(changeLinks){document.getElementById('change-links').inert=false;changeLinks.bind(linkContext());void changeLinks.refresh()}}}
 }
 const button=(label,fn)=>el('button',label,{type:'button',onclick:()=>transition(fn)});
 const args=(operation,extra={})=>({action:'workspaceRead',repositoryId:repo.repositoryId,revision:repo.revision,ref,oid,operation,...extra});
 const read=(operation,extra)=>request(args(operation,extra));
 function pin(){$('pin').textContent=repo?repo.name+' · '+ref+' · r'+repo.revision+' · '+oid:''}
 function markdown(text){
  const box=el('div','',{className:'markdown'});let code=null,lines=[];
  for(const line of text.split('\n')){
   if(line.startsWith(String.fromCharCode(96).repeat(3))){
    if(code){code.textContent=lines.join('\n');box.append(code);code=null;lines=[]}
    else code=el('pre','',{tabIndex:0});
   }else if(code)lines.push(line);
   else{
    const heading=/^(#{1,6}) (.*)$/.exec(line);
    if(heading)box.append(el('h'+Math.min(heading[1].length+1,6),heading[2]));
    else if(line)box.append(el('p',line));
   }
  }
  if(code){code.textContent=lines.join('\n');box.append(code)}
  return box;
 }
 async function load(){
  const previous=repo?.repositoryId||location.hash.slice(1);
  const result=await request({action:'list'});repos=result.repositories;
  $('repository').replaceChildren(...repos.map(row=>el('option',row.name,{value:row.repositoryId})));
  repo=repos.find(row=>row.repositoryId===previous)||repos[0]||null;
  if(!repo){clear();content.append(el('p',t('No private Git repositories.','Нет приватных Git-репозиториев.','Репозиторийи хусусии Git вуҷуд надорад.')));return}
  $('repository').value=repo.repositoryId;await selectRepository();
 }
 async function selectRepository(){
  repo=repos.find(row=>row.repositoryId===$('repository').value)||repo;
  $('branch').replaceChildren(...Object.keys(repo.refs).map(name=>el('option',name.slice(11),{value:name})));
  ref=Object.hasOwn(repo.refs,ref)?ref:'refs/heads/main';$('branch').value=ref;oid=repo.refs[ref];pin();await tree('');
 }
 async function tree(path,offset=0){
  const result=await read('tree',{path,offset});unbind();currentView={kind:'tree',path,offset};pin();
  show(el('h2',path||t('Files','Файлы','Файлҳо')));
  if(path)content.append(button(t('Parent directory','Родительская папка','Ҷузвдони боло'),()=>tree(path.split('/').slice(0,-1).join('/'))));
  const list=el('ul','');
  for(const entry of result.entries){
   const item=el('li','');
   if(entry.kind==='directory')item.append(button(entry.name+'/',()=>tree(entry.path)));
   else if(entry.kind==='file')item.append(button(entry.name,()=>file(entry.path)),el('span',' · '+entry.size+' bytes'));
   else item.append(el('span',entry.name+' · '+(entry.kind==='symlink'?t('Symbolic link · not followed','Ссылка · не открывается','Пайванди рамзӣ · пайгирӣ намешавад'):
    t('Submodule or unsupported entry · not followed','Подмодуль или неподдерживаемый объект · не открывается','Зермодул ё объекти дастгиринашуда · пайгирӣ намешавад'))));
   list.append(item);
  }
  content.append(list);
  if(offset>0)content.append(button(t('Previous files','Предыдущие файлы','Файлҳои пешина'),()=>tree(path,Math.max(0,offset-128))));
  if(result.nextOffset!==null)content.append(button(t('More files','Ещё файлы','Файлҳои бештар'),()=>tree(path,result.nextOffset)));
  const readme=offset===0&&result.entries.find(row=>row.kind==='file'&&/^readme\.md$/i.test(row.name));
  if(readme){
   const result=await read('file',{path:readme.path});
   if(result.renderable)content.append(el('h2','README'),markdown(result.text));
  }
 }
 async function raw(path,expected){
  const start=epoch,response=await request(args('raw',{path}),true);
  const declared=response.headers.get('content-length'),size=Number(declared),digest=response.headers.get('x-veyrost-content-sha256'),
   blobOid=response.headers.get('x-veyrost-git-oid');
  if(response.headers.get('content-type')!=='application/octet-stream'||!/^\d+$/.test(declared||'')||!Number.isSafeInteger(size)||size<0||size>1024*1024||size!==expected.size||blobOid!==expected.oid||
   response.headers.get('x-veyrost-repository-revision')!==String(repo.revision)||
   !/^[0-9a-f]{64}$/.test(digest||'')||!/^[0-9a-f]{40}$/.test(blobOid||''))throw Error('failed');
  const filename='veyrost-'+repo.repositoryId+'-'+blobOid+'.bin';
  if(response.headers.get('content-disposition')!=='attachment; filename="'+filename+'"')throw Error('failed');
  const reader=response.body?.getReader();if(!reader)throw Error('failed');
  const chunks=[];let total=0,count=0;
  try{for(;;){const {done,value}=await reader.read();if(!live(start))throw Error('cancel');if(done)break;
   if(++count>8192||(total+=value.length)>size)throw Error('failed');chunks.push(value)}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock()}
  if(total!==size)throw Error('failed');
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  const prefix=new TextEncoder().encode('blob '+bytes.length+'\0'),object=new Uint8Array(prefix.length+bytes.length);
  object.set(prefix);object.set(bytes,prefix.length);
  const originalOid=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',object)),x=>x.toString(16).padStart(2,'0')).join('');
  if(changeLinks)linkSubject=await changeLinks.identify();
  if(actual!==digest||originalOid!==expected.oid||!live(start))throw Error('failed');
  const href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));urls.add(href);
  el('a','',{href,download:filename}).click();
  setTimeout(()=>{URL.revokeObjectURL(href);urls.delete(href)},1000);
 }
 async function file(path){
  const result=await read('file',{path});unbind();currentView={kind:'file',path};pin();
  show(el('h2',path),el('p',result.entry.oid+' · '+result.entry.size+' bytes'),
   button(t('Download original bytes','Скачать исходные байты','Гирифтани байтҳои аслӣ'),()=>raw(path,result.entry)),
   button(t('File history','История файла','Таърихи файл'),()=>history(path)));
  if(result.renderable){
   content.append(el('pre',result.text,{tabIndex:0}));
   if(/\.md$/i.test(path))content.append(el('h3',t('Markdown preview','Просмотр Markdown','Намоиши Markdown')),markdown(result.text));
  }else content.append(el('p',result.binary?t('Binary or non-UTF-8 file. Download to inspect.','Двоичный файл или текст не в UTF-8. Скачайте для просмотра.','Файли бинарӣ ё ғайри UTF-8. Барои дидан онро гиред.'):
   t('Text exceeds the 256 KiB display limit. Download the original file.','Текст превышает лимит просмотра 256 КиБ. Скачайте оригинал.','Матн аз маҳдудияти 256 KiB гузашт. Файли аслиро гиред.')));
 }
 async function history(path='',offset=0){
  const result=await read('history',{path,offset});unbind();currentView={kind:'history',path,offset};pin();
  show(el('h2',path||t('Commit history','История коммитов','Таърихи commit-ҳо')));
  for(const commit of result.commits){
   const item=el('article','');
   item.append(button(commit.message.split('\n')[0]||commit.oid,()=>details(commit.oid)),
    el('p',commit.oid+' · '+commit.author.name),el('p',String(commit.author.time)+' '+commit.author.zone));
   content.append(item);
  }
  if(offset>0)content.append(button(t('Previous commits','Предыдущие коммиты','Commit-ҳои пешина'),()=>history(path,Math.max(0,offset-25))));
  if(result.nextOffset!==null)content.append(button(t('More commits','Ещё коммиты','Commit-ҳои бештар'),()=>history(path,result.nextOffset)));
 }
 async function details(commitOid){
  const result=await request({...args('commit'),oid:commitOid}),commit=result.commit;
  if(commit.oid!==commitOid)throw Error('failed');viewedOid=commit.oid;currentView={kind:'commit',oid:commit.oid};
  show(el('h2',commit.message.split('\n')[0]),el('pre',commit.oid+'\n'+commit.message,{tabIndex:0}),
   el('p',t('Parents: ','Родители: ','Волидайн: ')+commit.parents.join(', ')),
   button(t('Browse this commit','Открыть этот коммит','Дидани ин commit'),async()=>{oid=commit.oid;pin();await tree('')}),
   el('h3',t('Changes against first parent','Изменения относительно первого родителя','Тағйирот нисбат ба волидайни якум')),el('pre',result.diff,{tabIndex:0}));
  if(commit.oid!==oid)content.append(button(t('Compare with selected commit','Сравнить с выбранным коммитом','Муқоиса бо commit-и интихобшуда'),()=>compare(commit.oid)));
  changeLinks?.bind(linkContext());
 }
 async function compare(baseOid){
  const result=await read('compare',{baseOid});unbind();currentView={kind:'compare',baseOid};
  show(el('h2',baseOid+' → '+oid),el('pre',result.diff,{tabIndex:0}));
 }
 async function search(query=$('query').value){
  const result=await read('search',{query});unbind();currentView={kind:'search',query};pin();
  show(el('h2',t('Search results','Результаты поиска','Натиҷаҳои ҷустуҷӯ')));
  if(!result.matches.length)content.append(el('p',t('No matches.','Совпадений нет.','Мутобиқат ёфт нашуд.')));
  for(const match of result.matches){
   const item=el('article','');item.append(button(match.path+':'+match.line,()=>file(match.path)),el('pre',match.text,{tabIndex:0}));content.append(item);
  }
 }
 function labels(){
  document.documentElement.lang=lang.value;
  const values={
   back:t('Repositories','Репозитории','Репозиторийҳо'),title:t('Git workspace','Рабочая область Git','Муҳити Git'),
   description:t('Browse original Git files and history. Source stays private and is not saved to browser storage.','Просмотр исходных файлов и истории Git. Приватный код не сохраняется в хранилище браузера.','Дидани файлҳо ва таърихи аслии Git. Коди хусусӣ дар нигоҳдории браузер сабт намешавад.'),
   selection:t('Repository and branch','Репозиторий и ветка','Репозиторий ва шоха'),
   'repository-label':t('Repository','Репозиторий','Репозиторий'),'branch-label':t('Branch','Ветка','Шоха'),
   refresh:t('Refresh','Обновить','Навсозӣ'),files:t('Files','Файлы','Файлҳо'),history:t('History','История','Таърих'),
   'search-label':t('Literal text search','Поиск точного текста','Ҷустуҷӯи матни дақиқ'),search:t('Search','Найти','Ҷустуҷӯ')};
  for(const [id,value] of Object.entries(values))$(id).textContent=value;
  lang.setAttribute('aria-label',t('Language','Язык','Забон'));
 }
 async function openResolved(value){
  const target=value.link.target,proof=value.commit,result=await request({action:'list'});
  const found=result.repositories.find(r=>r.repositoryId===target.repositoryId);
  if(!found||found.revision!==target.repositoryRevision||found.refs[proof.ref]!==proof.tipOid)throw Error('conflict');
  repos=result.repositories;repo=found;ref=proof.ref;oid=proof.oid;
  $('repository').replaceChildren(...repos.map(r=>el('option',r.name,{value:r.repositoryId})));$('repository').value=repo.repositoryId;
  $('branch').replaceChildren(...Object.keys(repo.refs).map(name=>el('option',name.slice(11),{value:name})));$('branch').value=ref;
  pin();await details(proof.oid);
 }
 async function start(){
  if(changeLinks){linkSubject=await changeLinks.identify();if(await changeLinks.resolveFragment(location.hash,'commit'))return}
  await load();
 }
 if(typeof changeLinksFactory==='function'){
  changeLinks=changeLinksFactory({enabled:true,mount:document.getElementById('change-links'),page:'commit',getLocale:()=>lang.value,
   getContext:linkContext,isCurrent:()=>visible,onIdentityDenied:()=>{controller?.abort();clear();$('status').textContent=t('Access changed. Sign in again and reload.','Доступ изменился. Войдите снова и обновите страницу.','Дастрасӣ тағйир ёфт. Аз нав ворид шуда, саҳифаро нав кунед.')},
   beforeNavigate:()=>true,applyResolved:openResolved});
  window.addEventListener('hashchange',()=>transition(start));
 }
 $('repository').onchange=()=>{const old=repo?.repositoryId;if(changeLinks&&!changeLinks.canLeave()){$('repository').value=old||'';return}transition(selectRepository)};
 $('branch').onchange=()=>{const next=$('branch').value;if(changeLinks&&!changeLinks.canLeave()){$('branch').value=ref;return}transition(async()=>{ref=next;oid=repo.refs[ref];pin();await tree('')})};
 $('refresh').onclick=()=>transition(load);
 $('files').onclick=()=>{if(repo)transition(()=>tree(''))};
 $('history').onclick=()=>{if(repo)transition(()=>history())};
 $('search').onclick=()=>{if(repo)transition(search)};
 $('query').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();if(repo)transition(search)}};
 async function renderView(view){
  if(!repo){await load();return}
  if(view.kind==='commit')await details(view.oid);
  else if(view.kind==='history')await history(view.path,view.offset);
  else if(view.kind==='file')await file(view.path);
  else if(view.kind==='compare')await compare(view.baseOid);
  else if(view.kind==='search')await search(view.query);
  else await tree(view.path||'',view.offset||0);
 }
 lang.onchange=()=>{
  const view={...currentView};
  if(busy||changeLinks&&!changeLinks.canLeave()){lang.value=lastLocale;labels();changeLinks?.relabel();return}
  lastLocale=lang.value;labels();transition(()=>renderView(view));
 };
 labels();task(start);
}
