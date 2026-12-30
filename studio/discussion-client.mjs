export function discussionClient(bindTeamLanguage){
 const $=id=>document.getElementById(id),locale=()=>$('language').value,t=(en,ru,tg)=>({en,ru,tg}[locale()]||en);
 bindTeamLanguage($('language'));
 const el=(tag,label,props={})=>Object.assign(document.createElement(tag),{textContent:label,...props});
 let epoch=0,serial=0,busy=false,visible=true,controller=new AbortController(),subject='',orgId=null,channelId=null,recovery=null;
 let organizations=[],organization=null,channels=[],messages=[],reports=[],blocks=[],audit=[],nextCursor=0,latestSeq=0,threadId=null,query='',replyId=null,pendingPost=null,postReceipt=null,reportCursor=0,reportMore=false;
 let pulseTimer=null,pulseRequest=null,pulseVersion=0,pulseWait=5000,following=true,dirtyMessageForm=false,catchingUp=false,historyFloor=0;
 function stopPulse(){
  pulseVersion++;clearTimeout(pulseTimer);pulseTimer=null;pulseRequest?.abort();pulseRequest=null;
 }
 function canPulse(){return following&&visible&&document.visibilityState==='visible'&&!busy&&!!subject&&!!orgId&&!!channelId&&!threadId&&!query}
 function schedulePulse(){
  if(pulseTimer!==null||pulseRequest||!canPulse())return;
  const version=pulseVersion;
  pulseTimer=setTimeout(()=>{pulseTimer=null;void pulse(version)},pulseWait);
 }
 function current(v,org,ch,actor,signal){
  return v===pulseVersion&&canPulse()&&!signal.aborted&&org===orgId&&ch===channelId&&actor===subject;
 }
 async function pulse(v){
  if(v!==pulseVersion||!canPulse()||pulseRequest)return;
  const org=orgId,ch=channelId,actor=subject,request=new AbortController();pulseRequest=request;
  const initialNext=nextCursor,initialLast=latestSeq;
  // One bounded read, covering the most recent displayed messages and any new ones.
  // Older history and all read receipts remain under the user's control.
  const floor=Math.max(0,initialNext-10);
  try{
   const response=await call({action:'messages',channelId:ch,cursor:floor,threadId:null},request.signal);
   if(!current(v,org,ch,actor,request.signal))return;
   if(response.channelId!==ch||response.latestSeq<initialLast||!Array.isArray(response.messages)||response.messages.length>20
     ||!Number.isSafeInteger(response.nextCursor)||!Number.isSafeInteger(response.latestSeq)
     ||response.nextCursor<floor||response.nextCursor>response.latestSeq||response.latestSeq>128)throw Error('INTEGRITY');
   // Preserve form state and keyboard focus rather than replacing a control in use.
   // The permission check above still runs while somebody edits a message.
   if(dirtyMessageForm||$('messages').contains(document.activeElement)){pulseWait=10000;return}
   // A reader browsing older pages should not be moved forward merely by leaving the tab open.
   const browsing=initialNext<initialLast&&!catchingUp;
   const cut=browsing?initialNext:response.nextCursor;
   let last=floor;for(const m of response.messages){
    if(!m||!Number.isSafeInteger(m.seq)||m.seq<=last||m.seq>response.nextCursor)throw Error('INTEGRITY');last=m.seq;
   }
   const fresh=response.messages.filter(m=>m.seq<=cut);
   const next=[...messages.filter(m=>m.seq<=floor),...fresh];
   catchingUp=!browsing&&cut<response.latestSeq;
   const changed=JSON.stringify(next)!==JSON.stringify(messages)||response.latestSeq!==latestSeq||cut!==nextCursor;
   if(changed){
    const received=next.filter(m=>m.seq>initialNext).length;
    messages=next;nextCursor=cut;latestSeq=response.latestSeq;
    renderMessages(chosen());if(received)$('live-status').textContent=t('New messages: ','Новых сообщений: ','Паёмҳои нав: ')+received;
   }
   pulseWait=changed?5000:Math.min(20000,pulseWait+5000);
  }catch(error){
   if(!current(v,org,ch,actor,request.signal))return;
   if(error.message==='ACCESS_DENIED'||error.message==='SIGN_IN_REQUIRED')loseAccess(error.message);
   else pulseWait=Math.min(60000,Math.max(10000,pulseWait*2));
  }finally{
   if(v===pulseVersion){pulseRequest=null;schedulePulse()}
  }
 }
 document.addEventListener('visibilitychange',()=>{stopPulse();pulseWait=5000;schedulePulse()});
 const areas=['organizations','channels','channel-create','channel-settings','search','messages','composer','reports','blocks','audit'];
 function clearPrivate(){
  stopPulse();catchingUp=false;historyFloor=0;dirtyMessageForm=false;$('live-status').textContent='';$('follow').hidden=true;
  announcePostReceipt('');
  subject='';orgId=channelId=null;organizations=[];organization=null;channels=messages=reports=blocks=audit=[];
  nextCursor=latestSeq=0;threadId=replyId=null;query='';pendingPost=postReceipt=null;reportCursor=0;reportMore=false;$('identity').textContent='';
  document.querySelectorAll('input,textarea').forEach(n=>n.value='');areas.forEach(id=>$(id).replaceChildren());
 }
 function loseAccess(reason,explicit=false){
  const focus=explicit||areas.some(id=>$(id).contains(document.activeElement));
  const wasOpen=!!channelId||recovery?.wasOpen===true;
  controller.abort();controller=new AbortController();clearPrivate();
  recovery={reason,wasOpen};
  renderRecovery(focus);
 }
 function renderRecovery(focus=false){
  const area=$('discussion-recovery');area.replaceChildren();area.hidden=!recovery;$('refresh').hidden=!!recovery;
  if(!recovery)return;
  const signIn=recovery.reason==='SIGN_IN_REQUIRED';
  $('status').textContent=signIn?t('Sign in again to open private discussions.','Войдите снова, чтобы открыть приватные обсуждения.','Барои кушодани муҳокимаҳои хусусӣ аз нав ворид шавед.'):
   t('Access changed. Reopen your available discussions.','Доступ изменился. Откройте доступные обсуждения снова.','Дастрасӣ тағйир ёфт. Муҳокимаҳои дастрасро аз нав кушоед.');
  const h=el('h2',signIn?t('Studio sign-in required','Требуется вход в Studio','Вуруд ба Studio лозим аст'):
   t('Discussion access changed','Изменился доступ к обсуждениям','Дастрасӣ ба муҳокимаҳо тағйир ёфт'),{id:'discussion-recovery-heading',tabIndex:-1});
  const link=el('a',t('Open Studio in a new tab','Открыть Studio в новой вкладке','Studio-ро дар ҷадвали нав кушоед'),{
   id:'discussion-sign-in',href:'/workspace-start#lang='+locale(),target:'_blank',rel:'noopener noreferrer'
  });
  const reopen=button(t('Reopen discussions','Открыть обсуждения снова','Муҳокимаҳоро аз нав кушодан'),load);
  area.append(h,el('p',t('If Studio asks, sign in and verify your second factor. Then return to this tab and choose Reopen discussions.',
   'Если Studio попросит, войдите и подтвердите второй фактор. Затем вернитесь в эту вкладку и откройте обсуждения снова.',
   'Агар Studio талаб кунад, ворид шавед ва қадами дуюми тасдиқро анҷом диҳед. Сипас ба ҳамин ҷадвал баргашта, муҳокимаҳоро аз нав кушоед.')),
   link,reopen);
  if(recovery.wasOpen)area.append(el('p',t('Unsent text is not kept. Nothing will be retried automatically. Check the conversation before sending again.',
   'Неотправленный текст не сохраняется. Автоматической повторной отправки не будет. Проверьте обсуждение перед отправкой.',
   'Матни фиристоданашуда нигоҳ дошта намешавад. Ҳеҷ паём худкор дубора фиристода намешавад. Пеш аз фиристодан муҳокимаро санҷед.')));
  if(focus)h.focus();
 }
 window.addEventListener('pagehide',()=>{epoch++;serial++;visible=false;busy=false;controller.abort();clearPrivate();recovery=null;renderRecovery()});
 window.addEventListener('pageshow',e=>{if(e.persisted){visible=true;controller=new AbortController();task(load)}});
 async function call(value,signal=controller.signal){
  const start=epoch,owner=subject,abort=new AbortController(),onAbort=()=>abort.abort();
  signal.addEventListener('abort',onAbort,{once:true});const timer=setTimeout(()=>abort.abort(),10000);
  let reader;
  try{
   const r=await fetch('/api/discussions',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal:abort.signal});
   if(!visible||epoch!==start||abort.signal.aborted)throw Error('STALE');
   if(r.status===401||r.status===403){
    if(r.body)void r.body.cancel().catch(()=>{});
    throw Error(r.status===401?'SIGN_IN_REQUIRED':'ACCESS_DENIED');
   }
   if(!r.body)throw Error('UNAVAILABLE');
   reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,count=0,text='';
   while(true){
    const part=await reader.read();if(!visible||epoch!==start)throw Error('STALE');
    if(part.done)break;size+=part.value.length;if(size>131072||++count>4096)throw Error('INTEGRITY');
    text+=decoder.decode(part.value,{stream:true});
   }
   const data=JSON.parse(text+decoder.decode());
   if(!r.ok)throw Error(data.error||'UNAVAILABLE');
   if(typeof data.subjectId!=='string'||owner&&data.subjectId!==owner)throw Error('ACCESS_DENIED');
   return data;
  }finally{
   clearTimeout(timer);signal.removeEventListener('abort',onAbort);
   try{void reader?.cancel().catch(()=>{})}catch{}try{reader?.releaseLock()}catch{}
  }
 }
 async function task(fn){
  if(busy||!visible)return;
  stopPulse();pulseWait=5000;busy=true;const start=epoch,token=++serial;
  $('status').textContent=t('Working…','Выполняется…','Иҷро мешавад…');
  document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=true);
  try{await fn();if(start===epoch&&token===serial&&visible){$('status').textContent=t('Up to date.','Обновлено.','Нав карда шуд.');return true}}
  catch(error){
   if(start!==epoch||token!==serial||!visible)return;
   if(error.message==='ACCESS_DENIED'||error.message==='SIGN_IN_REQUIRED'){loseAccess(error.message,true);return}
   $('status').textContent=({
    POST_HISTORY_PENDING:t('Message posted. Refresh the discussion to update its history.','Сообщение отправлено. Обновите обсуждение, чтобы увидеть актуальную историю.','Паём фиристода шуд. Барои нав кардани таърих муҳокимаро нав кунед.'),
    POST_UNCERTAIN:t('Posting was not confirmed. The original message is kept in this tab.','Отправка не подтверждена. Исходный текст остался в этой вкладке.','Фиристодани паём тасдиқ нашуд. Матни аслӣ дар ҳамин ҷадвал мемонад.'),
    CONFLICT:t('Another update won. Refresh before editing again.','Данные изменились. Обновите перед повторным изменением.','Маълумот тағйир ёфт. Пеш аз таҳрири такрорӣ нав кунед.'),
    CAPACITY:t('A request or storage limit was reached. Existing history is retained.','Достигнут лимит запросов или хранения. История сохранена.','Ҳадди дархост ё нигоҳдорӣ расид. Таърих нигоҳ дошта мешавад.'),
    INVALID_ARGUMENTS:t('Check the fields and message length.','Проверьте поля и длину сообщения.','Майдонҳо ва дарозии паёмро санҷед.')
   })[error.message]||t('The operation could not be confirmed. Refresh before retrying.','Не удалось подтвердить операцию. Обновите перед повтором.','Амал тасдиқ нашуд. Пеш аз такрор нав кунед.');
  }finally{
   if(start===epoch&&token===serial){busy=false;if(visible)document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=false);schedulePulse()}
  }
 }
 function button(label,action,after){
  const n=el('button',label,{type:'button'});n.onclick=async()=>{if(await task(action))after?.()};return n;
 }
 // Local composer transitions redraw a temporarily disabled field; focus it only after task cleanup.
 const focusComposer=()=>$('composer').querySelector('form textarea')?.focus();
 function form(title,fields,label,submit){
  const f=el('form',''),group=el('fieldset','');group.append(el('legend',title));
  for(const field of fields){
   const [key,title,type,initial,options]=field,l=el('label',title);let input;
   if(type==='select'){input=el('select','',{name:key});for(const item of options)input.append(el('option',item.label,{value:item.value}));input.value=initial??options[0]?.value}
   else if(type==='textarea')input=el('textarea','',{name:key,value:initial||'',required:true,maxLength:2048});
   else input=el('input','',{name:key,type:'text',value:initial||'',required:true,maxLength:key==='slug'?40:80,autocomplete:'off'});
   input.setAttribute('aria-label',title);l.append(input);group.append(l);
  }
  group.append(el('button',label,{type:'submit'}));f.append(group);
  f.onsubmit=e=>{e.preventDefault();const values=Object.fromEntries(new FormData(f));task(()=>submit(values))};return f;
 }
 const chosen=()=>channels.find(c=>c.id===channelId);
 async function load(){
  const start=epoch;
  const view=await call({action:'organizations'});
  if(start!==epoch||!visible)throw Error('STALE');
  const reopened=!!recovery;recovery=null;
  subject=view.subjectId;organizations=view.organizations;
  if(pendingPost&&!organizations.some(o=>o.id===pendingPost.orgId))pendingPost=null;
  if(orgId&&!organizations.some(o=>o.id===orgId)){orgId=channelId=null;organization=null}
  if(orgId)await loadOrg();else render();
  if(reopened)$('discussion-list-heading')?.focus();
 }
 async function loadOrg(){
  const start=epoch,id=orgId;
  const info=await call({action:'organization',orgId:id});
  const list=await call({action:'channels',orgId:id});
  const denied=await call({action:'blocks',orgId:id});
  if(start!==epoch||!visible||orgId!==id)throw Error('STALE');
  organization=info;channels=list.channels;blocks=denied.blocks;
  if(pendingPost?.orgId===id&&!channels.some(c=>c.id===pendingPost.channelId&&c.writable))pendingPost=null;
  if(channelId&&!channels.some(c=>c.id===channelId))channelId=null;
  if(channelId)await loadMessages(false);else{messages=reports=audit=[];render()}
 }
 async function loadMessages(more,view=null){
  catchingUp=false;
  const start=epoch,id=channelId;
  // Enter an active channel at its recent conversation; explicit earlier-history loads are separate.
  const nextQuery=view?view.query:query,nextThread=view?view.threadId:threadId;
  const floor=more?historyFloor:nextQuery||nextThread?0:Math.max(0,(chosen()?.latestSeq||0)-20);
  const cursor=more?nextCursor:floor;
  const value=await call(nextQuery?{action:'search',channelId:id,cursor,query:nextQuery}:
   {action:'messages',channelId:id,cursor,threadId:nextThread});
  const cases=await call({action:'reports',channelId:id,cursor:0});
  const history=chosen()?.manage?await call({action:'audit',channelId:id}):{audit:[]};
  if(start!==epoch||!visible||channelId!==id)throw Error('STALE');
  // Change the composer destination only when the corresponding history is ready.
  if(view){threadId=nextThread;query=nextQuery;replyId=null;}
  historyFloor=floor;messages=more?[...messages,...value.messages]:value.messages;
  nextCursor=value.nextCursor;latestSeq=value.latestSeq;reports=cases.reports;reportCursor=cases.nextCursor;reportMore=cases.more;audit=history.audit;
  if(samePostScope(postReceipt))postReceipt.historyPending=false;
  render();
 }
 async function loadEarlier(){
  const start=epoch,id=channelId,bound=historyFloor,from=Math.max(0,bound-20);
  if(!bound||threadId||query)return;
  const response=await call({action:'messages',channelId:id,cursor:from,threadId:null});
  if(start!==epoch||!visible||channelId!==id||historyFloor!==bound)throw Error('STALE');
  messages=[...response.messages.filter(m=>m.seq<=bound),...messages];historyFloor=from;
  renderMessages(chosen());
 }
 async function moreReports(){
  const start=epoch,id=channelId;
  const cases=await call({action:'reports',channelId:id,cursor:reportCursor});
  if(start!==epoch||!visible||channelId!==id)throw Error('STALE');
  reports=[...reports,...cases.reports];reportCursor=cases.nextCursor;reportMore=cases.more;render();
 }
 async function change(value){
  const start=epoch;const result=await call(value);
  if(start!==epoch||!visible)throw Error('STALE');
  await loadOrg();return result;
 }
 const samePostScope=post=>post?.subject===subject&&post.orgId===orgId&&post.channelId===channelId;
 function announcePostReceipt(text){
  // The live region is present before the post and survives composer/history redraws.
  const status=$('discussion-post-announcement');if(status.textContent!==text)status.textContent=text;
 }
 const receiptLabel=()=>postReceipt.removed?
  t('The earlier post was confirmed but has been removed.','Предыдущая отправка подтверждена, но сообщение удалено.','Паёми пешина тасдиқ шуд, аммо он ҳазф шудааст.'):
  postReceipt.historyPending?t('Posted to this discussion. Refresh history to see it.','Сообщение отправлено. Обновите историю, чтобы увидеть его.','Паём фиристода шуд. Барои дидан таърихро нав кунед.'):
  t('Posted to this discussion.','Сообщение отправлено в обсуждение.','Паём ба ин муҳокима фиристода шуд.');
 function focusPostReceipt(){
  // An async confirmation must not take focus back from another control.
  if(document.activeElement===document.body)$('discussion-post-status')?.focus();
 }
 async function sendDiscussionPost(post){
  if(post!==pendingPost||!samePostScope(post)||!chosen()?.writable)return;
  const retry=post.state==='uncertain';post.state='sending';renderComposer(chosen());
  let receipt;
  try{
   receipt=await call({action:'post',channelId:post.channelId,parentId:post.parentId,body:post.body,idempotencyKey:post.key});
   if(typeof receipt.messageId!=='string'||!receipt.messageId||!Number.isSafeInteger(receipt.seq)||receipt.seq<1)throw Error('UNAVAILABLE');
  }catch(error){
   if(['ACCESS_DENIED','SIGN_IN_REQUIRED','STALE'].includes(error.message))throw error;
   if(!visible||pendingPost!==post||!samePostScope(post))throw Error('STALE');
   if(!retry&&['INVALID_ARGUMENTS','CAPACITY','CONFLICT'].includes(error.message)){
    pendingPost=null;renderComposer(chosen(),post.body);throw error;
   }
   post.state='uncertain';renderComposer(chosen());$('discussion-post-status')?.focus();throw Error('POST_UNCERTAIN');
  }
  // Acknowledgment is independent of the following history read. Never leave
  // the acknowledged text in the editable composer, or a second click could
  // create a new post with a new key after a refresh error.
  pendingPost=null;
  postReceipt={subject:post.subject,orgId:post.orgId,channelId:post.channelId,removed:receipt.deleted===true,historyPending:false};
  replyId=null;query='';renderComposer(chosen());announcePostReceipt(receiptLabel());
  try{await loadOrg()}
  catch(error){
   if(['ACCESS_DENIED','SIGN_IN_REQUIRED','STALE'].includes(error.message))throw error;
   if(!visible||!samePostScope(postReceipt))throw Error('STALE');
   postReceipt.historyPending=true;renderComposer(chosen());announcePostReceipt(receiptLabel());focusPostReceipt();
   throw Error('POST_HISTORY_PENDING');
  }
  focusPostReceipt();
 }
 function renderComposer(ch,draft=''){
  const area=$('composer');area.replaceChildren();
  if(!ch?.writable){if(samePostScope(pendingPost))pendingPost=null;announcePostReceipt('');return}
  const hasPendingPost=pendingPost?.subject===subject;
  const receiptText=!hasPendingPost&&samePostScope(postReceipt)?receiptLabel():'';
  if($('discussion-post-announcement').textContent!==receiptText)announcePostReceipt('');
  const notice=(text,live=true)=>el('p',text,{id:'discussion-post-status',...(live?{role:'status'}:{}),tabIndex:-1,className:'post-status'});
  if(hasPendingPost){
   const post=pendingPost,here=samePostScope(post),sending=post.state==='sending';
   area.append(notice(here?(sending?t('Sending message…','Отправка сообщения…','Паём фиристода мешавад…'):
    t('Posting was not confirmed. Retry this exact message without creating a duplicate.','Отправка не подтверждена. Повторите отправку того же сообщения без дубликата.','Фиристодани паём тасдиқ нашуд. Ҳамин паёмро бе нусхаи такрорӣ аз нав фиристед.')):
    t('Another discussion has an unconfirmed message in this tab. Return there to retry it.','В другом обсуждении в этой вкладке есть неподтверждённое сообщение. Вернитесь туда для повторной отправки.','Дар муҳокимаи дигар дар ҳамин ҷадвал паёми тасдиқнашуда ҳаст. Барои такрор ба ҳамон ҷо баргардед.')));
   if(here){
    const text=el('textarea','',{value:post.body,readOnly:true});
    text.setAttribute('aria-label',t('Unconfirmed message text','Текст неподтверждённого сообщения','Матни паёми тасдиқнашуда'));area.append(text);
    if(!sending)area.append(button(t('Retry message','Повторить отправку','Паёмро аз нав фиристодан'),()=>sendDiscussionPost(post)));
   }
   if(!sending)area.append(button(t('Stop tracking message','Не отслеживать сообщение','Қатъи пайгирии паём'),()=>{
    if(pendingPost!==post||!confirm(t('The message may already be posted. This does not remove it. Check the discussion before sending it again. Stop tracking?',
     'Сообщение уже могло отправиться. Оно не будет удалено. Проверьте обсуждение перед повторной отправкой. Прекратить отслеживание?',
     'Паём шояд аллакай фиристода шудааст. Он ҳазф намешавад. Пеш аз такрор муҳокимаро санҷед. Пайгириро қатъ мекунед?')))return;
    pendingPost=null;renderComposer(ch);
   }));
  }else{
   if(receiptText)area.append(notice(receiptText,false));
   const parentId=threadId||replyId;
   if(threadId&&!messages.some(m=>m.id===threadId&&!m.deleted))return;
   area.append(form(parentId?t('Reply in thread','Ответ в ветке','Ҷавоб дар ришта'):t('New message','Новое сообщение','Паёми нав'),[
    ['body',t('Message text','Текст сообщения','Матни паём'),'textarea',draft]
   ],t('Send message','Отправить сообщение','Фиристодани паём'),v=>{
    if(pendingPost||!chosen()?.writable)return;
    postReceipt=null;pendingPost={subject,orgId,channelId,parentId,body:v.body,key:crypto.randomUUID(),state:'ready'};
    return sendDiscussionPost(pendingPost);
   }));
   if(replyId&&!threadId)area.append(button(t('Cancel reply','Отменить ответ','Бекор кардани ҷавоб'),()=>{replyId=null;render()},focusComposer));
  }
  if(busy)area.querySelectorAll('button,textarea').forEach(n=>n.disabled=true);
 }
 function renderMessages(ch){
  dirtyMessageForm=false;
  $('messages').replaceChildren();
  if(threadId)$('messages').append(el('h3',t('Thread','Ветка','Ришта'),{id:'discussion-thread-title',tabIndex:-1}));
  if(historyFloor>0&&!query&&!threadId)$('messages').append(button(t('Load earlier messages','Предыдущие сообщения','Паёмҳои пешинаро нишон деҳ'),loadEarlier));
  if(ch.archived)$('messages').append(el('p',t('This channel is archived.','Канал архивирован.','Канал бойгонӣ шудааст.')));
  if(!messages.length&&query)$('messages').append(el('p',t(
   'No messages match this search.','По этому запросу сообщений не найдено.','Ягон паём ба ин ҷустуҷӯ мувофиқ нест.'
  )));
  else if(!messages.length&&!threadId&&latestSeq===0)$('messages').append(el('p',ch.writable&&!ch.archived?t(
   'No messages yet. Send a message below to start the conversation.','Сообщений пока нет. Отправьте сообщение ниже, чтобы начать обсуждение.','Ҳанӯз паёме нест. Барои оғози суҳбат дар поён паём фиристед.'
  ):t('No messages yet.','Сообщений пока нет.','Ҳанӯз паёме нест.')));
  for(const msg of messages){
   const article=el('article','');article.dataset.messageId=msg.id;
   article.append(el('small',msg.author+' · '+new Date(msg.at).toLocaleString(locale())));
   if(msg.parentId)article.append(el('small',t('Reply to ','Ответ на ','Ҷавоб ба ')+msg.parentId));
   article.append(el('pre',msg.deleted?t('Message removed','Сообщение удалено','Паём ҳазф шуд'):msg.body));
   if(!threadId&&!msg.deleted&&!msg.parentId)article.append(button(t('View thread','Открыть ветку','Дидани ришта'),()=>loadMessages(false,{threadId:msg.id,query:''}),()=>$('discussion-thread-title')?.focus()));
   if(ch.writable&&!threadId&&!msg.deleted&&!msg.parentId)article.append(button(t('Reply','Ответить','Ҷавоб'),()=>{replyId=msg.id;render()},focusComposer));
   if(msg.editable)article.append(form(t('Edit message','Изменить сообщение','Таҳрири паём'),[
    ['body',t('Message text','Текст сообщения','Матни паём'),'textarea',msg.body]
   ],t('Save edit','Сохранить изменение','Сабти таҳрир'),v=>change({action:'edit',channelId,messageId:msg.id,revision:msg.revision,body:v.body})));
   if(msg.removable)article.append(button(t('Remove message','Удалить сообщение','Ҳазфи паём'),async()=>{
    if(!confirm(t('Hide this message? Retained evidence is not erased.','Скрыть сообщение? Сохранённые данные не стираются.','Паём пинҳон шавад? Далели нигоҳдошта пок намешавад.')))return;
    await change({action:'tombstone',channelId,messageId:msg.id,revision:msg.revision});
   }));
   if(msg.author!==subject&&!msg.deleted){
    article.append(button(t('Hide author','Скрыть автора','Пинҳон кардани муаллиф'),()=>change({action:'block',orgId,subjectId:msg.author})));
    article.append(form(t('Report message','Сообщить о нарушении','Шикоят аз паём'),[
     ['reason',t('Reason','Причина','Сабаб'),'select','spam',[
      {value:'spam',label:t('Spam','Спам','Спам')},{value:'harassment',label:t('Harassment','Преследование','Озор')},{value:'other',label:t('Other','Другое','Дигар')}]]
    ],t('Submit report','Отправить жалобу','Сабти шикоят'),v=>change({action:'report',channelId,messageId:msg.id,reason:v.reason})));
   }
   $('messages').append(article);
  }
  if(nextCursor<latestSeq)$('messages').append(button(t('Load more','Загрузить ещё','Бори бештар'),()=>loadMessages(true)));
  if(messages.length&&!query&&!threadId)$('messages').append(button(historyFloor>0?
   t('Mark this channel read through the latest displayed message','Отметить канал прочитанным до последнего показанного сообщения','Паёмҳои каналро то паёми охирини нишоншуда хондашуда кунед'):
   t('Mark displayed messages read','Прочитать показанные сообщения','Паёмҳои нишоншударо хондашуда кунед'),async()=>{
   await call({action:'mark_read',channelId,cursor:nextCursor});await loadOrg();
  }));
 }
 function render(){
  if(!visible)return;
  $('follow').hidden=!channelId||!!threadId||!!query;
  $('follow').setAttribute('aria-pressed',String(following));
  $('follow').textContent=t('Automatic chat updates','Автообновление чата','Навсозии худкори чат');
  $('live-status').textContent='';
  document.documentElement.lang=locale();
  $('heading').textContent=t('Private discussions','Приватные обсуждения','Муҳокимаҳои хусусӣ');
  $('messages').setAttribute('aria-label',t('Messages','Сообщения','Паёмҳо'));
  $('scope').textContent=t('Recent messages update while this chat is open. Older history and searches can be refreshed manually.','Новые сообщения появляются в открытом чате. Для истории и поиска используйте обновление.','Паёмҳои нав дар чати кушода намоён мешаванд. Таърих ва натиҷаҳои ҷустуҷӯро дастӣ нав кунед.');
  $('refresh').textContent=t('Refresh','Обновить','Нав кардан');
  $('identity').textContent=subject?t('Account identifier: ','Идентификатор Account: ','Шиносаи Account: ')+subject:'';
  areas.forEach(id=>$(id).replaceChildren());renderRecovery();
  if(!chosen()?.writable)announcePostReceipt('');
  if(recovery)return;
  $('organizations').append(el('h2',t('Organizations','Организации','Ташкилотҳо'),{id:'discussion-list-heading',tabIndex:-1}));
  if(!organizations.length&&subject)$('organizations').append(el('p',t(
   'Create or join a team from your Studio workspace to see its discussions here.',
   'Создайте команду или вступите в неё в рабочем пространстве Studio, чтобы увидеть здесь её обсуждения.',
   'Дар фазои кории Studio даста созед ё ба даста ҳамроҳ шавед, то муҳокимаҳои онро дар ин ҷо бинед.'
  )),el('a',t('Open Studio workspace','Открыть рабочее пространство Studio','Кушодани фазои кории Studio'),{href:'/workspace-start#lang='+locale()}));
  for(const org of organizations)$('organizations').append(button(org.name,async()=>{
   orgId=org.id;channelId=null;threadId=replyId=null;query='';await loadOrg();$('discussion-channels-title')?.focus();
  }));
  if(!orgId||!organization)return;
  $('channels').append(el('h2',t('Channels','Каналы','Каналҳо'),{id:'discussion-channels-title',tabIndex:-1}));
  if(!channels.length)$('channels').append(el('p',t(
   'No channels are available to you in this company or team yet.',
   'В этой компании или команде пока нет доступных вам каналов.',
   'Дар ин ширкат ё даста ҳанӯз канали дастраси шумо нест.'
  )));
  for(const ch of channels)$('channels').append(button(ch.name+' · '+ch.unread+' '+t('unread','непрочитано','нохонда'),async()=>{
   channelId=ch.id;threadId=replyId=null;query='';await loadMessages(false);$('discussion-channel-title')?.focus();
  }));
  const orgManage=['owner','administrator'].includes(organization.organization.role);
  const teams=organization.teams.filter(team=>orgManage||organization.organization.role!=='readonly'&&team.manage);
  if(orgManage||teams.length){
   $('channel-create').append(el('p',t('Owners and administrators may moderate all channels, including team channels.','Владельцы и администраторы могут модерировать все каналы, включая командные.','Соҳибон ва мудирон метавонанд ҳамаи каналҳо, аз ҷумла каналҳои гурӯҳиро назорат кунанд.')));
   const choices=[...(orgManage?[{value:'',label:t('Organization members','Участники организации','Аъзои ташкилот')}]:[]),
    ...teams.map(team=>({value:team.id,label:team.name}))];
   $('channel-create').append(form(t('Create channel','Создать канал','Сохтани канал'),[
    ['scope',t('Audience','Участники','Иштирокчиён'),'select',choices[0]?.value,choices],
    ['slug',t('Unique namespace','Уникальное имя','Номи ягона'),'text',''],
    ['name',t('Channel name','Название канала','Номи канал'),'text','']
   ],t('Create','Создать','Сохтан'),async v=>{
    const result=await call({action:'create_channel',orgId,teamId:v.scope||null,slug:v.slug,name:v.name});
    channelId=result.channelId;threadId=replyId=null;query='';await loadOrg();
   }));
  }
  $('blocks').append(el('h2',t('Hidden authors','Скрытые авторы','Муаллифони пинҳон')));
  for(const id of blocks)$('blocks').append(button(t('Show author ','Показать автора ','Нишон додани муаллиф ')+id,()=>change({action:'unblock',orgId,subjectId:id})));
  const ch=chosen();if(!ch)return;
  // Focus stays outside the auto-updating message region.
  $('channel-settings').append(el('h2',ch.name,{id:'discussion-channel-title',tabIndex:-1}));
  if(ch.manage)$('channel-settings').append(form(t('Channel settings','Настройки канала','Танзимоти канал'),[
   ['name',t('Channel name','Название канала','Номи канал'),'text',ch.name],
   ['archived',t('Availability','Доступность','Дастрасӣ'),'select',String(ch.archived),[
    {value:'false',label:t('Open','Открыт','Кушода')},{value:'true',label:t('Archived','Архивирован','Бойгонӣ')}]]
  ],t('Save settings','Сохранить настройки','Сабти танзимот'),v=>change({action:'channel_settings',channelId,revision:ch.revision,name:v.name,archived:v.archived==='true'})));
  $('search').append(form(t('Search messages','Поиск сообщений','Ҷустуҷӯи паёмҳо'),[
   ['query',t('Search text','Текст поиска','Матни ҷустуҷӯ'),'text',query]
  ],t('Search','Найти','Ҷустуҷӯ'),v=>loadMessages(false,{query:v.query,threadId:null})));
  if(query||threadId)$('search').append(button(t('Show all messages','Все сообщения','Ҳамаи паёмҳо'),()=>loadMessages(false,{query:'',threadId:null})));
  renderMessages(ch);
  renderComposer(ch);
  $('reports').append(el('h2',t('Reports','Жалобы','Шикоятҳо')));
  for(const report of reports){
   const article=el('article','');article.append(el('p',({spam:t('Spam','Спам','Спам'),harassment:t('Harassment','Преследование','Озор'),other:t('Other','Другое','Дигар')})[report.reason]+' · '+({
    pending:t('Pending review','На рассмотрении','Дар баррасӣ'),resolved:t('Resolved','Рассмотрена','Баррасӣ шуд'),dismissed:t('Dismissed','Отклонена','Рад шуд')
   })[report.state]),el('pre',report.body||t('Content hidden','Содержимое скрыто','Мазмун пинҳон')));
   if(ch.manage&&report.state==='pending')for(const state of ['resolved','dismissed'])article.append(button(state==='resolved'?t('Resolve','Рассмотреть','Ҳал кардан'):t('Dismiss','Отклонить','Рад кардан'),
    ()=>change({action:'resolve_report',channelId,reportId:report.id,state})));
   $('reports').append(article);
  }
  if(reportMore)$('reports').append(button(t('Load more reports','Загрузить ещё жалобы','Бор кардани шикоятҳои бештар'),moreReports));
  if(ch.manage){
   $('audit').append(el('h2',t('Recent audit','Последние события','Рӯйдодҳои охир')));
   for(const entry of audit)$('audit').append(el('p',({
    create_channel:t('Channel created','Канал создан','Канал сохта шуд'),channel_settings:t('Channel changed','Канал изменён','Канал тағйир ёфт'),
    post:t('Message posted','Сообщение отправлено','Паём фиристода шуд'),edit:t('Message edited','Сообщение изменено','Паём таҳрир шуд'),
    tombstone:t('Message hidden','Сообщение скрыто','Паём пинҳон шуд'),block:t('Author hidden','Автор скрыт','Муаллиф пинҳон шуд'),
    unblock:t('Author shown','Автор показан','Муаллиф нишон дода шуд'),report:t('Report submitted','Жалоба подана','Шикоят сабт шуд'),
    resolve_report:t('Report reviewed','Жалоба рассмотрена','Шикоят баррасӣ шуд')
   })[entry.action]+' · '+entry.actor+' · '+new Date(entry.at).toLocaleString(locale())));
  }
 }
 $('messages').addEventListener('input',()=>{dirtyMessageForm=true});
 $('follow').onclick=()=>{
  stopPulse();following=!following;pulseWait=5000;
  $('follow').setAttribute('aria-pressed',String(following));$('live-status').textContent='';
  schedulePulse();
 };
 // A refresh revalidates the caller and destination and redraws the composer. Keep the
 // next, unsubmitted message only for that same writable conversation, never across navigation.
 $('refresh').onclick=()=>task(async()=>{
  const field=$('composer').querySelector('form textarea[name="body"]'),start=epoch;
  const scope={subject,orgId,channelId},thread=threadId,reply=replyId;
  await load();
  if(!field?.value||start!==epoch||!visible||!samePostScope(scope)||!chosen()?.writable||
    thread!==threadId||reply!==replyId||pendingPost)return;
  const next=$('composer').querySelector('form textarea[name="body"]');
  if(!next||next.value)return;
  next.value=field.value;next.setSelectionRange(field.selectionStart,field.selectionEnd,field.selectionDirection);
 });
 $('language').onchange=()=>{if(visible)render()};
 render();task(load);
}
