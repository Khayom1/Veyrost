// No browser storage, HTML injection, URLs or external delivery for invitation secrets.
export function collaborationClient(bindTeamLanguage){
 'use strict';
 const $=id=>document.getElementById(id), language=$('language');
 language.value=['tg','ru'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';
 bindTeamLanguage(language);
 const t=(en,ru,tg)=>({en,ru,tg}[language.value]||en);
 const roles=['owner','administrator','maintainer','developer','reviewer','readonly'];
 const roleLabel=r=>({
  owner:t('Owner','Владелец','Соҳиб'),administrator:t('Administrator','Администратор','Мудир'),
  maintainer:t('Maintainer','Сопровождающий','Нигоҳдоранда'),developer:t('Developer','Разработчик','Таҳиягар'),
  reviewer:t('Reviewer','Рецензент','Барраскунанда'),readonly:t('Read-only member','Читатель','Узви хонанда')
 }[r]||r);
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
 let epoch=0,taskSerial=0,visible=true,busy=false,controller=new AbortController(),selected=null,overview=null,detail=null,inbox=[];
 function clearPrivate(){
  for(const input of document.querySelectorAll('input,textarea'))input.value='';
  $('identity').textContent='';$('organizations').replaceChildren();$('inbox').replaceChildren();
  $('organization').replaceChildren();$('invitation-code').replaceChildren();
  overview=detail=null;inbox=[];selected=null;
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
   if(error.message==='ACCESS_DENIED')clearPrivate();
   const message={
    ACCESS_DENIED:t('Access denied. Sign in with a current Account session and recent MFA, then refresh.','Доступ запрещён. Войдите через Account с недавней MFA и обновите страницу.','Дастрасӣ рад шуд. Бо сессияи ҷорӣ ва MFA-и нави Account ворид шуда, нав кунед.'),
    CONFLICT:t('The organization changed. Refresh and review before trying again.','Организация изменилась. Обновите и проверьте данные перед повтором.','Ташкилот тағйир ёфт. Нав карда, пеш аз такрор маълумотро санҷед.'),
    CAPACITY:t('Request or storage limit reached. Try later or contact the organization owner.','Достигнут лимит запросов или хранения. Повторите позже или обратитесь к владельцу.','Маҳдудияти дархост ё нигоҳдорӣ расид. Баъдтар кӯшиш кунед ё ба соҳиб муроҷиат кунед.'),
    INVALID_ARGUMENTS:t('Check the fields. The last owner must remain in the organization.','Проверьте поля. Последний владелец должен остаться в организации.','Майдонҳоро санҷед. Соҳиби охирин бояд дар ташкилот монад.')
   }[error.message]||t('The operation could not be confirmed. Refresh before retrying.','Не удалось подтвердить операцию. Обновите данные перед повтором.','Амал тасдиқ нашуд. Пеш аз такрор маълумотро нав кунед.');
   $('status').textContent=message;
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
    input.maxLength=key==='token'?80:key==='description'?500:key==='name'?80:40;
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
  const id=wanted&&a.organizations.some(o=>o.id===wanted)?wanted:null;
  const view=id?await call({action:'get',orgId:id}):null;
  if(!visible||start!==epoch)throw Error('STALE');
  overview=a;inbox=b.invitations;selected=id;detail=view;
  render();
 }
 async function mutate(action,values={}){
  const start=epoch;
  const result=await call({action,...(detail?{orgId:detail.organization.id,revision:detail.organization.revision}:{}),...values});
  if(!visible||start!==epoch)throw Error('STALE');
  await load();return result;
 }
 function render(){
  if(!visible)return;
  $('identity').textContent=t('Your Account identifier: ','Ваш идентификатор Account: ','Шиносаи Account-и шумо: ')+(overview?.subjectId||'');
  const list=$('organizations');list.replaceChildren();
  for(const o of overview?.organizations||[]){
   const row=el('article','');row.append(button(o.name+' · '+o.slug+' · '+roleLabel(o.role),async()=>{selected=o.id;detail=await call({action:'get',orgId:o.id});render()}));list.append(row);
  }
  if(!overview?.organizations?.length)list.append(el('p',t('No organizations yet.','Организаций пока нет.','Ҳоло ташкилот нест.')));
  const invitations=$('inbox');invitations.replaceChildren(el('h2',t('Your invitations','Ваши приглашения','Даъватҳои шумо')));
  for(const invite of inbox){
   const row=el('article','');
   row.append(el('p',invite.name+' · '+invite.slug+' · '+roleLabel(invite.role)+' · '+new Date(invite.expiresAt).toLocaleString()),
    button(t('Decline','Отклонить','Рад кардан'),async()=>{await call({action:'decline',inviteId:invite.id});await load()}));invitations.append(row);
  }
  if(!inbox.length)invitations.append(el('p',t('No pending invitations.','Нет ожидающих приглашений.','Даъвати интизорӣ нест.')));
  const panel=$('organization');panel.replaceChildren();if(!detail)return;
  const o=detail.organization;
  panel.append(el('h2',o.name),el('p',o.slug+' · '+roleLabel(o.role)),el('p',o.description));
  if(detail.permissions.manage){
   panel.append(form(t('Organization settings','Настройки организации','Танзимоти ташкилот'),[
    ['name',t('Name','Название','Ном'),'text',o.name],['description',t('Description','Описание','Тавсиф'),'text',o.description]
   ],d=>mutate('settings',d)));
   panel.append(form(t('Invite an existing Account identity','Пригласить пользователя Account','Даъват кардани корбари Account'),[
    ['recipient',t('Account identifier','Идентификатор Account','Шиносаи Account'),'text',''],
    ['role',t('Role','Роль','Нақш'),'select','developer',roleOptions(roles.slice(detail.permissions.owners?1:2))],
    ['hours',t('Valid for hours','Срок в часах','Муҳлат бо соат'),'number','24']
   ],async d=>{
    const result=await mutate('invite',{...d,hours:Number(d.hours)});
    const area=$('invitation-code'),code=el('input','',{value:result.token,readOnly:true,autocomplete:'off',spellcheck:false});
    code.setAttribute('aria-label',t('One-time invitation code','Одноразовый код приглашения','Рамзи яккаратаи даъват'));
    area.replaceChildren(el('p',t('Send this code privately to the invited Account user. It expires and can be accepted only once by that identity.','Передайте код приглашённому пользователю приватно. У кода ограниченный срок; принять его может только этот пользователь один раз.','Рамзро ба корбари даъватшуда хусусӣ расонед. Муҳлат маҳдуд аст ва танҳо ҳамон шахс онро як бор қабул карда метавонад.')),code,
     button(t('Clear code','Скрыть код','Пок кардани рамз'),()=>{code.value='';area.replaceChildren()}));
   },t('Create invitation','Создать приглашение','Сохтани даъват')));
  }
  panel.append(el('h3',t('Members','Участники','Аъзоён')));
  const members=el('ul','');
  for(const member of detail.members){
   const li=el('li',member.subjectId+' · '+roleLabel(member.role));
   if(detail.permissions.manage&&(detail.permissions.owners||!['owner','administrator'].includes(member.role))){
    li.append(button(t('Remove member','Удалить участника','Хориҷ кардани узв'),async()=>{
     if(window.confirm(t('Remove this membership and its team access?','Удалить членство и доступ к командам?','Аъзогӣ ва дастрасии гурӯҳиро бекор мекунед?')))await mutate('remove_member',{subjectId:member.subjectId});
    }));
   }
   members.append(li);
  }
  panel.append(members);
  const manageable=detail.members.filter(m=>detail.permissions.owners||!['owner','administrator'].includes(m.role));
  if(detail.permissions.manage&&manageable.length){
   panel.append(form(t('Change member role','Изменить роль участника','Иваз кардани нақши узв'),[
    ['subjectId',t('Member','Участник','Узв'),'select',undefined,manageable.map(m=>({value:m.subjectId,label:m.subjectId}))],
    ['role',t('Role','Роль','Нақш'),'select','developer',roleOptions(roles.slice(detail.permissions.owners?0:2))],
    ['confirmation',t('Type the organization namespace to confirm: ','Введите пространство имён организации: ','Барои тасдиқ номи фазои ташкилотро нависед: ')+o.slug,'text','']
   ],d=>mutate('member_role',d)));
  }
  panel.append(button(t('Leave organization','Покинуть организацию','Баромадан аз ташкилот'),async()=>{
   if(window.confirm(t('Leave this organization? Its last owner cannot leave.','Покинуть организацию? Последний владелец выйти не может.','Аз ташкилот мебароед? Соҳиби охирин баромада наметавонад.'))){await mutate('leave');selected=null;detail=null;render()}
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
    box.append(form(t('Add or change team member','Добавить или изменить участника команды','Илова ё иваз кардани узви гурӯҳ'),[
     ['subjectId',t('Member','Участник','Узв'),'select',undefined,detail.members.map(m=>({value:m.subjectId,label:m.subjectId}))],
     ['role',t('Team role','Роль в команде','Нақш дар гурӯҳ'),'select','developer',roleOptions(roles.slice(detail.permissions.manage?2:3))]
    ],d=>mutate('team_member',{teamId:team.id,...d})));
   }
   if(detail.permissions.manage)box.append(button(t('Delete team','Удалить команду','Ҳазфи гурӯҳ'),async()=>{
    if(window.confirm(t('Delete the team and its memberships?','Удалить команду и её состав?','Гурӯҳ ва аъзогии онро ҳазф мекунед?')))await mutate('delete_team',{teamId:team.id});
   }));
   panel.append(box);
  }
  if(detail.permissions.manage){
   panel.append(el('h3',t('Invitation history','История приглашений','Таърихи даъватҳо')));
   for(const invite of detail.invitations){
    const status={pending:t('Pending','Ожидает','Интизор'),accepted:t('Accepted','Принято','Қабулшуда'),declined:t('Declined','Отклонено','Радшуда'),revoked:t('Revoked','Отозвано','Бекоршуда'),expired:t('Expired','Истекло','Муҳлатгузашта')}[invite.state]||'';
    const row=el('p',invite.recipient+' · '+roleLabel(invite.role)+' · '+status);
    if(invite.state==='pending')row.append(button(t('Revoke invitation','Отозвать приглашение','Бекор кардани даъват'),()=>mutate('revoke_invitation',{inviteId:invite.id})));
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
  ],async d=>{const r=await call({action:'create',...d});selected=r.orgId;await load()},t('Create','Создать','Сохтан')));
  $('accept-area').replaceChildren(form(t('Accept invitation','Принять приглашение','Қабули даъват'),[
   ['token',t('One-time invitation code','Одноразовый код приглашения','Рамзи яккаратаи даъват'),'password','']
  ],async(d,f)=>{const token=d.token;f.reset();const r=await call({action:'accept',token});selected=r.orgId;await load()},t('Accept','Принять','Қабул кардан')));
  render();
 }
 language.addEventListener('change',()=>{epoch++;$('invitation-code').replaceChildren();translate()});
 $('refresh').addEventListener('click',()=>task(load));
 translate();void task(load);
}
