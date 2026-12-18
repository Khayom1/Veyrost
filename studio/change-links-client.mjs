// Serialized into the three private pages. Keep every browser dependency inside
// this factory; candidate metadata and uncertain operations remain in memory.
export function createChangeLinksClient(options){
 'use strict';
 options=options||{};
 const {enabled=false}=options;
 if(typeof enabled!=='boolean')throw TypeError('changeLinks must be boolean');
 const noop=()=>false;
 if(!enabled)return Object.freeze({bind:noop,refresh:noop,clear:noop,dispose:noop,resolveFragment:async()=>false,identify:async()=>'',hasPending:noop,canLeave:()=>true,relabel:noop,subjectId:''});
 const doc=options.document||globalThis.document,win=options.window||globalThis.window,mount=options.mount;
 if(!mount||typeof options.getContext!=='function'||typeof options.onIdentityDenied!=='function')throw TypeError('Change link host hooks required');
 const fetcher=options.fetch||globalThis.fetch,uuid=()=>options.randomUUID?options.randomUUID():globalThis.crypto.randomUUID();
 const t=(en,ru,tg)=>({en,ru,tg}[options.getLocale?.()]||en);
 const id=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
 const oid=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v);
 const integer=(v,max=4096)=>Number.isSafeInteger(v)&&v>=1&&v<=max;
 const object=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const text=(v,max)=>typeof v==='string'&&v.isWellFormed()&&Array.from(v).length<=max;
 const bytes=v=>new TextEncoder().encode(v).length;
 const date=v=>typeof v==='string'&&v.length<=64&&Number.isFinite(Date.parse(v));
 const ref=v=>typeof v==='string'&&/^refs\/heads\/[a-z0-9][a-z0-9._/-]{0,47}$/.test(v)&&!v.includes('..')&&!v.includes('//')&&!/[/.]$/.test(v)&&!v.split('/').some(p=>p.startsWith('.')||p.endsWith('.lock'));
 const issueKeys=['orgId','projectId','issueId','projectRevision','issueRevision'];
 const issueScope=v=>object(v,issueKeys)&&issueKeys.slice(0,3).every(k=>id(v[k]))&&integer(v.projectRevision)&&integer(v.issueRevision);
 const targetScope=v=>v?.kind==='commit'?object(v,['repositoryId','repositoryRevision','kind','oid'])&&id(v.repositoryId)&&integer(v.repositoryRevision,128)&&oid(v.oid):
  v?.kind==='pull'&&object(v,['repositoryId','repositoryRevision','kind','pullId'])&&id(v.repositoryId)&&integer(v.repositoryRevision,128)&&id(v.pullId);
 const pick=(value,keys)=>Object.fromEntries(keys.map(k=>[k,value[k]]));
 const same=(a,b)=>!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).every(k=>a[k]===b[k])&&Object.keys(a).length===Object.keys(b).length;
 const fail=(code,status=0)=>Object.assign(Error(code),{code,status});
 const pull=v=>object(v,['pullId','number','title','status','sourceRef','reviewEpoch','sourceOid','targetOid','mergedOid','stale'])&&
  id(v.pullId)&&integer(v.number,64)&&text(v.title,120)&&['open','approved','closed','merged'].includes(v.status)&&ref(v.sourceRef)&&integer(v.reviewEpoch,128)&&
  oid(v.sourceOid)&&oid(v.targetOid)&&(v.mergedOid===null||oid(v.mergedOid))&&typeof v.stale==='boolean';
 function link(v){
  if(!object(v,['linkId','revision','state','createdAt','removedAt','issue','target','canRemove'])||!id(v.linkId)||!date(v.createdAt)||typeof v.canRemove!=='boolean'||
   !(v.state==='active'&&v.revision===1&&v.removedAt===null||v.state==='removed'&&v.revision===2&&date(v.removedAt)))return false;
  const i=v.issue,r=v.target;
  if(!object(i,[...issueKeys,'projectName','number','title','status','projectArchived'])||!issueScope(pick(i,issueKeys))||
   !text(i.projectName,80)||!integer(i.number,128)||!text(i.title,160)||!['backlog','active','review','done'].includes(i.status)||typeof i.projectArchived!=='boolean')return false;
  if(!object(r,['repositoryId','repositoryRevision','repositoryName','repositoryArchived','kind','oid','pullId','number','title','status'])||
   !id(r.repositoryId)||!integer(r.repositoryRevision,128)||!text(r.repositoryName,60)||typeof r.repositoryArchived!=='boolean')return false;
  return r.kind==='commit'?oid(r.oid)&&r.pullId===null&&r.number===null&&r.title===null&&r.status===null:
   r.kind==='pull'&&r.oid===null&&id(r.pullId)&&integer(r.number,64)&&text(r.title,120)&&['open','approved','closed','merged'].includes(r.status);
 }
 const matchesIssue=(l,s)=>['orgId','projectId','issueId'].every(k=>l.issue[k]===s[k]);
 const matchesTarget=(l,s)=>l.target.repositoryId===s.repositoryId&&l.target.kind===s.kind&&(s.kind==='commit'?l.target.oid===s.oid:l.target.pullId===s.pullId);
 const receipt=v=>object(v,['operationId','action','linkId','revision','createdAt'])&&id(v.operationId)&&['attachCommit','attachPull','remove'].includes(v.action)&&id(v.linkId)&&v.revision===(v.action==='remove'?2:1)&&date(v.createdAt);
 function validate(input,v){
  if(!v||!id(v.subjectId))return false;
  const a=input.action;
  if(a==='capability')return object(v,['subjectId','enabled','limits'])&&v.enabled===true&&same(v.limits,{activePerIssue:16,lifetimePerIssue:32,lifetimePerRepository:256,lifetimeGlobal:1024,page:16,requestBytes:4096,responseBytes:65536});
  if(['attachCommit','attachPull','remove','outcome'].includes(a))return object(v,['subjectId','receipt','link'])&&
   (a==='outcome'&&v.receipt===null&&v.link===null||receipt(v.receipt)&&link(v.link)&&v.receipt.linkId===v.link.linkId&&v.link.revision>=v.receipt.revision);
  if(a==='resolve')return object(v,['subjectId','link','canOpenIssue','canOpenTarget','commit','pull'])&&link(v.link)&&v.link.linkId===input.linkId&&typeof v.canOpenIssue==='boolean'&&typeof v.canOpenTarget==='boolean'&&
   (v.link.state==='active'||!v.canOpenIssue&&!v.canOpenTarget)&&
   (v.commit===null||object(v.commit,['oid','ref','tipOid'])&&oid(v.commit.oid)&&ref(v.commit.ref)&&oid(v.commit.tipOid)&&v.link.target.kind==='commit'&&v.commit.oid===v.link.target.oid)&&
   (v.pull===null||pull(v.pull)&&v.link.target.kind==='pull'&&v.pull.pullId===v.link.target.pullId)&&
   (!v.canOpenTarget||(v.link.target.kind==='commit'?v.commit!==null:v.pull!==null));
  const issue=input.action!=='targetLinks',scope=issue?pick(input,issueKeys):pick(input,input.kind==='commit'?['repositoryId','repositoryRevision','kind','oid']:['repositoryId','repositoryRevision','kind','pullId']);
  if(!(issue?issueScope(v.scope):targetScope(v.scope))||!same(scope,v.scope))return false;
  if(a==='issueLinks'||a==='targetLinks')return object(v,['subjectId','scope',...(issue?['canAttach']:[]),'links','nextCursor'])&&
   (!issue||typeof v.canAttach==='boolean')&&Array.isArray(v.links)&&v.links.length<=16&&v.links.every(l=>link(l)&&l.state==='active'&&(issue?matchesIssue(l,scope):matchesTarget(l,scope)))&&
   new Set(v.links.map(l=>l.linkId)).size===v.links.length&&(v.nextCursor===null||id(v.nextCursor)&&v.links.at(-1)?.linkId===v.nextCursor);
  if(a==='repositories')return object(v,['subjectId','scope','canAttach','repositories','nextAfter'])&&typeof v.canAttach==='boolean'&&Array.isArray(v.repositories)&&v.repositories.length<=16&&
   v.repositories.every(r=>object(r,['repositoryId','name','archived','revision','refs'])&&id(r.repositoryId)&&text(r.name,60)&&typeof r.archived==='boolean'&&integer(r.revision,128)&&
    r.refs&&typeof r.refs==='object'&&!Array.isArray(r.refs)&&Object.keys(r.refs).length<=16&&oid(r.refs['refs/heads/main'])&&Object.entries(r.refs).every(([r,o])=>ref(r)&&oid(o)))&&
   new Set(v.repositories.map(r=>r.repositoryId)).size===v.repositories.length&&(v.nextAfter===null||id(v.nextAfter)&&v.repositories.at(-1)?.repositoryId===v.nextAfter);
  if(a==='candidates'&&input.kind==='commit')return object(v,['subjectId','scope','canAttach','repository','commits','nextOffset'])&&typeof v.canAttach==='boolean'&&
   same(v.repository,{repositoryId:input.repositoryId,revision:input.repositoryRevision,ref:input.ref,tipOid:input.tipOid})&&Array.isArray(v.commits)&&v.commits.length<=25&&
   v.commits.every(c=>object(c,['oid','subject'])&&oid(c.oid)&&text(c.subject,256)&&bytes(c.subject)<=256)&&new Set(v.commits.map(c=>c.oid)).size===v.commits.length&&
   (v.nextOffset===null||v.commits.length===25&&v.nextOffset===input.offset+25&&v.nextOffset<=2048);
  return a==='candidates'&&input.kind==='pull'&&object(v,['subjectId','scope','canAttach','repository','pulls'])&&typeof v.canAttach==='boolean'&&
   same(v.repository,{repositoryId:input.repositoryId,revision:input.repositoryRevision})&&Array.isArray(v.pulls)&&v.pulls.length<=64&&v.pulls.every(pull)&&new Set(v.pulls.map(p=>p.pullId)).size===v.pulls.length;
 }
 const el=(tag,label='',props={})=>Object.assign(doc.createElement(tag),{textContent:label,...props});
 let context=null,subject='',generation=0,disposed=false,visible=true,busy=false,runId=0,identityFlight=null,identityKey='',pending=null,focusMemory=null;
 let links=[],nextCursor=null,currentCursor=null,canAttach=false,repositories=[],nextAfter=null,repositoryId='',kind='commit',branch='',commits=[],nextOffset=null,offset=0,commitOid='',manualOid='',pulls=[],pullId='',message='',messageKey='';
 const requests=new Set();
 function rawContext(){return options.getContext()||null}
 function normalize(v){
  if(!v)return null;
  const scope=v.kind==='issue'?pick(v,issueKeys):pick(v,v.kind==='commit'?['repositoryId','repositoryRevision','kind','oid']:['repositoryId','repositoryRevision','kind','pullId']);
  if(!(v.kind==='issue'?issueScope(scope):targetScope(scope)))return null;
  return {...scope,kind:v.kind,subjectId:id(v.subjectId)?v.subjectId:'',generation:v.generation??0};
 }
 const contextKey=v=>v?JSON.stringify(v):'';
 const hostLive=()=>visible&&!disposed&&!options.signal?.aborted&&options.isCurrent?.()!==false;
 function hostKey(){const raw=rawContext();return JSON.stringify({subjectId:raw?.subjectId||'',generation:raw?.generation??0,scope:normalize(raw)})}
 function snapshot(){return {generation,context:contextKey(context),host:hostKey(),subject:rawContext()?.subjectId||subject}}
 function live(s){return hostLive()&&s.generation===generation&&s.context===contextKey(context)&&s.host===hostKey()}
 function cancel(){for(const c of requests)c.abort();requests.clear();identityFlight=null;identityKey=''}
 function resetData(){links=[];nextCursor=currentCursor=null;canAttach=false;repositories=[];nextAfter=null;repositoryId='';branch='';commits=[];nextOffset=null;offset=0;commitOid=manualOid='';pulls=[];pullId=''}
 function clear(){
  generation++;runId++;cancel();context=null;subject='';pending=null;focusMemory=null;busy=false;resetData();message='';messageKey='';mount.replaceChildren();mount.hidden=true;
 }
 function denied(){clear();options.onIdentityDenied();messageKey='ACCESS_DENIED';message=errorText('ACCESS_DENIED');paint()}
 function adopt(value,s){
  const expected=s.subject||subject;
  if(expected&&expected!==value.subjectId||subject&&subject!==value.subjectId||rawContext()?.subjectId&&rawContext().subjectId!==value.subjectId){denied();throw fail('ACCESS_DENIED',403)}
  subject=value.subjectId;
 }
 async function send(input,expectedSubject){
  const body=JSON.stringify(input);if(bytes(body)>4096)throw fail('INVALID_ARGUMENTS',400);
  const s=snapshot(),subjectPin=expectedSubject||s.subject||subject;
  if(input.action!=='capability'&&!id(subjectPin))throw fail('ACCESS_DENIED',403);
  const abort=new AbortController();requests.add(abort);let timer,reader;
  const stop=()=>abort.abort();options.signal?.addEventListener('abort',stop,{once:true});
  const work=async()=>{
   if(!live(s)||abort.signal.aborted)throw fail('STALE');
   const response=await fetcher('/api/change-links',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json',...(input.action==='capability'?{}:{'X-VEYROST-Subject':subjectPin})},body,signal:abort.signal});
   if(!live(s)||abort.signal.aborted)throw fail('STALE');
   if(!response.ok){
    const code={400:'INVALID_ARGUMENTS',401:'ACCESS_DENIED',403:'ACCESS_DENIED',409:'CONFLICT',413:'CAPACITY',429:'BUSY',503:'UNAVAILABLE'}[response.status]||'UNAVAILABLE';
    if(code==='ACCESS_DENIED')denied();
    throw fail(code,response.status);
   }
   if(!response.body||!response.headers.get('content-type')?.startsWith('application/json'))throw fail('UNAVAILABLE');
   reader=response.body.getReader();let total=0,count=0,responseText='';const decoder=new TextDecoder('utf-8',{fatal:true});
   for(;;){
    const item=await reader.read();if(!live(s)||abort.signal.aborted)throw fail('STALE');if(item.done)break;
    if(!(item.value instanceof Uint8Array)||(total+=item.value.byteLength)>65536||++count>4096)throw fail('UNAVAILABLE');
    responseText+=decoder.decode(item.value,{stream:true});
   }
   const value=JSON.parse(responseText+decoder.decode());if(!validate(input,value))throw fail('UNAVAILABLE');
   adopt(value,s);return value;
  };
  try{return await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>{abort.abort();reject(fail('UNAVAILABLE'))},60000)})])}
  finally{clearTimeout(timer);abort.abort();requests.delete(abort);options.signal?.removeEventListener('abort',stop);try{void reader?.cancel().catch(()=>{})}catch{}try{reader?.releaseLock()}catch{}}
 }
 async function identify(){
  if(!hostLive())throw fail('STALE');
  const key=JSON.stringify([generation,hostKey()]);
  if(!identityFlight||identityKey!==key){const flight=send({action:'capability'}).then(v=>v.subjectId).finally(()=>{if(identityFlight===flight){identityFlight=null;identityKey=''}});identityFlight=flight;identityKey=key}
  return identityFlight;
 }
 function errorText(code){
  return {
   ACCESS_DENIED:t('Access changed. Sign in again and reload the page.','Доступ изменился. Войдите снова и обновите страницу.','Дастрасӣ тағйир ёфт. Аз нав ворид шуда, саҳифаро нав кунед.'),
   CONFLICT:t('The saved context changed. Refresh and review the selection before attaching.','Сохранённые данные изменились. Обновите и проверьте выбор перед связыванием.','Маълумоти сабтшуда тағйир ёфт. Пеш аз пайвастан нав карда, интихобро санҷед.'),
   CAPACITY:t('The link capacity was reached. Existing links are retained.','Достигнут лимит связей. Существующие связи сохранены.','Ба ҳадди пайвандҳо расидед. Пайвандҳои мавҷуда нигоҳ дошта мешаванд.'),
   BUSY:t('The service is busy. Try this read again later.','Сервис занят. Повторите чтение позже.','Хизматрасонӣ банд аст. Хонданро баъдтар такрор кунед.'),
   INVALID_ARGUMENTS:t('Check the selected target and full commit ID.','Проверьте выбранный объект и полный ID коммита.','Ҳадафи интихобшуда ва ID-и пурраи commit-ро санҷед.'),
   UNAVAILABLE:t('The request could not be confirmed.','Не удалось подтвердить запрос.','Дархост тасдиқ нашуд.'),
   unavailable:t('This requested link is unavailable. No other target was opened.','Запрошенная связь недоступна. Другой объект не открыт.','Пайванди дархостшуда дастнорас аст. Ҳадафи дигар кушода нашуд.'),
   unknown:t('The original request is still unconfirmed. A missing receipt does not mean cancellation. Check its outcome or explicitly retry the identical request.','Исходный запрос ещё не подтверждён. Отсутствие квитанции не означает отмену. Проверьте результат или явно повторите тот же запрос.','Дархости аслӣ ҳанӯз тасдиқ нашудааст. Набудани расид маънои бекоршавиро надорад. Натиҷаро санҷед ё ҳамон дархостро ошкоро такрор кунед.')
  }[code]||t('The request could not be confirmed.','Не удалось подтвердить запрос.','Дархост тасдиқ нашуд.');
 }
 function note(code){messageKey=code;message=errorText(code)}
 async function run(fn){
  if(busy||!hostLive())return false;
  const ticket=++runId;busy=true;paint();
  try{await fn();return true}
  catch(e){if(ticket===runId&&e.code!=='STALE'&&hostLive()){if(e.code!=='ACCESS_DENIED')note(pending?'unknown':e.code||'UNAVAILABLE')}}
  finally{if(ticket===runId){busy=false;if(hostLive())paint()}}
  return false;
 }
 function bind(value=rawContext()){
  const next=normalize(value);
  if(next?.subjectId&&subject&&next.subjectId!==subject){denied();return false}
  if(contextKey(next)===contextKey(context))return true;
  if(pending){note('unknown');paint();return false}
  generation++;runId++;busy=false;cancel();context=next;resetData();message='';messageKey='';
  if(next?.subjectId)subject=next.subjectId;
  paint();return true;
 }
 const scope=()=>pick(context,context.kind==='issue'?issueKeys:context.kind==='commit'?['repositoryId','repositoryRevision','kind','oid']:['repositoryId','repositoryRevision','kind','pullId']);
 async function readLinks(cursor=null){
  if(!context)return;
  const value=await send({action:context.kind==='issue'?'issueLinks':'targetLinks',...scope(),cursor});
  links=value.links;nextCursor=value.nextCursor;currentCursor=cursor;
  if(context.kind==='issue')canAttach=value.canAttach;
 }
 async function readRepositories(after=null){
  const value=await send({action:'repositories',...scope(),after});canAttach=value.canAttach;
  const next=after?[...repositories,...value.repositories]:value.repositories;
  if(next.length>100||new Set(next.map(r=>r.repositoryId)).size!==next.length)throw fail('CONFLICT',409);
  repositories=next;nextAfter=value.nextAfter;
 }
 async function refresh(){
  return run(async()=>{
   if(!context)return;
   await identify();await readLinks();
   if(context.kind==='issue'&&!pending){await readRepositories();repositoryId='';branch='';commits=[];pulls=[];commitOid=manualOid=pullId='';nextOffset=null;offset=0}
   if(!pending){message='';messageKey=''}
  });
 }
 const selectedRepository=()=>repositories.find(r=>r.repositoryId===repositoryId);
 function resetCandidates(){commits=[];pulls=[];commitOid=manualOid=pullId='';nextOffset=null;offset=0}
 function selectChange(fn){if(pending||!hostLive())return;generation++;runId++;cancel();busy=false;fn();resetCandidates();void run(()=>readCandidates())}
 async function readCandidates(next=0){
  const r=selectedRepository();if(!r||r.archived||!context||context.kind!=='issue')return;
  const input={action:'candidates',...scope(),kind,repositoryId:r.repositoryId,repositoryRevision:r.revision};
  if(kind==='commit'){
   if(!ref(branch)||!oid(r.refs[branch]))throw fail('INVALID_ARGUMENTS',400);
   const value=await send({...input,ref:branch,tipOid:r.refs[branch],offset:next});
   canAttach=value.canAttach;commits=value.commits;nextOffset=value.nextOffset;offset=next;commitOid='';manualOid='';
  }else{const value=await send(input);canAttach=value.canAttach;pulls=value.pulls;pullId=''}
 }
 function committed(value){
  const original=pending?.input;if(!original||!value.receipt||value.receipt.operationId!==original.operationId||value.receipt.action!==original.action||
   value.receipt.linkId!==value.link.linkId||(original.action==='remove'?value.link.linkId!==original.linkId:
    !matchesIssue(value.link,original)||!matchesTarget(value.link,{...original,kind:original.action==='attachCommit'?'commit':'pull'})))throw fail('UNAVAILABLE');
  const current=value.link;pending=null;
  links=links.filter(l=>l.linkId!==current.linkId);
  if(current.state==='active'&&context&&(context.kind==='issue'?matchesIssue(current,context):matchesTarget(current,context))&&links.length<16)links.push(current);
  messageKey='';message=current.state==='removed'?
   t('The request is recorded. This link is now removed.','Запрос записан. Эта связь сейчас удалена.','Дархост сабт шуд. Ин пайванд ҳоло ҳазф шудааст.'):
   t('The request is recorded. The link is active.','Запрос записан. Связь активна.','Дархост сабт шуд. Пайванд фаъол аст.');
 }
 async function transmit(){
  const saved=pending;
  try{const value=await send(saved.input,saved.subjectId);if(pending===saved)committed(value)}
  catch(e){
   if(pending===saved){
    if(!saved.uncertain&&[400,409,413,429].includes(e.status)){pending=null;throw e}
    saved.uncertain=true;note('unknown');
   }
   throw e;
  }
 }
 async function mutate(input){
  if(pending||busy||!hostLive())return;
  const operationId=uuid();if(!id(operationId))throw fail('UNAVAILABLE');
  pending={input:Object.freeze({...input,operationId}),subjectId:subject,uncertain:false};
  return run(transmit);
 }
 async function attach(){
  if(pending||busy||!canAttach||context?.kind!=='issue')return;
  const r=selectedRepository();if(!r||r.archived)return;
  const input={...scope(),repositoryId:r.repositoryId,repositoryRevision:r.revision};
  if(kind==='commit'){
   const chosen=manualOid||commitOid;
   if(!oid(chosen)||!ref(branch)){note('INVALID_ARGUMENTS');paint();return}
   await mutate({action:'attachCommit',...input,ref:branch,oid:chosen});
  }else{
   const p=pulls.find(p=>p.pullId===pullId);if(!p)return;
   await mutate({action:'attachPull',...input,pullId:p.pullId,reviewEpoch:p.reviewEpoch,sourceOid:p.sourceOid,targetOid:p.targetOid});
  }
 }
 async function recover(){
  return run(async()=>{if(!pending)return;const value=await send({action:'outcome',operationId:pending.input.operationId},pending.subjectId);
   if(value.receipt)committed(value);else note('unknown');
  });
 }
 async function retry(){
  if(!pending||busy)return;
  if(!(options.confirm||win.confirm.bind(win))(t('Retry the identical original request? It may already have completed.','Повторить тот же исходный запрос? Он уже мог завершиться.','Ҳамон дархости аслӣ такрор шавад? Шояд он аллакай анҷом ёфта бошад.')))return;
  pending.uncertain=true;return run(transmit);
 }
 async function remove(l){
  if(!l.canRemove||pending||busy)return;
  if(!(options.confirm||win.confirm.bind(win))(t('Remove this link? The issue and Git history will stay available.','Удалить эту связь? Задача и история Git сохранятся.','Ин пайванд ҳазф шавад? Масъала ва таърихи Git нигоҳ дошта мешаванд.')))return;
  return mutate({action:'remove',linkId:l.linkId,revision:l.revision});
 }
 async function navigate(l,destination){
  if(pending||busy)return;
  return run(async()=>{
   const v=await send({action:'resolve',linkId:l.linkId});
   if(!(destination==='issue'?v.canOpenIssue:v.canOpenTarget)){note('unavailable');return}
   const target=destination==='issue'?'issue':v.link.target.kind,path={issue:'/projects',commit:'/git-workspace',pull:'/git-collaboration'}[target];
   const s=snapshot();
   if(await options.beforeNavigate?.({destination:target,linkId:l.linkId})===false||!live(s))return;
   const href=path+'#change-link='+l.linkId;(options.navigate||((value)=>win.location.assign(value)))(href);
  });
 }
 async function resolveFragment(hash=win.location.hash,destination=options.page){
  const fragment=String(hash);
  if(fragment===''||fragment==='#'||/^#[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(fragment))return false;
  if(pending){note('unknown');paint();return true}
  const matched=/^#change-link=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(fragment);
  if(!matched){note('unavailable');paint();return true}
  try{
   await identify();const value=await send({action:'resolve',linkId:matched[1]});
   if(value.link.linkId!==matched[1]||!(destination==='issue'?value.canOpenIssue:value.canOpenTarget&&value.link.target.kind===destination))throw fail('unavailable');
   const s=snapshot();if(await options.beforeNavigate?.({destination,linkId:matched[1],resolving:true})===false||!live(s))return true;
   await options.applyResolved(value);
  }catch(e){if(e.code!=='ACCESS_DENIED'&&e.code!=='STALE')note('unavailable')}
  if(hostLive())paint();return true;
 }
 function button(label,idValue,fn,disabled=false){
  return el('button',label,{id:idValue,type:'button',disabled,onclick:()=>{void fn()}});
 }
 function field(box,label,idValue,input){const wrap=el('label',label,{htmlFor:idValue});input.id=idValue;input.setAttribute('aria-label',label);box.append(wrap,input);return input}
 function status(s){return {open:t('Open','Открыт','Кушода'),approved:t('Approved','Одобрен','Тасдиқшуда'),closed:t('Closed','Закрыт','Баста'),merged:t('Merged','Объединён','Муттаҳидшуда')}[s]||s}
 function paint(){
  if(disposed||!visible)return;
  const focus=doc.activeElement,inside=mount.contains?.(focus);
  if(inside)focusMemory={id:focus.id,start:focus.selectionStart,end:focus.selectionEnd,direction:focus.selectionDirection};
  else if(focus&&focus!==doc.body)focusMemory=null;
  const saved=focusMemory;
  mount.replaceChildren();mount.hidden=!context&&!message&&!pending;if(mount.hidden)return;
  mount.setAttribute('aria-labelledby','cl-heading');
  mount.append(el('h2',context?.kind==='issue'?t('Linked changes','Связанные изменения','Тағйироти пайваст'):t('Linked issues','Связанные задачи','Масъалаҳои пайваст'),{id:'cl-heading'}));
  const notice=el('p',pending?errorText('unknown'):messageKey?errorText(messageKey):message,{id:'cl-status',role:'status',tabIndex:-1});
  notice.setAttribute('aria-live','polite');mount.append(notice);
  if(pending){
   mount.append(button(t('Check original outcome','Проверить исходный результат','Санҷиши натиҷаи аслӣ'),'cl-outcome',recover,busy),
    button(t('Retry original request','Повторить исходный запрос','Такрори дархости аслӣ'),'cl-retry',retry,busy));
  }
  if(!context)return;
  mount.append(button(t('Refresh links','Обновить связи','Нав кардани пайвандҳо'),'cl-refresh',refresh,busy||!!pending));
  const list=el('div','',{id:'cl-links'});mount.append(list);
  if(!links.length)list.append(el('p',t('No visible links.','Видимых связей нет.','Пайванди намоён нест.')));
  for(const l of links){
   const row=el('article');row.setAttribute('data-link-id',l.linkId);
   row.append(el('h3',context.kind==='issue'?l.target.repositoryName+' · '+(l.target.kind==='commit'?l.target.oid:'#'+l.target.number+' · '+l.target.title):
    l.issue.projectName+' · #'+l.issue.number+' · '+l.issue.title));
   if(l.target.kind==='pull')row.append(el('p',status(l.target.status)));
   const direction=context.kind==='issue'?'target':'issue';
   const open=button(direction==='issue'?t('Open issue','Открыть задачу','Кушодани масъала'):t('Open change','Открыть изменение','Кушодани тағйирот'),'cl-open-'+l.linkId,()=>navigate(l,direction),busy||!!pending);
   open.setAttribute('data-cl-action','open-'+direction);row.append(open);
   if(l.canRemove){const b=button(t('Remove link','Удалить связь','Ҳазфи пайванд'),'cl-remove-'+l.linkId,()=>remove(l),busy||!!pending);b.setAttribute('data-cl-action','remove');row.append(b)}
   list.append(row);
  }
  if(currentCursor)mount.append(button(t('First links','Первые связи','Пайвандҳои аввал'),'cl-first-links',()=>run(()=>readLinks()),busy||!!pending));
  if(nextCursor)mount.append(button(t('More links','Ещё связи','Пайвандҳои бештар'),'cl-more-links',()=>run(()=>readLinks(nextCursor)),busy||!!pending));
  if(context.kind==='issue'&&canAttach){
   const box=el('fieldset');box.disabled=busy||!!pending;box.append(el('legend',t('Attach an existing change','Связать существующее изменение','Пайвастани тағйироти мавҷуда')));mount.append(box);
   const select=field(box,t('Repository','Репозиторий','Репозиторий'),'cl-repository',el('select'));select.append(el('option',t('Choose a repository','Выберите репозиторий','Репозиторийро интихоб кунед'),{value:''}));
   for(const r of repositories)select.append(el('option',r.name+(r.archived?' · '+t('Archived','В архиве','Дар бойгонӣ'):''),{value:r.repositoryId,disabled:r.archived}));
   select.value=repositoryId;select.onchange=()=>selectChange(()=>{repositoryId=select.value;branch=selectedRepository()?.refs['refs/heads/main']?'refs/heads/main':''});
   if(nextAfter)box.append(button(t('More repositories','Ещё репозитории','Репозиторийҳои бештар'),'cl-more-repositories',()=>run(()=>readRepositories(nextAfter))));
   const type=field(box,t('Change type','Тип изменения','Навъи тағйирот'),'cl-kind',el('select'));
   type.append(el('option',t('Commit','Коммит','Commit'),{value:'commit'}),el('option',t('Pull request','Запрос на слияние','Дархости merge'),{value:'pull'}));type.value=kind;
   type.onchange=()=>selectChange(()=>{kind=type.value});
   const r=selectedRepository();
   if(r&&!r.archived&&kind==='commit'){
    const refs=field(box,t('Branch','Ветка','Шоха'),'cl-ref',el('select'));
    for(const name of Object.keys(r.refs))refs.append(el('option',name.slice(11),{value:name}));refs.value=branch;
    refs.onchange=()=>selectChange(()=>{branch=refs.value});
    const recent=field(box,t('Recent commit','Недавний коммит','Commit-и охирин'),'cl-commit',el('select'));
    recent.append(el('option',t('Choose a commit','Выберите коммит','Commit-ро интихоб кунед'),{value:''}));
    for(const c of commits)recent.append(el('option',c.oid.slice(0,12)+' · '+(c.subject||t('(no subject)','(без заголовка)','(бе сарлавҳа)')),{value:c.oid}));recent.value=commitOid;
    recent.onchange=()=>{if(busy||pending)return;commitOid=recent.value;manualOid='';paint()};
    if(offset>0)box.append(button(t('Previous commits','Предыдущие коммиты','Commit-ҳои пешина'),'cl-previous-commits',()=>run(()=>readCandidates(Math.max(0,offset-25)))));
    if(nextOffset!==null)box.append(button(t('More commits','Ещё коммиты','Commit-ҳои бештар'),'cl-more-commits',()=>run(()=>readCandidates(nextOffset))));
    const exact=field(box,t('Or full commit ID on this branch','Или полный ID коммита в этой ветке','Ё ID-и пурраи commit дар ин шоха'),'cl-exact-oid',el('input','',{type:'text',value:manualOid,maxLength:40,autocomplete:'off',spellcheck:false}));
    exact.pattern='[0-9a-f]{40}';exact.oninput=()=>{if(busy||pending)return;manualOid=exact.value;commitOid='';recent.value='';const b=doc.getElementById('cl-attach');if(b)b.disabled=!oid(manualOid)};
   }else if(r&&!r.archived){
    const pr=field(box,t('Pull request','Запрос на слияние','Дархости merge'),'cl-pull',el('select'));pr.append(el('option',t('Choose a pull request','Выберите запрос','Дархостро интихоб кунед'),{value:''}));
    for(const p of pulls)pr.append(el('option','#'+p.number+' · '+p.title+' · '+status(p.status),{value:p.pullId}));pr.value=pullId;pr.onchange=()=>{if(busy||pending)return;pullId=pr.value;paint()};
    box.append(el('p',t('A link records a reference, not a merge approval.','Связь сохраняет ссылку, а не разрешение на слияние.','Пайванд истинодро сабт мекунад, на иҷозати merge.')));
   }
   box.append(button(t('Attach change','Связать изменение','Пайвастани тағйирот'),'cl-attach',attach,!r||r.archived||(kind==='commit'?!oid(manualOid||commitOid):!pulls.some(p=>p.pullId===pullId))));
  }
  if(saved?.id&&!busy){const next=doc.getElementById(saved.id);let blocked=!next||!mount.contains?.(next);for(let p=next;p;p=p.parentElement)if(p.disabled||p.inert)blocked=true;
   if(!blocked){next.focus();if(Number.isInteger(saved.start)&&typeof next.setSelectionRange==='function')try{next.setSelectionRange(saved.start,saved.end,saved.direction)}catch{}}
   else notice.focus();focusMemory=null;
  }
 }
 function canLeave(){if(!pending)return true;note('unknown');paint();return false}
 function dispose(){clear();disposed=true;win?.removeEventListener?.('pagehide',hide);win?.removeEventListener?.('pageshow',show);win?.removeEventListener?.('beforeunload',unload)}
 function hide(){visible=false;clear()}
 function show(){visible=true}
 function unload(event){if(pending){event.preventDefault();event.returnValue=''}}
 win?.addEventListener?.('pagehide',hide);win?.addEventListener?.('pageshow',show);
 win?.addEventListener?.('beforeunload',unload);
 mount.hidden=true;
 return Object.freeze({bind,refresh,clear,dispose,resolveFragment,identify,hasPending:()=>!!pending,canLeave,relabel:paint,get subjectId(){return subject}});
}
export const changeLinksCss='\nheader{flex-wrap:wrap}header>*{min-width:0;max-width:100%}#change-links{min-width:0;max-width:100%;overflow-wrap:anywhere}#change-links[hidden]{display:none}#change-links fieldset,#change-links article{min-width:0;max-width:100%;box-sizing:border-box}#change-links label{display:block}#change-links input,#change-links select{display:block;width:100%;min-width:0;margin:.35rem 0;box-sizing:border-box}#change-links h3{font-size:1rem;overflow-wrap:anywhere}#change-links button{white-space:normal;overflow-wrap:anywhere;max-width:100%;box-sizing:border-box}#cl-status{min-height:1.5rem}#cl-status:focus-visible{outline:3px solid Highlight;outline-offset:3px}';
