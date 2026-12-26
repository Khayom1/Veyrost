import {createChangeLinksClient,changeLinksCss} from './change-links-client.mjs';
// Opt-in same-origin collaboration page; every action goes to the real native
// API and scoped PostgreSQL adapter. There is no browser persistence.
export function nativeGitCollaborationRoute(req,options){
 const changeLinks=options?.changeLinks===undefined?false:options.changeLinks;
 if(typeof changeLinks!=='boolean')throw TypeError('changeLinks must be boolean');
 const url=new URL(req.url);
 if(req.method!=='GET'||url.search||url.origin!=='https://studio.veyrost.com'||
  !['/git-collaboration','/git-collaboration.js','/git-collaboration.css'].includes(url.pathname))return null;
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
 if(options?.enabled!==true||typeof options?.store?.collaborate!=='function')return new Response(null,{status:503,headers});
 if(url.pathname.endsWith('.js'))return new Response('('+client.toString()+')('+(changeLinks?createChangeLinksClient.toString():'null')+');',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
 if(url.pathname.endsWith('.css'))return new Response(css+(changeLinks?changeLinksCss:''),{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>Collaboration · VEYROST Studio</title><link rel="stylesheet" href="/git-collaboration.css"><body><header><a href="/git-repositories">VEYROST Studio · Git</a>'+
 '<select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></header>'+
 '<main><h1 id="heading"></h1><p id="status" role="status" aria-live="polite"></p><div id="controls"><label id="repo-label" for="repository"></label><select id="repository"></select><button type="button" id="refresh"></button></div>'+
 '<section id="access"></section><section id="pulls"></section><section id="detail"></section>'+(changeLinks?'<section id="change-links" hidden></section>':'')+'<section id="audit"></section></main><script src="/git-collaboration.js" defer></script></body></html>',
 {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
const css=`:root{color-scheme:light dark;font-family:system-ui,sans-serif;line-height:1.5}body{margin:0}
header,main{max-width:66rem;margin:auto;padding:1rem}header{display:flex;justify-content:space-between;gap:1rem}
section,article,fieldset{padding:1rem;border:1px solid GrayText;border-radius:.5rem;margin:1rem 0;min-width:0}
h1,h2,h3,h4{line-height:1.25;overflow-wrap:anywhere}label{display:block;margin:.5rem 0}
button,input,textarea,select{font:inherit;min-height:2.75rem;max-width:100%;box-sizing:border-box}input,textarea{width:100%}textarea{min-height:5rem}
button{padding:.4rem .7rem;margin:.3rem;cursor:pointer}p,li{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere}
#status{min-height:1.5rem}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,pre:focus-visible{outline:3px solid Highlight;outline-offset:3px}
@media(max-width:40rem){header,main,section,article,fieldset{padding:.7rem}button{width:100%;margin:.3rem 0}header{flex-wrap:wrap}}`;
function client(changeLinksFactory){
 'use strict';
 const $=id=>document.getElementById(id),language=$('language');
 language.value=['ru','tg'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 const t=(en,ru,tg)=>({en,ru,tg}[language.value]||en);
 const el=(tag,text='',props={})=>Object.assign(document.createElement(tag),{textContent:text,...props});
 const uuid=v=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
 let selected=uuid(location.hash.slice(1))?location.hash.slice(1):'',selectedPull='',state=null,visible=true,serial=0,current;
 let changeLinks=null,linkSubject='',viewedContext=null,lastLocale=language.value,navigationApproved=false;
 const linkContext=()=>viewedContext?{...viewedContext,subjectId:linkSubject,generation:serial}:{subjectId:linkSubject,generation:serial};
 const clear=()=>{navigationApproved=false;changeLinks?.clear();linkSubject='';viewedContext=null;state=null;selected='';selectedPull='';for(const input of document.querySelectorAll('input,textarea'))input.value='';for(const id of ['access','pulls','detail','audit'])$(id).replaceChildren();$('repository').replaceChildren()};
 const live=c=>visible&&current===c&&!c.signal.aborted;
 function dirtyForms(except){return [...document.querySelectorAll('form')].filter(f=>f!==except&&f.dataset.dirty==='true')}
 function reconcile(except){
  if(changeLinks&&!changeLinks.canLeave())return false;
  return !dirtyForms(except).length||window.confirm(t('Discard unsaved form edits and continue?','Сбросить несохранённые изменения формы и продолжить?','Тағйироти захиранашудаи майдонҳо пок шуда, идома ёбад?'));
 }
 function transition(fn,except){if(current||!visible||!reconcile(except))return false;changeLinks?.bind(null);return task(fn)}
 async function identityCheck(){
  if(!changeLinks)return;
  try{linkSubject=await changeLinks.identify()}catch(e){throw Error(e.code==='ACCESS_DENIED'?'access':'failed')}
 }
 async function call(data,c){
  const response=await fetch('/api/native-git',{method:'POST',redirect:'error',signal:c.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!response.ok)throw Error([401,403].includes(response.status)?'access':response.status===409?'conflict':response.status===413?'quota':'failed');
  if(!response.body||!response.headers.get('content-type')?.startsWith('application/json'))throw Error('failed');
  const reader=response.body.getReader();let total=0,count=0;const chunks=[];
  try{
   for(;;){const {value,done}=await reader.read();if(!live(c))throw Error('stale');if(done)break;
    if(++count>8192||!(value instanceof Uint8Array)||(total+=value.length)>1048576)throw Error('failed');chunks.push(value);}
   const all=new Uint8Array(total);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length;}
   const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));await identityCheck();
   if(!live(c))throw Error('stale');
   if(value.subjectId!==undefined&&(linkSubject&&value.subjectId!==linkSubject||state?.subjectId&&value.subjectId!==state.subjectId)){clear();throw Error('access')}
   return value;
  }finally{void reader.cancel().catch(()=>{});reader.releaseLock()}
 }
 async function task(fn){
  if(!visible||current)return;
  const controller=new AbortController(),c={signal:controller.signal,id:++serial,controller};current=c;
  const timer=setTimeout(()=>controller.abort(),20000);$('controls').inert=true;language.disabled=true;
  if(changeLinks)document.getElementById('change-links').inert=true;
  for(const id of ['access','pulls','detail','audit'])$(id).inert=true;$('status').textContent='…';
  try{await fn(c);if(live(c))$('status').textContent='';}
  catch(error){if(visible&&current===c){
   if(error.message==='access')clear();
   $('status').textContent=c.signal.aborted?t('The request timed out. Refresh to verify its outcome.','Время ожидания истекло. Обновите данные, чтобы проверить результат.','Муҳлати интизорӣ гузашт. Барои санҷидани натиҷа навсозӣ кунед.'):
    error.message==='access'?t('Access was denied. Verify Account MFA, membership and repository permissions.','Доступ запрещён. Проверьте MFA Account, членство и права.','Дастрасӣ рад шуд. MFA-и Account, узвият ва иҷозатҳоро санҷед.'):
    error.message==='conflict'?t('The repository or permission revision changed. Refresh before trying again.','Ревизия или права изменились. Обновите данные перед повтором.','Нусха ё иҷозатҳо тағйир ёфтанд. Пеш аз такрор навсозӣ кунед.'):
    error.message==='quota'?t('The bounded resource limit was reached.','Достигнут лимит ресурсов.','Ба маҳдудияти захира расидед.'):
    t('Request failed. Refresh the current state.','Запрос не выполнен. Обновите состояние.','Дархост иҷро нашуд. Ҳолати ҷориро навсозӣ кунед.');
  }}
  finally{clearTimeout(timer);controller.abort();if(current===c){current=null;$('controls').inert=false;language.disabled=false;
   for(const id of ['access','pulls','detail','audit'])$(id).inert=false;
   if(changeLinks){document.getElementById('change-links').inert=false;changeLinks.bind(linkContext());void changeLinks.refresh()}}}
 }
 const button=(label,fn)=>el('button',label,{type:'button',onclick:()=>transition(fn)});
 function field(parent,label,{value='',max=2000,area=false,options}={}){
  const labelNode=el('label',label),input=options?el('select','',{ariaLabel:label}):
   el(area?'textarea':'input','',{value,maxLength:max,autocomplete:'off',ariaLabel:label});
  if(options)for(const [v,n] of options)input.append(el('option',n,{value:v}));input.value=value;
  labelNode.append(input);parent.append(labelNode);return input;
 }
 function form(parent,title,build,submit){
  const f=el('form'),group=el('fieldset');group.append(el('legend',title));const values=build(group);
  group.append(el('button',submit||title,{type:'submit'}));f.append(group);
  f.addEventListener('input',()=>{f.dataset.dirty='true'});f.addEventListener('change',()=>{f.dataset.dirty='true'});
  f.onsubmit=e=>{e.preventDefault();void transition(async c=>{const data=values();await call({repositoryId:selected,...data},c);await load(c);},f);};
  parent.append(f);
 }
 const roles=()=>[['maintainer',t('Maintainer','Сопровождающий','Нигоҳдоранда')],['developer',t('Developer','Разработчик','Таҳиягар')],
 ['reviewer',t('Reviewer','Рецензент','Баррас')],['readonly',t('Read only','Только чтение','Танҳо хондан')]];
 function labels(){
  document.documentElement.lang=language.value;$('heading').textContent=t('Repository collaboration','Совместная работа в репозитории','Ҳамкорӣ дар репозиторий');
  $('repo-label').textContent=t('Repository','Репозиторий','Репозиторий');$('refresh').textContent=t('Refresh','Обновить','Навсозӣ');
  language.setAttribute('aria-label',t('Language','Язык','Забон'));
 }
 async function load(c){
  const listing=await call({action:'list'},c);
  let next=listing.repositories.find(v=>v.repositoryId===selected)||listing.repositories[0];
  if(!next){if(live(c)){clear();$('access').append(el('p',t('No accessible repositories.','Нет доступных репозиториев.','Репозиторийи дастрас нест.')));}return;}
  const id=next.repositoryId;
  const [access,pulls]=await Promise.all([call({action:'accessView',repositoryId:id},c),call({action:'pulls',repositoryId:id},c)]);
  if(!live(c))return;
  selected=id;state={repo:pulls.repository,access:access.access,grants:access.grants,audit:access.audit,subjectId:access.subjectId,pulls:pulls.pulls};
  $('repository').replaceChildren(...listing.repositories.map(v=>el('option',v.name,{value:v.repositoryId})));$('repository').value=id;
  render();if(selectedPull&&state.pulls.some(p=>p.pullId===selectedPull))await detail(c);else selectedPull='';
 }
 function render(){
  viewedContext=null;changeLinks?.bind(null);
  const {repo,access,grants,pulls,audit}=state,manage=access.permissions.includes('manage'),write=access.permissions.includes('write');
  const section=$('access');section.replaceChildren(el('h2',repo.name),el('p',t('Permissions: ','Права: ','Иҷозатҳо: ')+access.permissions.join(', ')),
   el('a',t('Organizations and team identities','Организации и участники команд','Ташкилотҳо ва шахсиятҳои даста'),{href:'/organizations'}));
  if(access.orgId)section.append(el('p',t('Organization: ','Организация: ','Ташкилот: ')+access.orgId));
  if(manage&&!repo.archived&&!access.shared)form(section,t('Enable private collaboration','Включить приватную совместную работу','Фаъол кардани ҳамкории хусусӣ'),group=>{
   group.append(el('p',t('This keeps the repository private. Existing personal Git grants stop working. Shared merges require an independent reviewer with recent MFA. Type the repository name to confirm.',
    'Репозиторий остаётся приватным. Личные Git-пароли перестанут работать. Слияния требуют независимого рецензента с недавним MFA. Введите имя репозитория.',
    'Репозиторий хусусӣ мемонад. Рамзҳои шахсии Git бекор мешаванд. Merge барраси мустақил бо MFA-и навро талаб мекунад. Номи репозиторийро ворид кунед.')));
   const confirmation=field(group,t('Repository name confirmation','Подтверждение имени репозитория','Тасдиқи номи репозиторий'),{max:60});
   return()=>({action:'accessEnable',revision:repo.revision,confirmation:confirmation.value});
  });
  if(manage&&!repo.archived&&!access.orgId)form(section,t('Transfer logical ownership to organization','Передать управление организации','Додани идоракунӣ ба ташкилот'),group=>{
   group.append(el('p',t('Only the personal repository owner and a current organization owner/administrator can adopt it. Previous individual grants are removed. The repository has no owner fallback after adoption.',
    'Передача доступна личному владельцу с ролью владельца или администратора организации. Прежние индивидуальные права удаляются. Обход через личного владельца отсутствует.',
    'Гузариш танҳо барои соҳиби шахсӣ бо нақши соҳиб ё мудири ташкилот дастрас аст. Иҷозатҳои шахсии пешина тоза мешаванд. Роҳи бозгашти иҷозати соҳиби шахсӣ вуҷуд надорад.')));
   const org=field(group,t('Organization ID','ID организации','ID-и ташкилот'),{max:36}),confirmation=field(group,t('Confirm repository name','Подтвердите имя репозитория','Номи репозиторийро тасдиқ кунед'),{max:60});
   return()=>({action:'accessAdopt',revision:repo.revision,accessRevision:access.accessRevision,orgId:org.value,confirmation:confirmation.value});
  });
  if(manage&&access.shared){
   for(const grant of grants){
    const row=el('article','');row.append(el('p',grant.kind+' · '+grant.target+' · '+grant.role),button(t('Revoke access','Отозвать доступ','Бозхондани дастрасӣ'),async c=>{
     await call({action:'accessRevoke',repositoryId:selected,accessRevision:access.accessRevision,kind:grant.kind,target:grant.target},c);await load(c);
    }));section.append(row);
   }
   if(!repo.archived){
    form(section,t('Grant repository access','Предоставить доступ к репозиторию','Додани дастрасӣ ба репозиторий'),group=>{
     const kind=field(group,t('Principal type','Тип участника','Навъи иштирокчӣ'),{value:'subject',options:[['subject',t('Account identity','Учётная запись Account','Шахсияти Account')],...(access.orgId?[['team',t('Organization team','Команда организации','Дастаи ташкилот')]]:[])]}),
      target=field(group,t('Account or team ID','ID Account или команды','ID-и Account ё даста'),{max:36}),
      role=field(group,t('Repository role','Роль в репозитории','Нақш дар репозиторий'),{value:'readonly',options:roles()});
     return()=>({action:'accessGrant',accessRevision:access.accessRevision,kind:kind.value,target:target.value,role:role.value});
    });
    form(section,t('Branch and review protection','Защита веток и рецензирование','Ҳифзи шоха ва баррасӣ'),group=>{
     const count=field(group,t('Required independent approvals','Независимых одобрений требуется','Тасдиқҳои мустақили ҳатмӣ'),{value:String(access.requiredApprovals),options:[['1','1'],['2','2'],['3','3']]}),
      refs=field(group,t('Protected refs, one per line','Защищённые refs, по одному на строку','Ref-ҳои ҳифзшуда, ҳар яке дар сатри нав'),{area:true,max:600,value:access.protectedRefs.join('\n')});
     group.append(el('p',t('main always remains protected. Permission and protection changes invalidate grants and approvals.','main всегда защищена. Изменения прав и защиты сбрасывают пароли и одобрения.','main ҳамеша ҳифз мешавад. Тағйири иҷозат ё ҳифз рамзҳо ва тасдиқҳоро бекор мекунад.')));
     return()=>({action:'accessSettings',accessRevision:access.accessRevision,requiredApprovals:Number(count.value),protectedRefs:refs.value.split('\n').map(v=>v.trim()).filter(Boolean)});
    });
   }
  }
  const pullArea=$('pulls');pullArea.replaceChildren(el('h2',t('Pull requests','Запросы на слияние','Дархостҳои merge')));
  if(write&&!repo.archived){
   const branches=Object.keys(repo.refs).filter(v=>v!=='refs/heads/main');
   if(branches.length)form(pullArea,t('Open pull request','Открыть запрос','Кушодани дархост'),group=>{
    const ref=field(group,t('Source branch','Исходная ветка','Шохаи манбаъ'),{value:branches[0],options:branches.map(v=>[v,v.slice(11)])}),
     title=field(group,t('Title','Название','Унвон'),{max:120});
    return()=>({action:'pullOpen',revision:repo.revision,sourceRef:ref.value,title:title.value});
   });
  }
  for(const pull of pulls)pullArea.append(button('#'+pull.number+' · '+pull.title+' · '+pull.status,async c=>{selectedPull=pull.pullId;await detail(c);}));
  $('detail').replaceChildren();
  $('audit').replaceChildren();if(manage){$('audit').append(el('h2',t('Access and review history','История доступа и рецензирования','Таърихи дастрасӣ ва баррасӣ')));
   for(const event of audit)$('audit').append(el('p','#'+event.sequence+' · '+event.action+' · '+event.actor+' · '+event.at));}
 }
 async function detail(c,cursor=null,expected=null){
  const result=await call({action:'pullDetail',repositoryId:selected,pullId:selectedPull,cursor},c);
  if(!live(c))return;
  const {repository:repo,pull,comments}=result,section=$('detail'),can=permission=>repo.permissions.includes(permission);
  if(repo.repositoryId!==selected||pull.pullId!==selectedPull)throw Error('access');
  if(expected&&(repo.revision!==expected.link.target.repositoryRevision||pull.pullId!==expected.pull.pullId||
   pull.reviewEpoch!==expected.pull.reviewEpoch||pull.sourceOid!==expected.pull.sourceOid||pull.targetOid!==expected.pull.targetOid))throw Error('conflict');
  viewedContext=repo.orgId?{kind:'pull',repositoryId:repo.repositoryId,repositoryRevision:repo.revision,pullId:pull.pullId}:null;
  section.replaceChildren(el('h2','#'+pull.number+' · '+pull.title),el('p',t('Author: ','Автор: ','Муаллиф: ')+pull.authorId),
   el('p',t('Stored approvals: ','Сохранённых одобрений: ','Тасдиқҳои сабтшуда: ')+pull.approvalCount+'/'+pull.requiredApprovals),
   el('p',t('Reviewer sessions and permissions are verified again before merge commits.','Перед фиксацией слияния сессии и права рецензентов проверяются повторно.','Пеш аз сабти merge сессия ва иҷозати баррасон аз нав санҷида мешаванд.')),
   el('pre',pull.sourceOid+' → '+pull.targetOid,{tabIndex:0}));
  const pending=['open','approved'].includes(pull.status);
  if(pull.stale)section.append(el('p',t('The pinned branches changed. Close this request and open a new review.','Закреплённые ветки изменились. Закройте запрос и откройте новый.','Шохаҳои сабтшуда тағйир ёфтанд. Дархостро баста, баррасии нав кушоед.')));
  const comparison=el('div');section.append(comparison);
  if(pending&&!pull.stale)section.append(button(t('Compare exact commits','Сравнить точные коммиты','Муқоисаи commit-ҳои дақиқ'),async ctx=>{
   const result=await call({action:'pullCompare',repositoryId:selected,pullId:pull.pullId},ctx);if(!live(ctx))return;
   comparison.replaceChildren(el('pre',result.comparison.diff,{tabIndex:0}));
   if(pull.canApprove&&!repo.archived)comparison.append(button(t('Approve compared commits','Одобрить сравниваемые коммиты','Тасдиқи commit-ҳои муқоисашуда'),async next=>{
    await call({action:'pullApprove',repositoryId:selected,pullId:pull.pullId,sourceOid:pull.sourceOid,targetOid:pull.targetOid},next);await load(next);
   }));
  }));
  if(pending&&!repo.archived){
   if(pull.status==='approved'&&pull.canMerge&&!pull.stale)section.append(button(t('Merge approved commits','Объединить одобренные коммиты','Муттаҳидсозии commit-ҳои тасдиқшуда'),async ctx=>{
    await call({action:'pullMerge',repositoryId:selected,pullId:pull.pullId,revision:repo.revision,sourceOid:pull.sourceOid,targetOid:pull.targetOid},ctx);await load(ctx);
   }));
   if(pull.canClose)section.append(button(t('Close pull request','Закрыть запрос','Бастани дархост'),async ctx=>{
    await call({action:'pullClose',repositoryId:selected,pullId:pull.pullId},ctx);await load(ctx);
   }));
   if(repo.shared&&can('merge'))form(section,t('Assign independent reviewers','Назначить независимых рецензентов','Таъини баррасони мустақил'),group=>{
    const reviewers=field(group,t('Account IDs separated by commas','ID Account через запятую','ID-ҳои Account бо вергул ҷудо'),{max:300,value:pull.reviewers.join(',')});
    group.append(el('p',t('Empty means any eligible independent reviewer. Reassignment invalidates previous approvals.','Пустое поле разрешает любого подходящего независимого рецензента. Переназначение сбрасывает одобрения.','Майдони холӣ ҳар барраси мустақили иҷозатдорро қабул мекунад. Таъини дубора тасдиқҳоро бекор мекунад.')));
    return()=>({action:'reviewAssign',pullId:pull.pullId,reviewEpoch:pull.reviewEpoch,reviewers:reviewers.value.split(',').map(v=>v.trim()).filter(Boolean)});
   });
   if(repo.shared&&(can('write')||can('review')))form(section,t('Add review comment','Добавить комментарий','Иловаи шарҳи баррасӣ'),group=>{
    const parent=field(group,t('Conversation','Обсуждение','Муҳокима'),{value:'',options:[['',t('New conversation','Новое обсуждение','Муҳокимаи нав')],...comments.filter(x=>!x.parentId&&!x.deleted).map(x=>[x.id,x.body.slice(0,70)])]}),
     body=field(group,t('Comment','Комментарий','Шарҳ'),{area:true,max:2000});
    return()=>({action:'reviewComment',pullId:pull.pullId,parentId:parent.value||null,body:body.value});
   });
  }
  if(cursor)section.append(button(t('First comment page','Первая страница комментариев','Саҳифаи якуми шарҳҳо'),ctx=>detail(ctx,null)));
  if(result.nextCursor)section.append(button(t('Next comment page','Следующая страница комментариев','Саҳифаи навбатии шарҳҳо'),ctx=>detail(ctx,result.nextCursor)));
  for(const comment of comments){
   const item=el('article');item.append(el('h3',comment.authorId),el('p',comment.deleted?t('Comment removed','Комментарий удалён','Шарҳ ҳазф шуд'):comment.body));
   if(comment.parentId)item.append(el('p',t('Reply to ','Ответ на ','Ҷавоб ба ')+comment.parentId));
   if(!comment.parentId)item.append(el('p',comment.resolved?t('Resolved','Решено','Ҳалшуда'):t('Open conversation','Открытое обсуждение','Муҳокимаи кушода')));
   if(pending&&!repo.archived&&!comment.deleted){
    const target={repositoryId:selected,pullId:pull.pullId,commentId:comment.id,commentRevision:comment.revision};
    if(!comment.parentId&&(can('review')||can('merge')))item.append(button(comment.resolved?t('Reopen conversation','Возобновить обсуждение','Боз кардани муҳокима'):t('Resolve conversation','Завершить обсуждение','Ҳалли муҳокима'),async ctx=>{
     await call({action:'reviewResolve',...target,resolved:!comment.resolved},ctx);await load(ctx);
    }));
    if(comment.authorId===state.subjectId&&(can('write')||can('review')))form(item,t('Edit comment','Изменить комментарий','Таҳрири шарҳ'),group=>{
     const body=field(group,t('Comment text','Текст комментария','Матни шарҳ'),{area:true,max:2000,value:comment.body});
     return()=>({action:'reviewEditComment',...target,body:body.value});
    });
    if(comment.authorId===state.subjectId||can('manage'))item.append(button(t('Delete comment text','Удалить текст комментария','Ҳазфи матни шарҳ'),async ctx=>{
     await call({action:'reviewDeleteComment',...target},ctx);await load(ctx);
    }));
   }
   section.append(item);
  }
  changeLinks?.bind(linkContext());
 }
 window.addEventListener('pagehide',()=>{visible=false;serial++;current?.controller.abort();current=null;clear();$('status').textContent='';});
 window.addEventListener('pageshow',event=>{visible=true;if(event.persisted)queueMicrotask(()=>void task(start))});
 async function openResolved(value){
  const target=value.link.target,c=current;if(!c||!live(c))throw Error('stale');
  const listing=await call({action:'list'},c);
  if(!listing.repositories.some(r=>r.repositoryId===target.repositoryId))throw Error('access');
  const access=await call({action:'accessView',repositoryId:target.repositoryId},c);
  const pulls=await call({action:'pulls',repositoryId:target.repositoryId},c);
  if(pulls.repository.revision!==target.repositoryRevision||!pulls.pulls.some(p=>p.pullId===value.pull.pullId))throw Error('conflict');
  selected=target.repositoryId;selectedPull=value.pull.pullId;
  state={repo:pulls.repository,access:access.access,grants:access.grants,audit:access.audit,subjectId:access.subjectId,pulls:pulls.pulls};
  $('repository').replaceChildren(...listing.repositories.map(r=>el('option',r.name,{value:r.repositoryId})));$('repository').value=selected;
  render();await detail(c,null,value);
 }
 async function start(c){
  await identityCheck();if(changeLinks&&await changeLinks.resolveFragment(location.hash,'pull'))return;
  await load(c);
 }
 if(typeof changeLinksFactory==='function'){
  changeLinks=changeLinksFactory({enabled:true,mount:document.getElementById('change-links'),page:'pull',getLocale:()=>language.value,
   getContext:linkContext,isCurrent:()=>visible,onIdentityDenied:()=>{current?.controller.abort();clear();$('status').textContent=t('Access changed. Sign in again and reload.','Доступ изменился. Войдите снова и обновите страницу.','Дастрасӣ тағйир ёфт. Аз нав ворид шуда, саҳифаро нав кунед.')},
   beforeNavigate:({resolving})=>{if(resolving)return true;navigationApproved=reconcile();return navigationApproved},applyResolved:openResolved});
  document.addEventListener('click',event=>{if(event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.target.closest?.('a[href]')){navigationApproved=reconcile();if(!navigationApproved)event.preventDefault()}});
  window.addEventListener('hashchange',()=>void transition(start));
 }
 window.addEventListener('beforeunload',event=>{const approved=navigationApproved;navigationApproved=false;if(!approved&&dirtyForms().length){event.preventDefault();event.returnValue=''}});
 language.onchange=()=>{if(transition(async c=>{lastLocale=language.value;labels();await load(c)})===false)language.value=lastLocale};
 $('refresh').onclick=()=>transition(load);
 $('repository').onchange=()=>{const next=$('repository').value;if(transition(async c=>{selected=next;selectedPull='';await load(c)})===false)$('repository').value=selected};
 labels();void task(start);
}
