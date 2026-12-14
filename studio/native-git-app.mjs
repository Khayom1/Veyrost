import {createNativeGitApi} from './native-git-service.mjs';

// Standalone opt-in Studio page. The owner must connect this with the existing
// Studio gateway and an isolated native Git service before mounting the routes.
export function createNativeGitApp(options={}){
 const api=createNativeGitApi(options);
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
 return async req=>{
  if(options.enabled!==true)return new Response(null,{status:503,headers});
  const url=new URL(req.url);
  if(url.origin!=='https://studio.veyrost.com'||url.search)return new Response(null,{status:404,headers});
  if(url.pathname==='/api/native-git')return api(req);
  if(req.method!=='GET'||!['/git-repositories','/native-git.js'].includes(url.pathname))return new Response(null,{status:404,headers});
  if(url.pathname==='/native-git.js')return new Response('('+nativeGitClient.toString()+')();',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
   '<title>Git · VEYROST Studio</title><body><header><a href="/">VEYROST Studio</a> <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></header>'+
   '<main><h1>Git</h1><p id="description"></p><p id="status" role="status" aria-live="polite"></p><fieldset id="controls"><legend id="create-label"></legend><label id="name-label" for="name"></label> <input id="name" maxlength="60" autocomplete="off"><button id="create" type="button"></button><button id="refresh" type="button"></button></fieldset><div id="repositories"></div></main><script src="/native-git.js" defer></script></body></html>',
   {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 };
}

function nativeGitClient(){
 'use strict';
 const $=id=>document.getElementById(id),select=$('language');
 select.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const t=(en,ru,tg)=>({en,ru,tg}[select.value]||en);
 const el=(name,text,props={})=>Object.assign(document.createElement(name),{textContent:text,...props});
 let busy=false,epoch=0,visible=true;
 const clearPanels=()=>{
  for(const node of document.querySelectorAll('input[type="password"]'))node.value='';
  $('repositories').replaceChildren();
 };
 const clearPrivate=()=>{clearPanels();$('name').value=''};
 window.addEventListener('pagehide',()=>{epoch++;visible=false;busy=false;clearPrivate()});
 window.addEventListener('pageshow',event=>{visible=true;if(event.persisted)task(load)});
 async function call(data){
  const response=await fetch('/api/native-git',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!response.ok)throw Error([401,403].includes(response.status)?'signin':response.status===413?'quota':'failed');
  return response.json();
 }
 async function task(fn){
  if(busy||!visible)return;
  const start=epoch;
  busy=true;$('controls').disabled=true;$('repositories').inert=true;$('status').textContent='…';
  try{await fn();if(start===epoch)$('status').textContent=''}
  catch(error){if(start!==epoch)return;if(error.message==='signin')clearPrivate();$('status').textContent=error.message==='signin'?t('Sign in and verify MFA in Account.','Войдите и подтвердите MFA в Account.','Дар Account ворид шавед ва MFA-ро тасдиқ кунед.'):
   error.message==='quota'?t('Repository quota reached.','Достигнут лимит репозитория.','Маҳдудияти репозиторий фаро расид.'):
   t('Request failed. Refresh the repository before trying again.','Ошибка. Обновите репозиторий перед повтором.','Дархост иҷро нашуд. Пеш аз такрор репозиторийро навсозӣ кунед.')}
  finally{if(start===epoch){busy=false;$('controls').disabled=false;$('repositories').inert=false}}
 }
 const button=(text,fn)=>el('button',text,{type:'button',onclick:()=>task(fn)});
 async function load(){
  const start=epoch;
  const {repositories}=await call({action:'list'});
  if(start!==epoch||!visible)return;
  clearPanels();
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
   panel.append(el('h2',repo.name),el('p',t('Private · main is protected','Приватный · main защищена','Хусусӣ · main ҳифз шудааст')),
    el('pre','git -c credential.helper= clone '+repo.cloneUrl),
    button(t('Read password · 2 min','Пароль чтения · 2 мин','Рамзи хондан · 2 дақ'),issue('read')));
   const label=el('label',t('Push branch: ','Ветка для push: ','Шоха барои push: '));label.append(branch);
   panel.append(label,button(t('Single push password · 2 min','Пароль для одного push · 2 мин','Рамз барои як push · 2 дақ'),issue('write')),
    button(t('Revoke all Git passwords','Отозвать все пароли Git','Бозхондани ҳамаи рамзҳои Git'),async()=>{
     await call({action:'revoke',repositoryId:repo.repositoryId});clearTokens();
    }),tokenArea,el('pre',Object.entries(repo.refs).map(([name,oid])=>name+' '+oid).join('\n')));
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
  $('create').textContent=t('Create private repository','Создать приватный репозиторий','Сохтани репозиторийи хусусӣ');
  $('refresh').textContent=t('Refresh','Обновить','Навсозӣ');
 }
 select.onchange=()=>{labels();task(load)};
 $('refresh').onclick=()=>task(load);
 $('create').onclick=()=>task(async()=>{await call({action:'create',name:$('name').value});$('name').value='';await load()});
 labels();task(load);
}
