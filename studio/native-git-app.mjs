import {nativeGitCollaborationRoute} from './native-git-collaboration-app.mjs';
import {nativeGitWorkspaceRoute} from './native-git-workspace-app.mjs';
import {createNativeGitApi} from './native-git-service.mjs';

// Standalone opt-in Studio page. The owner must connect this with the existing
// Studio gateway and an isolated native Git service before mounting the routes.
export function createNativeGitApp(options={}){
 const api=createNativeGitApi(options);
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
 return async req=>{
  if(options.enabled!==true)return new Response(null,{status:503,headers});
  const url=new URL(req.url);
  if(url.origin!=='https://studio.veyrost.com'||url.search)return new Response(null,{status:404,headers});
  if(url.pathname==='/api/native-git')return api(req);
  const collaboration=nativeGitCollaborationRoute(req,options);if(collaboration)return collaboration;
  const workspace=nativeGitWorkspaceRoute(req);if(workspace)return workspace;
  if(req.method!=='GET'||!['/git-repositories','/native-git.js','/native-git.css'].includes(url.pathname))return new Response(null,{status:404,headers});
  if(url.pathname==='/native-git.js')return new Response('('+nativeGitClient.toString()+')();',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
  if(url.pathname==='/native-git.css')return new Response(nativeGitCss,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
   '<title>Git · VEYROST Studio</title><link rel="stylesheet" href="/native-git.css"><body><header><a href="/">VEYROST Studio</a> <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></header>'+
   '<main><h1>Git</h1><p id="description"></p><p id="status" role="status" aria-live="polite"></p><fieldset id="controls"><legend id="create-label"></legend><label id="name-label" for="name"></label> <input id="name" maxlength="60" autocomplete="off"><fieldset id="visibility" hidden><legend id="visibility-label"></legend><label><input type="radio" id="private-choice" name="visibility" value="private" checked><span id="private-label"></span></label><label><input type="radio" id="public-choice" name="visibility" value="public"><span id="public-label"></span></label><p id="visibility-note"></p><span id="public-profile"></span></fieldset><button id="create" type="button"></button><label id="search-label" for="search"></label><input id="search" type="search" maxlength="60" autocomplete="off"><button id="refresh" type="button"></button></fieldset><div id="repositories"></div></main><script src="/native-git.js" defer></script></body></html>',
   {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 };
}

const nativeGitCss=`:root{color-scheme:light dark;font-family:system-ui,sans-serif;line-height:1.5}
body{margin:0}header,main{max-width:64rem;margin:auto;padding:1rem}header{display:flex;justify-content:space-between;align-items:center;gap:1rem}
h1,h2,h3,h4{line-height:1.25;overflow-wrap:anywhere}section,article,fieldset{min-width:0;padding:1rem;margin:1rem 0;border:1px solid GrayText;border-radius:.5rem}
button,input,select{font:inherit;min-height:2.75rem;max-width:100%;box-sizing:border-box;margin:.25rem}button{cursor:pointer;padding:.4rem .7rem}
label{display:inline-flex;align-items:center;flex-wrap:wrap;gap:.3rem}pre{padding:.75rem;max-width:100%;overflow:auto;background:color-mix(in srgb,CanvasText 6%,Canvas)}
[hidden]{display:none!important}#visibility input{min-height:1.25rem}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,pre:focus-visible{outline:3px solid Highlight;outline-offset:3px}
#status{min-height:1.5em}p{overflow-wrap:anywhere}@media(max-width:40rem){header,main{padding:.75rem}section,article,fieldset{padding:.7rem}button{width:100%;margin:.3rem 0}label{display:flex}input,select{min-width:0}pre{font-size:.8rem}}`;

function nativeGitClient(){
 'use strict';
 const $=id=>document.getElementById(id),select=$('language');
 select.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const t=(en,ru,tg)=>({en,ru,tg}[select.value]||en);
 const el=(name,text,props={})=>Object.assign(document.createElement(name),{textContent:text,...props});
 const repositoryId=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
 let busy=false,epoch=0,visible=true,exportAbort,publishing,publicationAbort;const exportUrls=new Set();
 const clearPanels=()=>{
  for(const node of document.querySelectorAll('input[type="password"]'))node.value='';
  for(const url of exportUrls)URL.revokeObjectURL(url);exportUrls.clear();
  $('repositories').replaceChildren();
 };
 const clearPrivate=()=>{clearPanels();$('name').value='';$('search').value='';setPublication(null)};
 window.addEventListener('pagehide',()=>{epoch++;visible=false;busy=false;exportAbort?.abort();publicationAbort?.abort();clearPrivate()});
 window.addEventListener('pageshow',event=>{visible=true;if(event.persisted)task(load)});
 async function send(data,signal){
  const response=await fetch('/api/native-git',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal});
  if(!response.ok)throw Error([401,403].includes(response.status)?'signin':response.status===413?'quota':response.status===409?'conflict':'failed');
  return response;
 }
 async function call(data){return (await send(data)).json()}
 function setPublication(value){
  publishing=value;
  $('visibility').hidden=publishing?.publishingEnabled!==true;
  $('public-choice').disabled=!publishing?.namespace;
  if($('visibility').hidden||$('public-choice').disabled)$('private-choice').checked=true;
  $('public-profile').replaceChildren(...(!$('visibility').hidden&&!publishing?.namespace?
   [el('a',t('Set up your public developer profile first.','Сначала настройте публичный профиль разработчика.','Аввал профили оммавии барномасозии худро омода кунед.'),{href:'/profile'})]:[]));
  createLabel();
 }
 function createLabel(){ $('create').textContent=$('public-choice').checked?
  t('Create and review publication','Создать и проверить публикацию','Сохтан ва баррасии нашр'):
  t('Create private repository','Создать приватный репозиторий','Сохтани репозиторийи хусусӣ'); }
 async function publicationOptions(){
  const c=new AbortController();publicationAbort=c;
  const timer=setTimeout(()=>c.abort(),4000);
  try{
   const response=await fetch('/api/git-publication',{method:'POST',redirect:'error',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'list'}),signal:c.signal});
   if(!response.ok){try{await response.body?.cancel()}catch{}return null}
   const value=await response.json();
   return value?.publishingEnabled===true?value:null;
  }catch{return null}
  finally{clearTimeout(timer);if(publicationAbort===c)publicationAbort=null}
 }
 async function downloadBundle(repo,area){
  const start=epoch,controller=new AbortController();exportAbort=controller;
  const timer=setTimeout(()=>controller.abort(),15000);let reader;
  try{
   const response=await send({action:'exportBundle',repositoryId:repo.repositoryId,revision:repo.revision},controller.signal);
   const size=Number(response.headers.get('content-length')),digest=response.headers.get('x-veyrost-bundle-sha256');
   const filename='veyrost-'+repo.repositoryId+'-r'+repo.revision+'.bundle';
   if(response.headers.get('content-type')!=='application/x-git-bundle'||
    response.headers.get('x-veyrost-repository-revision')!==String(repo.revision)||
    response.headers.get('content-disposition')!=='attachment; filename="'+filename+'"'||
    !Number.isSafeInteger(size)||size<32||size>4*1024*1024||!/^[0-9a-f]{64}$/.test(digest||'')||!response.body)throw Error('failed');
   reader=response.body.getReader();const chunks=[];let total=0,count=0;
   for(;;){
    const {done,value}=await reader.read();
    if(controller.signal.aborted||start!==epoch||!visible)throw Error('failed');
    if(done)break;
    if(++count>8192||!value?.length||(total+=value.length)>size)throw Error('failed');
    chunks.push(value);
   }
   if(total!==size)throw Error('failed');
   const bytes=new Uint8Array(total);let offset=0;
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}
   const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
   if(actual!==digest||controller.signal.aborted||start!==epoch||!visible)throw Error('failed');
   const href=URL.createObjectURL(new Blob([bytes],{type:'application/x-git-bundle'}));
   exportUrls.add(href);
   const link=el('a','',{href,download:filename});link.click();setTimeout(()=>{URL.revokeObjectURL(href);exportUrls.delete(href)},1000);
   area.replaceChildren(el('p',t('Downloaded revision ','Скачана ревизия ','Нусхаи гирифташуда ')+repo.revision+' · SHA-256 '+digest),
    el('p',t('This file contains Git objects and branches. Store it privately; it excludes Studio settings and reviews.',
     'Файл содержит объекты и ветки Git. Храните его приватно; настройки и запросы Studio в него не входят.',
     'Файл объектҳо ва шохаҳои Git-ро дорад. Онро хусусӣ нигоҳ доред; танзимот ва дархостҳои Studio ба он дохил нестанд.')),
    el('pre','git clone --branch main -- '+filename+' repository',{tabIndex:0}));
  }finally{
   clearTimeout(timer);controller.abort();if(exportAbort===controller)exportAbort=null;
   if(reader){void reader.cancel().catch(()=>{});reader.releaseLock()}
  }
 }
 async function task(fn){
  if(busy||!visible)return;
  const start=epoch;
  busy=true;select.disabled=true;$('controls').disabled=true;$('repositories').inert=true;$('status').textContent='…';
  try{await fn();if(start===epoch)$('status').textContent=''}
  catch(error){if(start!==epoch)return;if(error.message==='signin')clearPrivate();$('status').textContent=error.message==='signin'?t('Sign in and verify MFA in Account.','Войдите и подтвердите MFA в Account.','Дар Account ворид шавед ва MFA-ро тасдиқ кунед.'):
   error.message==='quota'?t('Repository or complete comparison exceeds its resource limit.','Превышен лимит репозитория или полного сравнения.','Репозиторий ё муқоисаи пурра аз маҳдудият гузашт.'):
   error.message==='conflict'?t('Repository state changed or the review has merge conflicts. Refresh before retrying. Resolve merge conflicts on the source branch and open a new review.',
    'Состояние репозитория изменилось или слияние конфликтует. Обновите список перед повтором. Исправьте конфликты в исходной ветке и откройте новый запрос.',
    'Ҳолати репозиторий тағйир ёфт ё ихтилофи merge вуҷуд дорад. Пеш аз такрор навсозӣ кунед. Ихтилофро дар шохаи манбаъ ҳал карда, дархости нав кушоед.'):
   t('Request failed. Refresh the repository before trying again.','Ошибка. Обновите репозиторий перед повтором.','Дархост иҷро нашуд. Пеш аз такрор репозиторийро навсозӣ кунед.')}
  finally{if(start===epoch){busy=false;select.disabled=false;$('controls').disabled=false;$('repositories').inert=false}}
 }
 const button=(text,fn)=>el('button',text,{type:'button',onclick:()=>task(fn)});
 async function load(){
  const start=epoch;
  const {repositories}=await call({action:'list',query:$('search').value});
  if(start!==epoch||!visible)return;
  const capability=await publicationOptions();
  if(start!==epoch||!visible)return;
  setPublication(capability);
  clearPanels();
  if(!repositories.length)$('repositories').append(el('p',t('No repositories match this view.','В этом списке нет репозиториев.','Дар ин рӯйхат репозиторий вуҷуд надорад.')));
  for(const repo of repositories){
   const panel=el('section',''),tokenArea=el('div',''),branch=el('input','',{value:'work',maxLength:48,autocomplete:'off'});
   const clearTokens=()=>{for(const node of tokenArea.querySelectorAll('input'))node.value='';tokenArea.replaceChildren()};
   const issue=scope=>async()=>{
    const start=epoch;
    const grant=await call({action:'grant',repositoryId:repo.repositoryId,scope,ref:scope==='write'?'refs/heads/'+branch.value:null});
    if(start!==epoch||!visible)return;
    const token=el('input','',{type:'password',value:grant.secret,readOnly:true,autocomplete:'off',ariaLabel:t('Temporary Git password','Временный пароль Git','Рамзи муваққатии Git')});
    token.onfocus=()=>token.select();
    clearTokens();tokenArea.replaceChildren(el('p',t('Username: studio. Copy the temporary password.','Логин: studio. Скопируйте временный пароль.','Номи корбар: studio. Рамзи муваққатиро нусха гиред.')),token);
    setTimeout(()=>{token.value='';if(token.parentNode===tokenArea)tokenArea.replaceChildren()},Math.max(0,grant.expiresAt-Date.now()));
   };
   panel.append(el('h2',repo.name),el('a',t('Browse files and history','Файлы и история','Файлҳо ва таърих'),{href:'/git-workspace#'+repo.repositoryId}));
   if(!repo.archived&&(!repo.permissions||repo.permissions.includes('write')))panel.append(el('a',t('Open Git editor','Открыть редактор Git','Кушодани муҳаррири Git'),{href:'/git-editor#'+repo.repositoryId}));
   panel.append(el('p',repo.archived?t('Archived · read only','В архиве · только чтение','Дар бойгонӣ · танҳо хондан'):t('Private · main is protected','Приватный · main защищена','Хусусӣ · main ҳифз шудааст')),
    el('pre','git -c credential.helper= clone '+repo.cloneUrl),
    button(t('Read password · 2 min','Пароль чтения · 2 мин','Рамзи хондан · 2 дақ'),issue('read')));
   if(repo.authority!==undefined)panel.append(el('a',t('Access, reviewers and conversations','Доступ, рецензенты и обсуждения','Дастрасӣ, баррасон ва муҳокимаҳо'),{href:'/git-collaboration#'+repo.repositoryId}));
   const label=el('label',t('Push branch: ','Ветка для push: ','Шоха барои push: '));label.append(branch);
   const pullArea=el('div',''),exportArea=el('div','');
   async function loadPulls(){
    const start=epoch,{repository,pulls}=await call({action:'pulls',repositoryId:repo.repositoryId});
    if(start!==epoch||!visible)return;
    clearTokens();pullArea.replaceChildren(el('h3',t('Pull requests','Запросы на слияние','Дархостҳои муттаҳидсозӣ')),
     el('p',repository.shared?t('Independent assigned reviewers approve the exact revision. New commits or permission changes invalidate approvals. Live reviewer sessions are rechecked during merge.','Независимые назначенные рецензенты одобряют точную ревизию. Коммиты и изменения доступа сбрасывают одобрение. При слиянии сессии проверяются повторно.','Баррасони мустақил нусхаи дақиқро тасдиқ мекунанд. Commit ё тағйири дастрасӣ тасдиқҳоро бекор мекунад. Ҳангоми merge сессияҳо аз нав санҷида мешаванд.'):t('Review your changes before merging to main. Owner approval lasts up to five minutes while this session and its recent MFA remain valid; moving either branch requires a new review.',
      'Проверьте изменения перед слиянием в main. Одобрение владельца действует до пяти минут, пока действуют сессия и недавнее подтверждение MFA; изменение любой ветки требует нового запроса.',
      'Пеш аз муттаҳидсозӣ ба main тағйиротро баррасӣ кунед. Тасдиқи соҳиб то панҷ дақиқа, дар ҳудуди муҳлати сессия ва MFA, эътибор дорад; тағйири ҳар шоха баррасии навро талаб мекунад.')));
    const source=el('select','',{ariaLabel:t('Source branch','Исходная ветка','Шохаи манбаъ')}),title=el('input','',{maxLength:120,autocomplete:'off',ariaLabel:t('Pull request title','Название запроса','Унвони дархост')});
    for(const ref of Object.keys(repository.refs).filter(ref=>ref!=='refs/heads/main'))source.append(el('option',ref.slice(11),{value:ref}));
    if(source.options.length&&!repository.archived&&(!repository.permissions||repository.permissions.includes('write'))){
     const create=el('fieldset',''),sourceLabel=el('label',t('Source branch','Исходная ветка','Шохаи манбаъ')),titleLabel=el('label',t('Title','Название','Унвон'));
     sourceLabel.append(source);titleLabel.append(title);
     create.append(el('legend',t('New pull request','Новый запрос','Дархости нав')),sourceLabel,titleLabel,
      button(t('Open pull request','Открыть запрос','Кушодани дархост'),async()=>{
       await call({action:'pullOpen',repositoryId:repo.repositoryId,revision:repository.revision,sourceRef:source.value,title:title.value});await loadPulls();
      }));pullArea.append(create);
    }
    if(!pulls.length)pullArea.append(el('p',t('No pull requests.','Запросов пока нет.','Ҳоло дархост вуҷуд надорад.')));
    for(const pull of pulls){
     const item=el('article',''),comparison=el('div',''),pending=['open','approved'].includes(pull.status);
     const states={open:t('Open','Открыт','Кушода'),approved:t('Approved','Одобрен','Тасдиқшуда'),merged:t('Merged','Объединён','Муттаҳидшуда'),closed:t('Closed','Закрыт','Баста')};
     item.append(el('h4','#'+pull.number+' · '+pull.title),el('p',pull.sourceRef+' → main · '+states[pull.status]),
      el('pre',pull.targetOid+' ← '+pull.sourceOid,{tabIndex:0}));
     if(pending&&pull.stale)item.append(el('p',t('The branch changed. Close this request and open a new review.','Ветка изменилась. Закройте запрос и откройте новый.','Шоха тағйир ёфт. Дархостро баста, баррасии нав кушоед.')));
     if(pending&&!pull.stale){
      item.append(button(t('Review changes','Проверить изменения','Баррасии тағйирот'),async()=>{
       const start=epoch,result=await call({action:'pullCompare',repositoryId:repo.repositoryId,pullId:pull.pullId});
       if(start!==epoch||!visible)return;
       comparison.replaceChildren(el('p',t('Commits: ','Коммитов: ','Commit-ҳо: ')+result.comparison.commits),
        el('pre',result.comparison.diff||t('No file changes; commit history differs.','Файлы не изменены; отличается история.','Файлҳо яксонанд; таърих фарқ мекунад.'),{tabIndex:0}));
       if(!repository.archived&&pull.canApprove!==false)comparison.append(button(t('Approve these changes','Одобрить эти изменения','Тасдиқи ин тағйирот'),async()=>{
         await call({action:'pullApprove',repositoryId:repo.repositoryId,pullId:pull.pullId,sourceOid:result.comparison.sourceOid,targetOid:result.comparison.targetOid});await loadPulls();
        }));
      }));
      if(pull.status==='approved'&&!repository.archived&&pull.canMerge!==false)item.append(button(t('Merge approved changes','Объединить одобренные изменения','Муттаҳидсозии тағйироти тасдиқшуда'),async()=>{
       await call({action:'pullMerge',repositoryId:repo.repositoryId,pullId:pull.pullId,revision:repository.revision,sourceOid:pull.sourceOid,targetOid:pull.targetOid});await load();
      }));
     }
     if(pending&&!repository.archived&&pull.canClose!==false)item.append(button(t('Close pull request','Закрыть запрос','Бастани дархост'),async()=>{
      await call({action:'pullClose',repositoryId:repo.repositoryId,pullId:pull.pullId});await loadPulls();
     }));
     if(pull.mergedOid)item.append(el('pre',pull.mergedOid,{tabIndex:0}));
     item.append(comparison);pullArea.append(item);
    }
   }
   if(!repo.archived&&(!repo.permissions||repo.permissions.includes('write')))panel.append(label,button(t('Single push password · 2 min','Пароль для одного push · 2 мин','Рамз барои як push · 2 дақ'),issue('write')));
   panel.append(button(t('Revoke all Git passwords','Отозвать все пароли Git','Бозхондани ҳамаи рамзҳои Git'),async()=>{
     await call({action:'revoke',repositoryId:repo.repositoryId});clearTokens();
    }),tokenArea,el('pre',Object.entries(repo.refs).map(([name,oid])=>name+' '+oid).join('\n'),{tabIndex:0}),
    button(t('Pull requests','Запросы на слияние','Дархостҳои муттаҳидсозӣ'),loadPulls),pullArea,
    button(t('Download Git bundle','Скачать Git bundle','Гирифтани Git bundle'),()=>downloadBundle(repo,exportArea)),exportArea);
   const settings=el('fieldset','');settings.append(el('legend',t('Repository settings','Настройки репозитория','Танзимоти репозиторий')));
   if(!repo.archived){
    const name=el('input','',{value:repo.name,maxLength:60,autocomplete:'off'}),nameLabel=el('label',t('Repository name','Название репозитория','Номи репозиторий'));
    nameLabel.append(name);settings.append(nameLabel,button(t('Rename repository','Переименовать репозиторий','Иваз кардани номи репозиторий'),async()=>{
     await call({action:'repositoryRename',repositoryId:repo.repositoryId,revision:repo.revision,name:name.value});await load();
    }));
   }
   settings.append(el('p',t('Archiving keeps Git history readable, blocks writes and clears owner approvals and Git passwords. Unarchiving requires new approvals and passwords.',
    'Архив сохраняет историю для чтения, запрещает запись и сбрасывает одобрения владельца и пароли Git. После восстановления нужны новые одобрения и пароли.',
    'Бойгонӣ таърихи Git-ро барои хондан нигоҳ медорад, сабтро манъ мекунад ва тасдиқи соҳиб ва рамзҳои Git-ро бекор мекунад. Баъди баровардан аз бойгонӣ тасдиқ ва рамзҳои нав лозиманд.')),
    button(repo.archived?t('Unarchive repository','Восстановить из архива','Баровардан аз бойгонӣ'):t('Archive repository','Архивировать репозиторий','Ба бойгонӣ гузоштан'),async()=>{
     await call({action:repo.archived?'repositoryUnarchive':'repositoryArchive',repositoryId:repo.repositoryId,revision:repo.revision});await load();
    }));if(!repo.permissions||repo.permissions.includes('manage'))panel.append(settings);
   $('repositories').append(panel);
  }
 }
 function labels(){
  document.documentElement.lang=select.value;
  $('description').textContent=t('Canonical Git history. Private repositories up to 4 MiB. Create a branch before pushing; main cannot be pushed directly.',
   'Исходная история Git. Приватные репозитории до 4 МиБ. Перед push создайте ветку; прямая запись в main запрещена.',
   'Таърихи аслии Git. Репозиторийҳои хусусӣ то 4 MiB. Пеш аз push шоха созед; сабти мустақим ба main манъ аст.');
  $('create-label').textContent=t('New Git repository','Новый Git-репозиторий','Репозиторийи нави Git');
  $('name-label').textContent=t('Name','Название','Ном');
  $('search-label').textContent=t('Search your repositories','Поиск ваших репозиториев','Ҷустуҷӯи репозиторийҳои шумо');
  $('visibility-label').textContent=t('Repository visibility','Видимость репозитория','Дастрасии репозиторий');
  $('private-label').textContent=t('Private','Приватный','Хусусӣ');
  $('public-label').textContent=t('Public snapshot','Публичный снимок','Нусхаи оммавӣ');
  $('visibility-note').textContent=t('Public choice creates the repository privately first. Review and confirm to publish a read-only snapshot. Future edits are not published automatically.',
   'Публичный выбор сначала создаёт приватный репозиторий. Проверьте и подтвердите публикацию снимка только для чтения. Следующие правки не публикуются автоматически.',
   'Бо интихоби оммавӣ репозиторий аввал хусусӣ сохта мешавад. Нусхаи танҳо барои хонданро баррасӣ ва барои нашр тасдиқ кунед. Тағйироти баъдӣ худкор нашр намешаванд.');
  createLabel();
  $('refresh').textContent=t('Refresh','Обновить','Навсозӣ');
 }
 select.onchange=()=>{labels();task(load)};
 $('refresh').onclick=()=>task(load);
 $('search').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();task(load)}};
 $('search').onsearch=()=>task(load);
 $('private-choice').onchange=createLabel;$('public-choice').onchange=createLabel;
 $('create').onclick=()=>task(async()=>{
  const start=epoch,publicChoice=$('public-choice').checked;
  if(publicChoice&&(!publishing?.namespace||publishing?.publishingEnabled!==true))throw Error('failed');
  const result=await call({action:'create',name:$('name').value});
  if(start!==epoch||!visible)return;
  if(!repositoryId(result?.repositoryId))throw Error('failed');
  $('name').value='';$('search').value='';
  location.assign((publicChoice?'/git-publication#':'/git-editor#')+result.repositoryId);
 });
 $('name').onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();$('create').click()}};
 labels();task(load);
}
