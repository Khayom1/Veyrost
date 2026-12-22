// No browser storage, HTML injection, URLs or external delivery for invitation secrets.
export function collaborationClient(bindTeamLanguage){
 'use strict';
 const $=id=>document.getElementById(id), language=$('language');
 language.value=['tg','ru'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 bindTeamLanguage(language);
 const t=(en,ru,tg)=>({en,ru,tg}[language.value]||en);
 const roles=['owner','administrator','maintainer','developer','reviewer','readonly'];
 const tokenFormat=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/;
 const teamLink=(label,path)=>el('a',label,{href:path+'#lang='+language.value});
 const roleLabel=r=>({
  owner:t('Owner','Владелец','Соҳиб'),administrator:t('Administrator','Администратор','Мудир'),
  maintainer:t('Maintainer','Сопровождающий','Нигоҳдоранда'),developer:t('Developer','Разработчик','Таҳиягар'),
  reviewer:t('Reviewer','Рецензент','Барраскунанда'),readonly:t('Read-only member','Читатель','Узви хонанда')
 }[r]||r);
 const roleGuide=r=>({
  owner:t('Manage the organization and appoint other Owners.','Управлять организацией и назначать других владельцев.','Ташкилотро идора мекунад ва метавонад соҳибони дигарро таъйин кунад.'),
  administrator:t('Manage teams, invitations and ordinary members, but not Owners or other Administrators.','Управлять командами, приглашениями и обычными участниками, но не владельцами и администраторами.','Гурӯҳҳо, даъватҳо ва аъзои одиро идора мекунад, аммо на соҳибону мудирони дигарро.'),
  maintainer:t('Manage shared projects without changing organization membership.','Управлять общими проектами, но не членством в организации.','Лоиҳаҳои муштаракро идора мекунад, аммо аъзогии ташкилотро иваз карда наметавонад.'),
  developer:t('Create and update issues and add comments in shared projects.','Создавать и изменять задачи и добавлять комментарии в общих проектах.','Дар лоиҳаҳои муштарак масъала месозад, нав мекунад ва шарҳ менависад.'),
  reviewer:t('Read project issues and add comments, without changing the issues.','Читать задачи и добавлять комментарии, не изменяя сами задачи.','Масъалаҳои лоиҳаро мехонад ва шарҳ менависад, аммо онҳоро иваз намекунад.'),
  readonly:t('Read permitted project records without changing them or commenting.','Читать доступные записи проекта без редактирования и комментариев.','Сабтҳои дастраси лоиҳаро мехонад, аммо иваз намекунад ва шарҳ намедиҳад.')
 }[r]||'');
 const actionLabel=a=>({
  create:t('Organization created','Организация создана','Ташкилот сохта шуд'),
  settings:t('Settings updated','Настройки обновлены','Танзимот нав шуд'),
  invite:t('Invitation created','Приглашение создано','Даъват сохта шуд'),
  accept:t('Invitation accepted','Приглашение принято','Даъват қабул шуд'),
  decline:t('Invitation declined','Приглашение отклонено','Даъват рад шуд'),
  revoke_invitation:t('Invitation revoked','Приглашение отозвано','Даъват бекор шуд'),
  member_role:t('Member role changed','Роль участника изменена','Нақши узв иваз шуд'),
  remove_member:t('Member removed','Участник удалён','Узв хориҷ шуд'),
  leave:t('Member left','Участник вышел','Узв баромад'),
  create_team:t('Team created','Команда создана','Гурӯҳ сохта шуд'),
  team_settings:t('Team renamed','Команда переименована','Гурӯҳ номгузорӣ шуд'),
  team_member:t('Team membership changed','Состав команды изменён','Аъзогии гурӯҳ иваз шуд'),
  remove_team_member:t('Team member removed','Участник команды удалён','Узви гурӯҳ хориҷ шуд'),
  delete_team:t('Team removed','Команда удалена','Гурӯҳ ҳазф шуд')
 }[a]||a);
 const el=(tag,label,props={})=>Object.assign(document.createElement(tag),{textContent:label,...props});
 let epoch=0,taskSerial=0,visible=true,busy=false,controller=new AbortController(),selected=null,overview=null,detail=null,inbox=[],chosenInvite=null,joined=null,left=false;
 let issuedInvite=null;
 // Retain only its scope in state. The one-time code lives in its readonly field.
 function issuedScopeMatches(scope){
  return scope&&overview?.subjectId===scope.issuer&&selected===scope.orgId&&detail?.subjectId===scope.issuer
   &&detail.organization.id===scope.orgId&&detail.permissions.manage&&detail.invitations.some(invite=>
    invite.id===scope.id&&invite.state==='pending'&&invite.recipient===scope.recipient&&invite.role===scope.role
    &&Date.parse(invite.expiresAt)>Date.now());
 }
 function hideInviteCode(){
  issuedInvite=null;
  const area=$('invitation-code'),input=area.querySelector('input');
  if(input)input.value='';
  area.replaceChildren();
 }
 function clearPrivate(){
  for(const input of document.querySelectorAll('input,textarea'))input.value='';
  $('identity').textContent='';$('organizations').replaceChildren();$('inbox').replaceChildren();
  $('organization').replaceChildren();hideInviteCode();$('accept-area').replaceChildren();
  overview=detail=selected=chosenInvite=joined=null;inbox=[];left=false;
 }
 window.addEventListener('pagehide',()=>{epoch++;taskSerial++;visible=false;busy=false;controller.abort();clearPrivate()});
 window.addEventListener('pageshow',event=>{if(event.persisted){visible=true;controller=new AbortController();task(load)}});
 async function call(value){
  const start=epoch,abort=new AbortController(),onAbort=()=>abort.abort(),timer=setTimeout(()=>abort.abort(),10000);
  const parentSignal=controller.signal;parentSignal.addEventListener('abort',onAbort,{once:true});
  let reader;
  try{
   const r=await fetch('/api/collaboration',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal:abort.signal});
   if(!visible||start!==epoch)throw Error('STALE');
   if(!r.ok)throw Error(r.status===401||r.status===403?'ACCESS_DENIED':r.status===409?'CONFLICT':r.status===429?'CAPACITY':r.status===400?'INVALID_ARGUMENTS':'UNAVAILABLE');
   if(!r.headers.get('content-type')?.startsWith('application/json')||!r.body)throw Error('UNAVAILABLE');
   reader=r.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,chunks=0,body='';
   for(;;){
    const {done,value:chunk}=await reader.read();
    if(!visible||start!==epoch||abort.signal.aborted)throw Error('STALE');
    if(done)break;
    bytes+=chunk.byteLength;if(bytes>262144||++chunks>4096)throw Error('UNAVAILABLE');
    body+=decoder.decode(chunk,{stream:true});
   }
   return JSON.parse(body+decoder.decode());
  }finally{
   clearTimeout(timer);parentSignal.removeEventListener('abort',onAbort);
   try{void reader?.cancel().catch(()=>{})}catch{}try{reader?.releaseLock()}catch{}
  }
 }
 async function task(fn){
  if(busy||!visible)return;
  const taskEpoch=epoch,serial=++taskSerial;
  busy=true;$('status').textContent=t('Working…','Выполняется…','Иҷро мешавад…');
  document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=true);
  try{
   await fn();if(visible&&taskEpoch===epoch&&serial===taskSerial)$('status').textContent=t('Up to date.','Обновлено.','Нав карда шуд.');
  }catch(error){
   if(!visible||taskEpoch!==epoch||serial!==taskSerial)return;
   if(error.message==='ACCESS_DENIED'){
    controller.abort();controller=new AbortController();clearPrivate();
    $('accept-area').append(teamLink(t('Open Studio sign-in','Открыть вход в Studio','Кушодани вуруд ба Studio'),'/workspace-start'));
   }
   const message={
    ACCESS_DENIED:t('Access denied. Sign in with a current Account session and recent MFA, then refresh.','Доступ запрещён. Войдите через Account с недавней MFA и обновите страницу.','Дастрасӣ рад шуд. Бо сессияи ҷорӣ ва MFA-и нави Account ворид шуда, нав кунед.'),
    CONFLICT:t('The organization changed. Refresh and review before trying again.','Организация изменилась. Обновите и проверьте данные перед повтором.','Ташкилот тағйир ёфт. Нав карда, пеш аз такрор маълумотро санҷед.'),
    CAPACITY:t('Request or storage limit reached. Try later or contact the organization owner.','Достигнут лимит запросов или хранения. Повторите позже или обратитесь к владельцу.','Маҳдудияти дархост ё нигоҳдорӣ расид. Баъдтар кӯшиш кунед ё ба соҳиб муроҷиат кунед.'),
    INVALID_ARGUMENTS:t('Check the fields. The last owner must remain in the organization.','Проверьте поля. Последний владелец должен остаться в организации.','Майдонҳоро санҷед. Соҳиби охирин бояд дар ташкилот монад.'),
    INVITE_CODE_SHAPE:t('Paste the complete invitation code, not a link.','Вставьте полный код приглашения, а не ссылку.','Рамзи даъватро пурра гузоред, на пайвандро.'),
    INVITE_CODE_MISMATCH:t('That code is for a different invitation. Choose its invitation or use the general code form.','Этот код относится к другому приглашению. Выберите нужное приглашение или введите код без выбора.','Ин рамз барои даъвати дигар аст. Ҳамон даъватро интихоб кунед ё рамзро бе интихоб ворид кунед.'),
    INVITE_UNAVAILABLE:t('This code could not be accepted. Check that the invitation is current, unused, and sent to this Account.','Код не принят. Проверьте, что приглашение действует, ещё не использовано и отправлено этому аккаунту.','Рамз қабул нашуд. Санҷед, ки даъват ҳанӯз эътибор дорад, истифода нашудааст ва барои ҳамин Account фиристода шудааст.'),
    INVITE_CREATED_NO_CODE:t('Invitation created, but its code could not be shown safely. Use Refresh, revoke the pending invitation in Invitation history, then create a new one.',
     'Приглашение создано, но код не удалось безопасно показать. Обновите страницу, отмените ожидающее приглашение в истории и создайте новое.',
     'Даъват сохта шуд, аммо рамзро бехатар нишон дода натавонистем. «Нав кардан»-ро пахш кунед, даъвати интизорро дар таърих бекор кунед ва даъвати нав созед.'),
    INVITE_OUTCOME_UNKNOWN:t('Studio could not confirm whether the invitation was created. Use Refresh and check Invitation history before trying again. If a pending invitation has no code, revoke it before creating a new one.',
     'Не удалось подтвердить создание приглашения. Обновите страницу и проверьте историю, прежде чем повторить. Если у ожидающего приглашения нет кода, отмените его и создайте новое.',
     'Сохтани даъват тасдиқ нашуд. Пеш аз такрор саҳифаро нав кунед ва таърихи даъватҳоро санҷед. Агар даъвати интизор рамз надошта бошад, онро бекор карда, нав созед.'),
    JOIN_SAVED:t('Invitation accepted. Use Refresh to open your organization.','Приглашение принято. Нажмите «Обновить», чтобы открыть организацию.','Даъват қабул шуд. Барои кушодани ташкилот «Нав кардан»-ро пахш кунед.'),
    ROLE_UNCHANGED:t('This is already the member’s role. Choose a different role if you want to make a change.','У участника уже эта роль. Чтобы изменить её, выберите другую.','Узв аллакай ҳамин нақшро дорад. Барои иваз кардан нақши дигарро интихоб кунед.'),
    LEAVE_SAVED:t('You left the organization. Use Refresh to update your workspaces.','Вы покинули организацию. Нажмите «Обновить», чтобы обновить список.','Шумо аз ташкилот баромадед. Барои нав кардани рӯйхат «Нав кардан»-ро пахш кунед.')
   }[error.message]||t('The operation could not be confirmed. Refresh before retrying.','Не удалось подтвердить операцию. Обновите данные перед повтором.','Амал тасдиқ нашуд. Пеш аз такрор маълумотро нав кунед.');
   $('status').textContent=message;
   if(error.message?.startsWith('INVITE_')||error.message==='JOIN_SAVED')$('status').focus();
  }finally{
   if(taskEpoch!==epoch||serial!==taskSerial)return;
   busy=false;
   if(visible)document.querySelectorAll('button,input,select,textarea').forEach(n=>n.disabled=false);
  }
 }
 const button=(label,fn)=>{const b=el('button',label,{type:'button'});b.addEventListener('click',()=>task(fn));return b};
 function form(label,fields,submit,submitLabel){
  const f=el('form',''),legend=el('legend',label),box=el('fieldset','');box.append(legend);
  for(const spec of fields){
   const [key,title,kind,initial,options]=spec,wrap=el('label',title+' ');
   let input;
   if(kind==='select'){
    input=el('select','',{name:key,required:true});
    for(const option of options)input.append(el('option',option.label,{value:option.value}));
    if(initial!==undefined)input.value=initial;
   }else input=el('input','',{name:key,type:kind||'text',value:initial??'',required:!['description'].includes(key),autocomplete:'off',spellcheck:false});
   input.setAttribute('aria-label',title);
   if(kind!=='select'){
    input.maxLength=key==='token'?96:key==='description'?500:key==='name'?80:40;
    if(key==='slug'||key==='confirmation')input.pattern='[a-z][a-z0-9-]{2,38}[a-z0-9]';
    if(key==='recipient')input.pattern='[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}';
    if(kind==='number'){input.min='1';input.max='168';input.step='1'}
   }
   wrap.append(input);box.append(wrap);
  }
  box.append(el('button',submitLabel||t('Save','Сохранить','Захира кардан'),{type:'submit'}));f.append(box);
  f.addEventListener('submit',event=>{event.preventDefault();const data=Object.fromEntries(new FormData(f));void task(()=>submit(data,f))});
  return f;
 }
 const roleOptions=values=>values.map(value=>({value,label:roleLabel(value)}));
 async function load(){
  const start=epoch,wanted=selected;
  const [a,b]=await Promise.all([call({action:'list'}),call({action:'inbox'})]);
  if(!a.subjectId||a.subjectId!==b.subjectId)throw Error('ACCESS_DENIED');
  const actorChanged=Boolean(overview&&overview.subjectId!==a.subjectId);
  const id=!actorChanged&&wanted&&a.organizations.some(o=>o.id===wanted)?wanted:null;
  const view=id?await call({action:'get',orgId:id}):null;
  if(!visible||start!==epoch)throw Error('STALE');
  if(view&&view.subjectId!==a.subjectId)throw Error('ACCESS_DENIED');
  if(actorChanged)clearPrivate();
  overview=a;inbox=b.invitations;selected=id;detail=view;
  if(!inbox.some(invite=>invite.id===chosenInvite))chosenInvite=null;
  if(!overview.organizations.some(org=>org.id===joined))joined=null;
  render();
 }
 async function mutate(action,values={}){
  const start=epoch;
  const result=await call({action,...(detail?{orgId:detail.organization.id,revision:detail.organization.revision}:{}),...values});
  if(!visible||start!==epoch)throw Error('STALE');
  await load();return result;
 }
 async function createInvitation(values,o,issuer){
  hideInviteCode();
  let result;
  try{result=await call({action:'invite',orgId:o.id,revision:o.revision,...values,expectedSubject:issuer})}
  catch(error){
   if(['ACCESS_DENIED','INVALID_ARGUMENTS','CONFLICT','CAPACITY','STALE'].includes(error.message))throw error;
   clearPrivate();throw Error('INVITE_OUTCOME_UNKNOWN');
  }
  try{await load()}catch(error){
   if(error.message==='ACCESS_DENIED'||error.message==='STALE')throw error;
   controller.abort();controller=new AbortController();clearPrivate();throw Error('INVITE_CREATED_NO_CODE');
  }
  if(overview?.subjectId!==issuer||detail?.organization.id!==o.id||!detail.permissions.manage)throw Error('ACCESS_DENIED');
  const pending=detail.invitations.find(invite=>invite.id===result?.inviteId&&invite.state==='pending'
   &&invite.role===values.role&&invite.recipient===values.recipient);
  if(!pending||result.orgId!==o.id||typeof result.token!=='string'||!tokenFormat.test(result.token)
   ||result.token.slice(0,36)!==pending.id)throw Error('INVITE_CREATED_NO_CODE');
  const area=$('invitation-code'),code=el('input','',{value:result.token,readOnly:true,autocomplete:'off',spellcheck:false});
  code.setAttribute('aria-label',t('One-time invitation code','Одноразовый код приглашения','Рамзи яккаратаи даъват'));
  // Use the re-read organization and pending invitation, not submitted labels.
  const scope=detail.organization.name+' ('+detail.organization.slug+')',role=roleLabel(pending.role);
  const receipt=el('p',t('Organization: '+scope+' · Invited Account: '+pending.recipient+' · Role: '+role,
   'Организация: '+scope+' · Приглашённый аккаунт: '+pending.recipient+' · Роль: '+role,
   'Ташкилот: '+scope+' · Ҳисоби даъватшуда: '+pending.recipient+' · Нақш: '+role),{id:'issued-invite-scope'});
  code.setAttribute('aria-describedby','issued-invite-scope issued-invite-help');
  const bound={issuer,orgId:o.id,id:pending.id,recipient:pending.recipient,role:pending.role};
  issuedInvite=bound;
  const copy=el('button',t('Copy code','Скопировать код','Нусха гирифтани рамз'),{type:'button'});
  const feedback=el('p','');feedback.setAttribute('role','status');feedback.setAttribute('aria-atomic','true');
  let copying=false;
  const current=()=>!busy&&visible&&!document.hidden&&issuedInvite===bound&&code.isConnected&&area.contains(code)
   &&area.contains(copy)&&copy.getClientRects().length>0&&issuedScopeMatches(bound);
  copy.addEventListener('click',async event=>{
   if(!event.isTrusted||copying||!current())return;
   copying=true;feedback.textContent='';
   try{
    await navigator.clipboard.writeText(code.value);
    if(current())feedback.textContent=t('Code copied.','Код скопирован.','Рамз нусхабардорӣ шуд.');
   }catch{
    if(current()){
     code.focus();code.select();
     feedback.textContent=t('Code selected. Use your device’s Copy command.','Код выделен. Нажмите «Копировать» на устройстве.','Рамз интихоб шуд. Дар дастгоҳ «Нусха гирифтан»-ро пахш кунед.');
    }
   }finally{copying=false}
  });
  area.replaceChildren(el('h2',actionLabel('invite')),receipt,el('p',t('Send this one-time code only to the invited person. Ask them to sign in with their invited Account and open Studio → Organizations → Accept invitation.',
   'Передайте одноразовый код только приглашённому. Попросите войти в приглашённый аккаунт и открыть Studio → Организации → Принять приглашение.',
   'Рамзи яккаратаро танҳо ба шахси даъватшуда расонед. Аз ӯ хоҳиш кунед бо Account-и даъватшуда ворид шавад ва Studio → Ташкилотҳо → Қабули даъватро кушояд.'),{id:'issued-invite-help'}),code,copy,feedback,
   button(t('Clear code','Скрыть код','Пок кардани рамз'),hideInviteCode));
  code.focus();
 }
 const inviteDate=value=>new Intl.DateTimeFormat(language.value,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
 function renderAcceptance(){
  const area=$('accept-area');area.replaceChildren();if(!overview)return;
  const invite=inbox.find(item=>item.id===chosenInvite);
  const prompt=el('p',invite?t('Join '+invite.name+' as '+roleLabel(invite.role)+'. Paste the code sent to this Account.',
   'Вступите в «'+invite.name+'» с ролью «'+roleLabel(invite.role)+'». Вставьте код, отправленный этому аккаунту.',
   'Ба «'+invite.name+'» бо нақши «'+roleLabel(invite.role)+'» ҳамроҳ шавед. Рамзи барои ҳамин Account фиристодашударо гузоред.'):
   t('Paste the one-time code shared with you privately. Only the invited Account can use it.',
   'Вставьте одноразовый код, переданный вам лично. Его может использовать только приглашённый аккаунт.',
   'Рамзи яккаратаи ба шумо хусусӣ фиристодашударо гузоред. Онро танҳо Account-и даъватшуда истифода бурда метавонад.'),{id:'invite-code-instructions'});
  const f=form(t('Accept invitation','Принять приглашение','Қабули даъват'),[
   ['token',t('One-time invitation code','Одноразовый код приглашения','Рамзи яккаратаи даъват'),'password','']
  ],async(d,e)=>{
   const token=d.token.trim();e.elements.token.value='';
   if(!tokenFormat.test(token))throw Error('INVITE_CODE_SHAPE');
   if(invite&&token.slice(0,36)!==invite.id)throw Error('INVITE_CODE_MISMATCH');
   let result;
   try{result=await call({action:'accept',token})}
   catch(error){
    if(error.message!=='ACCESS_DENIED')throw error;
    // A live session can receive the same denial for an invalid, used,
    // expired or wrong-recipient code. Reverify before keeping its UI.
    await load();throw Error('INVITE_UNAVAILABLE');
   }
   selected=joined=result.orgId;chosenInvite=null;
   try{await load()}catch(error){
    if(error.message==='ACCESS_DENIED'||error.message==='STALE')throw error;
    throw Error('JOIN_SAVED');
   }
   document.getElementById('join-confirmation')?.focus();
  },t('Accept','Принять','Қабул кардан'));
  f.elements.token.setAttribute('aria-describedby',prompt.id);f.elements.token.setAttribute('autocapitalize','none');
  f.firstElementChild.firstElementChild.after(prompt);
  if(invite){
   const different=el('button',t('Use a different code','Ввести другой код','Рамзи дигар гузоштан'),{type:'button'});
   different.addEventListener('click',()=>{
    if(busy||!visible)return;
    chosenInvite=null;renderAcceptance();$('accept-area').querySelector('input')?.focus();
   });
   f.firstElementChild.append(different);
  }
  area.append(f);
 }
 function render(){
  if(!visible)return;
  if(issuedInvite&&!issuedScopeMatches(issuedInvite))hideInviteCode();
  $('identity').textContent=t('Your Account identifier: ','Ваш идентификатор Account: ','Шиносаи Account-и шумо: ')+(overview?.subjectId||'');
  const list=$('organizations');list.replaceChildren();
  for(const o of overview?.organizations||[]){
   const row=el('article','');row.append(button(o.name+' · '+o.slug+' · '+roleLabel(o.role),async()=>{hideInviteCode();const view=await call({action:'get',orgId:o.id});
    if(view.subjectId!==overview?.subjectId)throw Error('ACCESS_DENIED');
    selected=o.id;detail=view;left=false;render();
    const heading=$('organization-heading');heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',behavior:'instant'});
   }));list.append(row);
  }
  if(!overview?.organizations?.length)list.append(el('p',t('No organizations yet.','Организаций пока нет.','Ҳоло ташкилот нест.')));
  if(left)list.append(el('p',t('You left the organization. You’ll need a new invitation to return.',
   'Вы покинули организацию. Для возвращения понадобится новое приглашение.',
   'Шумо аз ташкилот баромадед. Барои бозгашт даъвати нав лозим аст.'),{id:'left-organization',tabIndex:-1}));
  const invitations=$('inbox');invitations.replaceChildren();
  if(overview){
   invitations.append(el('h2',t('Your invitations','Ваши приглашения','Даъватҳои шумо')));
   for(const [index,invite] of inbox.entries()){
    const row=el('article',''),choose=el('button',t('Enter invitation code','Ввести код приглашения','Рамзи даъватро гузоштан'),{type:'button'});
    const name=el('h3',invite.name,{id:'invite-name-'+index}),terms=el('p',roleLabel(invite.role)+' · '+
     t('Expires: ','Действует до: ','Муҳлат: ')+inviteDate(invite.expiresAt),{id:'invite-terms-'+index});
    const decline=button(t('Decline','Отклонить','Рад кардан'),async()=>{
      if(window.confirm(t('Decline the invitation from '+invite.name+'?','Отклонить приглашение от «'+invite.name+'»?','Даъвати «'+invite.name+'»-ро рад мекунед?'))){
       await call({action:'decline',inviteId:invite.id});await load();
      }
     });
    // Repeated controls keep their visible names; keyboard and assistive technology receive the specific invitation context.
    for(const control of [choose,decline])control.setAttribute('aria-describedby',name.id+' '+terms.id);
    row.append(name,terms,choose,decline);
    choose.addEventListener('click',()=>{
     if(busy||!visible)return;
     chosenInvite=invite.id;renderAcceptance();$('accept-area').querySelector('input')?.focus();
    });
    invitations.append(row);
   }
   if(!inbox.length)invitations.append(el('p',t('No pending invitations. If you expected one, check the invited Account and use Refresh.','Нет активных приглашений. Проверьте аккаунт и нажмите «Обновить».','Даъвати интизорӣ нест. Агар даъватро интизоред, Account-ро санҷед ва «Нав кардан»-ро пахш кунед.')));
  }
  renderAcceptance();
  const panel=$('organization');panel.replaceChildren();if(!detail)return;
  const o=detail.organization;
  panel.append(el('h2',o.name,{id:'organization-heading',tabIndex:-1}),el('p',o.slug+' · '+roleLabel(o.role)),el('p',o.description),
   el('p',t('Your organization role: ','Ваша роль в организации: ','Нақши шумо дар ташкилот: ')+roleLabel(o.role)+'. '+roleGuide(o.role),{id:'my-organization-role'}));
  if(o.id===joined){
   const next=el('div','',{className:'join-next'});
   next.append(el('h3',t('Invitation accepted','Приглашение принято','Даъват қабул шуд'),{id:'join-confirmation',tabIndex:-1}),
    el('p',t('You joined '+o.name+' as '+roleLabel(o.role)+'. Select this organization when opening shared projects or discussions.',
     'Вы вступили в «'+o.name+'» с ролью «'+roleLabel(o.role)+'». Выберите эту организацию в проектах или обсуждениях.',
     'Шумо ба «'+o.name+'» бо нақши «'+roleLabel(o.role)+'» ҳамроҳ шудед. Дар лоиҳаҳо ё муҳокимаҳо ҳамин ташкилотро интихоб кунед.')),
    teamLink(t('Open shared projects','Открыть проекты','Кушодани лоиҳаҳо'),'/projects'),
    teamLink(t('Open discussions','Открыть обсуждения','Кушодани муҳокимаҳо'),'/discussions'));
   panel.append(next);
  }
  if(detail.permissions.manage){
   panel.append(form(t('Organization settings','Настройки организации','Танзимоти ташкилот'),[
    ['name',t('Name','Название','Ном'),'text',o.name],['description',t('Description','Описание','Тавсиф'),'text',o.description]
   ],d=>mutate('settings',d)));
   panel.append(el('p',t('Ask the person to sign in to Studio first and share their own Account identifier from Organizations privately. An invitation does not grant access to Studio sign-in.',
    'Пусть человек сначала войдёт в Studio и лично передаст свой идентификатор Account со страницы «Организации». Приглашение не даёт права входа в Studio.',
    'Аз шахс хоҳиш кунед аввал ба Studio ворид шавад ва шиносаи Account-и худро аз саҳифаи «Ташкилотҳо» хусусӣ фиристад. Даъват ҳуқуқи вуруд ба Studio намедиҳад.'),{id:'invite-account-hint'}));
   panel.append(form(t('Invite an existing Account identity','Пригласить пользователя Account','Даъват кардани корбари Account'),[
    ['recipient',t('Account identifier','Идентификатор Account','Шиносаи Account'),'text',''],
    ['role',t('Role','Роль','Нақш'),'select','developer',roleOptions(roles.slice(detail.permissions.owners?1:2))],
    ['hours',t('Valid for hours','Срок в часах','Муҳлат бо соат'),'number','24']
   ],d=>createInvitation({...d,hours:Number(d.hours)},o,overview.subjectId),t('Create invitation','Создать приглашение','Сохтани даъват')));
  }
  panel.append(el('h3',t('Members','Участники','Аъзоён')));
  const mySubject=overview.subjectId,owners=detail.members.filter(member=>member.role==='owner');
  const lastOwner=member=>member.role==='owner'&&owners.length===1;
  const canManage=member=>detail.permissions.manage&&!lastOwner(member)
   &&(detail.permissions.owners||!['owner','administrator'].includes(member.role));
  const members=el('ul','');
  for(const member of detail.members){
   const isMe=member.subjectId===mySubject;
   const li=el('li',(isMe?t('You · ','Вы · ','Шумо · '):'')+member.subjectId+' · '+roleLabel(member.role));
   if(canManage(member)&&!isMe){
    li.append(button(t('Remove member','Удалить участника','Хориҷ кардани узв'),async()=>{
     if(window.confirm(t('Remove this membership and its team access?','Удалить членство и доступ к командам?','Аъзогӣ ва дастрасии гурӯҳиро бекор мекунед?')))await mutate('remove_member',{subjectId:member.subjectId,expectedSubject:mySubject});
    }));
   }
   members.append(li);
  }
  panel.append(members);
  const manageable=detail.members.filter(canManage);
  if(manageable.length){
   const f=form(t('Change member role','Изменить роль участника','Иваз кардани нақши узв'),[
    ['subjectId',t('Member','Участник','Узв'),'select',undefined,manageable.map(m=>({value:m.subjectId,label:m.subjectId+' · '+roleLabel(m.role)}))],
    ['role',t('Role','Роль','Нақш'),'select',manageable[0].role,roleOptions(roles.slice(detail.permissions.owners?0:2))],
    ['confirmation',t('Type the organization namespace to confirm: ','Введите пространство имён организации: ','Барои тасдиқ номи фазои ташкилотро нависед: ')+o.slug,'text','']
   ],d=>{
    const target=manageable.find(m=>m.subjectId===d.subjectId);
    if(target?.role===d.role)throw Error('ROLE_UNCHANGED');
    return mutate('member_role',{...d,expectedSubject:mySubject});
   });
   const hint=el('p','',{id:'member-role-hint'});
   f.elements.role.setAttribute('aria-describedby',hint.id);
   f.firstElementChild.insertBefore(hint,f.elements.confirmation.parentElement);
   hint.after(el('p',t('Changing this role revokes pending invitations this member sent or received.',
    'Изменение роли отзывает отложенные приглашения, отправленные или полученные этим участником.',
    'Иваз кардани нақш даъватҳои интизории фиристода ё гирифтаи ин узвро бекор мекунад.')));
   const showRole=()=>{hint.textContent=roleGuide(f.elements.role.value)};
   f.elements.subjectId.addEventListener('change',()=>{
    const target=manageable.find(m=>m.subjectId===f.elements.subjectId.value);
    f.elements.role.value=target?.role||'developer';f.elements.confirmation.value='';showRole();
   });
   f.elements.role.addEventListener('change',()=>{f.elements.confirmation.value='';showRole()});showRole();
   panel.append(f);
  }
  if(lastOwner({role:o.role})){
   const note=el('div','',{id:'ownership-recovery'});
   note.append(el('p',t('You are the only Owner. The organization must keep at least one Owner.',
    'Вы единственный владелец. У организации должен оставаться хотя бы один владелец.',
    'Шумо ягона соҳиб ҳастед. Ташкилот бояд ҳадди ақал як соҳиб дошта бошад.')),
    el('p',detail.members.length>1
     ?t('Before leaving, use Change member role to make another active member an Owner. Verify their Owner role before you leave.',
       'Прежде чем уйти, назначьте другого активного участника владельцем через «Изменить роль участника». Убедитесь, что его роль изменилась.',
       'Пеш аз баромадан бо «Иваз кардани нақши узв» узви дигари фаъолро соҳиб таъйин кунед. Сипас нақши ӯро санҷед.')
     :t('Invite another person and wait until they join. Then change their role to Owner and verify it before leaving.',
       'Пригласите другого человека и дождитесь принятия приглашения. Назначьте его владельцем и проверьте роль перед выходом.',
       'Шахси дигарро даъват кунед ва то ҳамроҳ шуданаш интизор шавед. Сипас ӯро соҳиб таъйин карда, нақшашро пеш аз баромадан санҷед.')));
   panel.append(note);
  }else panel.append(button(t('Leave organization','Покинуть организацию','Баромадан аз ташкилот'),async()=>{
   if(!window.confirm(t('Leaving ends your organization and team access. To return, you’ll need a new invitation. Leave now?',
    'Вы потеряете доступ к организации и командам. Для возвращения понадобится новое приглашение. Выйти?',
    'Бо баромадан дастрасӣ ба ташкилот ва гурӯҳҳо қатъ мешавад. Барои бозгашт даъвати нав лозим аст. Мебароед?')))return;
   await call({action:'leave',orgId:o.id,revision:o.revision,expectedSubject:mySubject});
   selected=chosenInvite=joined=detail=null;left=true;
   overview={...overview,organizations:overview.organizations.filter(org=>org.id!==o.id)};
   inbox=inbox.filter(invite=>invite.orgId!==o.id);
   hideInviteCode();
   render();
   try{await load()}catch(error){
    if(error.message==='ACCESS_DENIED'||error.message==='STALE')throw error;
    throw Error('LEAVE_SAVED');
   }
   $('left-organization')?.focus();
  }));
  panel.append(el('h3',t('Teams','Команды','Гурӯҳҳо')));
  if(detail.permissions.manage)panel.append(form(t('Create team','Создать команду','Сохтани гурӯҳ'),[
   ['slug',t('Namespace','Пространство имён','Номи фазо'),'text',''],
   ['name',t('Team name','Название команды','Номи гурӯҳ'),'text','']
  ],d=>mutate('create_team',d),t('Create team','Создать команду','Сохтани гурӯҳ')));
  for(const team of detail.teams){
   const box=el('article','');box.dataset.teamId=team.id;box.append(el('h4',team.name+' · '+team.slug));
   for(const m of team.members){
    const row=el('p',m.subjectId+' · '+roleLabel(m.role));
    if(team.manage&&(detail.permissions.manage||m.role!=='maintainer'))row.append(button(t('Remove from team','Удалить из команды','Аз гурӯҳ хориҷ кардан'),()=>mutate('remove_team_member',{teamId:team.id,subjectId:m.subjectId})));
    box.append(row);
   }
   if(team.manage){
    box.append(form(t('Team settings','Настройки команды','Танзимоти гурӯҳ'),[
     ['name',t('Team name','Название команды','Номи гурӯҳ'),'text',team.name]
    ],d=>mutate('team_settings',{teamId:team.id,...d})));
    const assignable=roles.slice(detail.permissions.manage?2:3);
    const currentRole=id=>team.members.find(m=>m.subjectId===id)?.role;
    const editMember=form(t('Add or change team member','Добавить или изменить участника команды','Илова ё иваз кардани узви гурӯҳ'),[
     ['subjectId',t('Member','Участник','Узв'),'select',undefined,detail.members.map(m=>({value:m.subjectId,label:m.subjectId}))],
     ['role',t('Team role','Роль в команде','Нақш дар гурӯҳ'),'select','developer',roleOptions(assignable)]
    ],d=>{
     if(currentRole(d.subjectId)===d.role)throw Error('ROLE_UNCHANGED');
     return mutate('team_member',{teamId:team.id,...d});
    });
    const membersField=editMember.elements.subjectId,roleField=editMember.elements.role;
    const showSelectedRole=()=>{
     const current=currentRole(membersField.value);
     roleField.querySelector('option[disabled]')?.remove();
     if(current&&!assignable.includes(current)){
      // Show a nonassignable existing role without making it a possible grant or submission.
      roleField.prepend(el('option',roleLabel(current),{value:'',disabled:true}));
      roleField.value='';
     }else roleField.value=current||'developer';
    };
    membersField.addEventListener('change',showSelectedRole);showSelectedRole();box.append(editMember);
   }
   if(detail.permissions.manage)box.append(button(t('Delete team','Удалить команду','Ҳазфи гурӯҳ'),async()=>{
    if(window.confirm(t('Delete the team and its memberships?','Удалить команду и её состав?','Гурӯҳ ва аъзогии онро ҳазф мекунед?')))await mutate('delete_team',{teamId:team.id});
   }));
   panel.append(box);
  }
  if(detail.permissions.manage){
   panel.append(el('h3',t('Invitation history','История приглашений','Таърихи даъватҳо')),
    el('p',t('Invitation codes are shown only when created. If a pending code was lost, revoke that invitation before creating a replacement.',
     'Код показывается только при создании. Если код потерян, отмените ожидающее приглашение и создайте новое.',
     'Рамз танҳо ҳангоми сохтан нишон дода мешавад. Агар рамзи даъвати интизор гум шуд, даъватро бекор карда, навашро созед.')));
   for(const invite of detail.invitations){
    const status={pending:t('Pending','Ожидает','Интизор'),accepted:t('Accepted','Принято','Қабулшуда'),declined:t('Declined','Отклонено','Радшуда'),revoked:t('Revoked','Отозвано','Бекоршуда'),expired:t('Expired','Истекло','Муҳлатгузашта')}[invite.state]||'';
    const row=el('p',invite.recipient+' · '+roleLabel(invite.role)+' · '+status);
    if(invite.state==='pending'&&(invite.role!=='administrator'||detail.permissions.owners))row.append(button(
     t('Revoke invitation','Отозвать приглашение','Бекор кардани даъват'),()=>{
      hideInviteCode();return mutate('revoke_invitation',{inviteId:invite.id,expectedSubject:mySubject});
     }));
    panel.append(row);
   }
   panel.append(el('h3',t('Recent audit history','Последние события аудита','Таърихи охирини аудит')));
   const audit=el('ol','');
   for(const event of detail.audit)audit.append(el('li',new Date(event.at).toLocaleString()+' · '+actionLabel(event.action)+' · '+event.actor+' · '+event.revision));
   panel.append(audit);
  }
 }
 function translate(){
  document.documentElement.lang=language.value;
  $('heading').textContent=t('Organizations and teams','Организации и команды','Ташкилотҳо ва гурӯҳҳо');
  $('description').textContent=t('Manage private organizations and teams with your verified Account identity.','Управляйте приватными организациями и командами через подтверждённую личность Account.','Ташкилотҳо ва гурӯҳҳои хусусиро бо шахсияти тасдиқшудаи Account идора кунед.');
  $('refresh').textContent=t('Refresh','Обновить','Нав кардан');
  $('create-area').replaceChildren(form(t('Create organization','Создать организацию','Сохтани ташкилот'),[
   ['slug',t('Unique namespace, 4–40 lowercase letters, digits or hyphens','Уникальное имя, 4–40 строчных букв, цифр или дефисов','Номи ягона, 4–40 ҳарфи хурди лотинӣ, рақам ё дефис'),'text',''],
   ['name',t('Organization name','Название организации','Номи ташкилот'),'text',''],
   ['description',t('Description','Описание','Тавсиф'),'text','']
  ],async d=>{const r=await call({action:'create',...d});hideInviteCode();selected=r.orgId;await load()},t('Create','Создать','Сохтан')));
  render();
 }
 language.addEventListener('change',()=>{epoch++;hideInviteCode();translate()});
 $('refresh').addEventListener('click',()=>{hideInviteCode();void task(load)});
 translate();void task(load);
}
