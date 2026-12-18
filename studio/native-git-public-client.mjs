export function publicGitClient(){
 'use strict';
 const translations={
 en:{title:'Public Git snapshots',scope:'Explicit immutable publication. Private pushes never change an approved public snapshot.',refresh:'Refresh',ready:'Ready',loading:'Loading…',error:'Request rejected. Refresh and verify your access.',private:'Publish a repository',namespace:'Your developer namespace',slug:'Repository URL name',name:'Public title',prepare:'Inspect repository',publish:'Publish all bundled history',confirm:'Type the exact confirmation',warning:'Publication exposes all bundled objects: every branch, earlier and deleted files, binary content, commit messages, author names and email addresses. Literal screening cannot find every secret. Anyone may copy the snapshot; withdrawal cannot recall copies. Only the actual repository owner or a current organization owner may publish.',screen:'Literal object screening',objects:'Objects',bytes:'Expanded bytes',findings:'Candidate findings',clear:'No configured literal candidate found. This is not proof that the history is safe.',blocked:'Publication blocked by a configured candidate. Remove the material from the entire history and prepare a new repository.',gate:'Public access is disabled by the release gate. Withdrawal remains available.',profile:'Create your immutable developer username in Profile before publishing.',pin:'Approved source digest',revision:'Revision',active:'Published',withdrawn:'Withdrawn',withdraw:'Withdraw public access',reports:'Reports and publication history',reviewed:'Mark reviewed',audit:'Publication history',none:'No records',search:'Search',next:'Next page',previous:'Root directory',branch:'Branch',history:'Commit history',fileHistory:'File history',commit:'Commit details',compare:'Compare with parent',download:'Download verified raw file',bundle:'Download verified Git bundle',clone:'Anonymous read-only clone',tree:'File tree',binary:'Binary or large file: use the verified download.',unsupported:'Symbolic links and Git links are listed but are not followed.',readme:'README preview',contentSearch:'Literal content search',report:'Report abuse',reason:'Reason',message:'Report details',send:'Submit report',accepted:'Report persisted for the publisher. No external notification or automatic takedown is claimed.',source:'Source',back:'Back to repositories',empty:'No matches',closed:'Private view cleared. Refresh to reload.',selection:'Select a repository',copy:'Copy the clone URL shown below',security:'Security',malware:'Malware',copyright:'Copyright',abuse:'Abuse',other:'Other'},
 ru:{title:'Публичные снимки Git',scope:'Явная публикация неизменяемого снимка. Новые приватные коммиты не меняют опубликованный снимок.',refresh:'Обновить',ready:'Готово',loading:'Загрузка…',error:'Запрос отклонён. Обновите и проверьте доступ.',private:'Опубликовать репозиторий',namespace:'Ваше имя разработчика',slug:'Имя в URL',name:'Публичное название',prepare:'Проверить репозиторий',publish:'Опубликовать всю историю пакета',confirm:'Введите точное подтверждение',warning:'Публикация раскрывает все объекты пакета: каждую ветку, старые и удалённые файлы, двоичные данные, сообщения коммитов, имена и адреса авторов. Поиск сигнатур не выявляет все секреты. Снимок могут скопировать; отзыв доступа не удаляет копии. Публиковать может только владелец репозитория или действующий владелец организации.',screen:'Проверка сигнатур объектов',objects:'Объекты',bytes:'Распакованные байты',findings:'Найденные сигнатуры',clear:'Настроенные сигнатуры не обнаружены. Это не доказывает безопасность истории.',blocked:'Обнаружена настроенная сигнатура. Удалите материал из всей истории и подготовьте новый репозиторий.',gate:'Публичный доступ отключён условием выпуска. Отзыв доступен.',profile:'Сначала создайте неизменяемое имя разработчика в профиле.',pin:'Хеш проверенного источника',revision:'Версия',active:'Опубликован',withdrawn:'Доступ отозван',withdraw:'Отозвать публичный доступ',reports:'Жалобы и история публикации',reviewed:'Отметить рассмотренной',audit:'История публикации',none:'Нет записей',search:'Поиск',next:'Следующая страница',previous:'Корневая папка',branch:'Ветка',history:'История коммитов',fileHistory:'История файла',commit:'Данные коммита',compare:'Сравнить с родителем',download:'Скачать проверенный файл',bundle:'Скачать проверенный Git bundle',clone:'Анонимное клонирование только для чтения',tree:'Дерево файлов',binary:'Двоичный или большой файл: скачайте с проверкой.',unsupported:'Символические и Git-ссылки показаны, но не открываются.',readme:'Просмотр README',contentSearch:'Поиск текста без регулярных выражений',report:'Сообщить о нарушении',reason:'Причина',message:'Подробности',send:'Отправить жалобу',accepted:'Жалоба сохранена для издателя. Внешнее уведомление и автоматическая блокировка не выполнялись.',source:'Источник',back:'К репозиториям',empty:'Нет совпадений',closed:'Приватный просмотр очищен. Обновите для загрузки.',selection:'Выберите репозиторий',copy:'Скопируйте показанный URL',security:'Безопасность',malware:'Вредоносный код',copyright:'Авторские права',abuse:'Нарушение',other:'Другое'},
 tg:{title:'Нусхаҳои оммавии Git',scope:'Нашри равшани нусхаи тағйирнопазир. Commit-и хусусии нав нусхаи нашршударо дигар намекунад.',refresh:'Навсозӣ',ready:'Омода',loading:'Боркунӣ…',error:'Дархост рад шуд. Навсозӣ ва дастрасиро санҷед.',private:'Нашри repository',namespace:'Номи таҳиягари шумо',slug:'Ном дар URL',name:'Сарлавҳаи оммавӣ',prepare:'Санҷиши repository',publish:'Нашри тамоми таърихи баста',confirm:'Матни дақиқи тасдиқро ворид кунед',warning:'Нашр ҳамаи объектҳои бастаро ошкор мекунад: ҳар branch, файлҳои пешина ва ҳазфшуда, маълумоти binary, паёмҳои commit, ном ва email-и муаллифон. Санҷиши аломатҳо ҳамаи сирҳоро намеёбад. Ҳар кас метавонад нусха гирад; қатъи дастрасӣ нусхаҳои гирифташударо барнамегардонад. Танҳо соҳиби repository ё соҳиби фаъоли organization метавонад нашр кунад.',screen:'Санҷиши аломатҳои объект',objects:'Объектҳо',bytes:'Ҳаҷми кушодашуда',findings:'Аломатҳои ёфтшуда',clear:'Аломати танзимшуда ёфт нашуд. Ин далели бехатарии тамоми таърих нест.',blocked:'Аломати танзимшуда ёфт шуд. Маълумотро аз тамоми таърих тоза карда, repository-и нав омода кунед.',gate:'Дастрасии оммавӣ бо release gate баста аст. Қатъи дастрасӣ имконпазир аст.',profile:'Аввал номи доимии таҳиягарро дар Profile созед.',pin:'Хеши манбаи санҷидашуда',revision:'Версия',active:'Нашршуда',withdrawn:'Дастрасӣ қатъ шуд',withdraw:'Қатъи дастрасии оммавӣ',reports:'Шикоятҳо ва таърихи нашр',reviewed:'Баррасишуда қайд кардан',audit:'Таърихи нашр',none:'Сабт нест',search:'Ҷустуҷӯ',next:'Саҳифаи оянда',previous:'Ҷузвдони асосӣ',branch:'Branch',history:'Таърихи commit',fileHistory:'Таърихи файл',commit:'Тафсилоти commit',compare:'Муқоиса бо parent',download:'Гирифтани файли санҷидашуда',bundle:'Гирифтани Git bundle-и санҷидашуда',clone:'Clone-и беноми танҳо хондан',tree:'Дарахти файлҳо',binary:'Файли binary ё калон: онро бо санҷиш гиред.',unsupported:'Symlink ва Git link нишон дода мешаванд, вале пайгирӣ намешаванд.',readme:'Намоиши README',contentSearch:'Ҷустуҷӯи матни айнӣ',report:'Гузориши сӯиистифода',reason:'Сабаб',message:'Тафсилоти гузориш',send:'Фиристодани гузориш',accepted:'Гузориш барои ношир сабт шуд. Огоҳии берунӣ ё қатъи худкори дастрасӣ иҷро нашуд.',source:'Манбаъ',back:'Ба repository-ҳо',empty:'Мувофиқат нест',closed:'Намоиши хусусӣ тоза шуд. Барои боркунӣ навсозӣ кунед.',selection:'Repository-ро интихоб кунед',copy:'URL-и нишоншударо нусха гиред',security:'Амният',malware:'Коди зараровар',copyright:'Ҳуқуқи муаллиф',abuse:'Сӯиистифода',other:'Дигар'}
 };
 let language='en',epoch=0,busy=false,controller=new AbortController(),state=null,selected=null,privatePage=location.pathname==='/git-publication';
 const routeRepository=privatePage&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(location.hash.slice(1))?location.hash.slice(1):'';
 let targetRepository='',preparedOnce=false;
 const tasks=new Map(),taskMilliseconds=60000;let pendingFetches=0;
 const content=document.querySelector('#content'),status=document.querySelector('#status'),choice=document.querySelector('#language');
 const t=key=>translations[language][key]||key;
 const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
 function button(label,fn){const b=node('button',label);b.type='button';b.addEventListener('click',()=>work(fn));return b}
 function field(parent,label,value='',max=128,tag='input'){
  const l=node('label',label),e=node(tag);e.value=value;e.maxLength=max;e.setAttribute('aria-label',label);l.append(e);parent.append(l);return e;
 }
 function link(label,href){const a=node('a',label);a.href=href;return a}
 function clear(){
  epoch++;for(const task of tasks.values())task.controller.abort();controller=new AbortController();busy=false;state=null;selected=null;
  content.replaceChildren();status.textContent=t('closed');
 }
 function current(ticket){
  const task=tasks.get(ticket);return ticket===epoch&&!!task&&task.controller===controller&&!task.controller.signal.aborted&&performance.now()<task.expires;
 }
 async function waitTask(promise,task){
  const pending=Promise.resolve(promise);
  if(!current(task.ticket)){void pending.catch(()=>{});throw Error('Expired view')}
  let abort;
  try{return await Promise.race([pending,new Promise((_,reject)=>{
   abort=()=>reject(Error('Expired view'));task.controller.signal.addEventListener('abort',abort,{once:true});
   if(task.controller.signal.aborted)abort();
  })])}finally{if(abort)task.controller.signal.removeEventListener('abort',abort)}
 }
 async function work(fn){
  if(busy||tasks.size>=2)return;
  busy=true;const ticket=++epoch;controller=new AbortController();
  const task={ticket,controller,expires:performance.now()+taskMilliseconds};tasks.set(ticket,task);status.textContent=t('loading');
  const timer=setTimeout(()=>task.controller.abort(),taskMilliseconds);
  const running=Promise.resolve().then(()=>fn(ticket));
  // The task retains its slot until actual settlement, including after the
  // visible deadline or pagehide. An old finalizer cannot unlock a new task.
  running.then(()=>tasks.delete(ticket),()=>tasks.delete(ticket));
  try{await waitTask(running,task);if(ticket===epoch&&!task.controller.signal.aborted)status.textContent=t('ready')}
  catch(error){
   if(ticket===epoch){
    status.textContent=t('error');let code;
    try{code=typeof error?.status==='number'?error.status:null}catch{}
    if(task.controller.signal.aborted||[401,403,404].includes(code)){state=null;selected=null;workspace=null;view=null;content.replaceChildren()}
   }
  }finally{clearTimeout(timer);if(ticket===epoch)busy=false}
 }
 function cancelResponse(response){try{void response.body?.cancel()?.catch(()=>{})}catch{}}
 async function boundedBytes(response,max,ticket){
  const task=tasks.get(ticket),declared=response.headers.get('content-length');
  if(!task||!Number.isSafeInteger(max)||max<0||max>4194304||
   (declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max))){cancelResponse(response);throw Error('Response budget')}
  let reader;try{reader=response.body?.getReader()}catch(error){cancelResponse(response);throw error}
  if(!reader){cancelResponse(response);throw Error('Missing response')}
  const chunks=[];let total=0,count=0,empty=0;
  try{
   for(;;){
    const {done,value}=await waitTask(reader.read(),task);if(!current(ticket))throw Error('Expired view');if(done)break;
    if(!(value instanceof Uint8Array)||++count>8192||(value.length===0&&++empty>16))throw Error('Response chunks');
    total+=value.byteLength;if(total>max)throw Error('Response budget');chunks.push(value);
    if(count%64===0)await waitTask(new Promise(resolve=>setTimeout(resolve,0)),task);
   }
   if(declared!==null&&Number(declared)!==total)throw Error('Response length');
   const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}return bytes;
  }finally{
   try{void Promise.resolve(reader.cancel()).catch(()=>{})}catch{}
   try{reader.releaseLock()}catch{}
  }
 }
 async function request(path,data,ticket,raw=false){
  const task=tasks.get(ticket);if(!task||!current(ticket))throw Error('Expired view');
  if(pendingFetches>=4)throw Error('Pending request capacity');
  pendingFetches++;let fetching;
  try{fetching=Promise.resolve(fetch(path,{method:data===undefined?'GET':'POST',credentials:privatePage?'same-origin':'omit',
   headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:task.controller.signal}))}
  catch(error){pendingFetches--;throw error}
  fetching.then(()=>{pendingFetches--},()=>{pendingFetches--});
  const response=await waitTask(fetching.then(value=>{
   if(!current(ticket)){try{void value.body?.cancel()?.catch(()=>{})}catch{}throw Error('Expired view')}return value;
  }),task);
  if(!current(ticket))throw Error('Expired view');
  if(!response.ok){try{void response.body?.cancel()?.catch(()=>{})}catch{}const e=Error('Rejected');e.status=response.status;throw e}
  if(raw)return response;
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')||'')){
   try{void response.body?.cancel()?.catch(()=>{})}catch{}throw Error('Unexpected response');
  }
  const bytes=await boundedBytes(response,524288,ticket);if(!current(ticket))throw Error('Expired view');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }
 const privateApi=(data,ticket)=>request('/api/git-publication',data,ticket);
 function labels(){
  document.documentElement.lang=language;document.querySelector('#heading').textContent=t('title');
  document.querySelector('#scope').textContent=t('scope');document.querySelector('#refresh').textContent=t('refresh');
 }
 function summary(parent,p){
  parent.append(node('h2',p.namespace+'/'+p.slug),node('p',p.title),node('p',t('revision')+': '+p.revision+' · '+t(p.active?'active':'withdrawn')));
 }
 async function loadPrivate(ticket){
  const value=await privateApi({action:'list'},ticket);if(!current(ticket))return;state=value;selected=null;
  const target=state.repositories.find(r=>r.repositoryId===routeRepository&&!r.archived);
  targetRepository=target?.repositoryId||'';
  renderPrivate();
  if(!preparedOnce&&target&&state.publishingEnabled&&state.namespace){
   preparedOnce=true;
   const prepared=await privateApi({action:'prepare',repositoryId:target.repositoryId},ticket);
   if(!current(ticket))return;selected=prepared;renderPrivate();
  }
 }
 function renderPrivate(){
  content.replaceChildren();if(!state)return;
  if(!state.publishingEnabled)content.append(node('p',t('gate')));
  const section=node('section');section.append(node('h2',t('private')),node('p',t('warning')));
  if(!state.namespace)section.append(node('p',t('profile')),link('Profile','/profile'));
  const label=node('label',t('selection')),select=node('select');select.setAttribute('aria-label',t('selection'));
  for(const repo of state.repositories.filter(r=>!r.archived)){const o=node('option',repo.name);o.value=repo.repositoryId;select.append(o)}
  if(targetRepository)select.value=selected?.repositoryId||targetRepository;
  label.append(select);section.append(label,button(t('prepare'),async ticket=>{
   if(!select.value)return;const value=await privateApi({action:'prepare',repositoryId:select.value},ticket);if(!current(ticket))return;selected=value;renderPrivate();
  }));
  if(targetRepository)section.append(link(
   ({en:'Continue in Git editor (no automatic publication)',ru:'Перейти в редактор Git (без автоматической публикации)',tg:'Ба муҳаррири Git гузаштан (бе нашри худкор)'})[language],
   '/git-editor#'+targetRepository));
  content.append(section);
  if(selected){
   const p=selected,box=node('fieldset');box.append(node('legend',t('screen')),node('p',t('objects')+': '+p.scan.objects+' · '+t('bytes')+': '+p.scan.expandedBytes),
    node('p',t('pin')+': '+p.digest),node('p',p.scan.findings.length?t('blocked'):t('clear')));
   for(const finding of p.scan.findings)box.append(node('p',finding.kind+': '+finding.objects));
   const ns=field(box,t('namespace'),p.namespace||'',32),slug=field(box,t('slug'),'',48),title=field(box,t('name'),'',80);
   ns.readOnly=true;
   const expected=node('p');expected.id='publication-confirmation';box.append(expected);
   const confirmation=field(box,t('confirm'),'',101);confirmation.setAttribute('aria-describedby',expected.id);
   const exact=()=> 'PUBLISH ALL HISTORY '+ns.value+'/'+slug.value;
   const publish=button(t('publish'),async ticket=>{
    if(confirmation.value!==exact())return;
    const previous=p.publications.find(x=>x.namespace===ns.value&&x.slug===slug.value);
    await privateApi({action:'publish',repositoryId:p.repositoryId,revision:p.revision,authority:p.authority,digest:p.digest,
     namespace:ns.value,slug:slug.value,title:title.value,publicationRevision:previous?.revision||0,confirmation:confirmation.value},ticket);
    await loadPrivate(ticket);
   });
   const hint=()=>{expected.textContent=exact();publish.disabled=!state.publishingEnabled||!p.namespace||p.scan.findings.length>0||
    !/^[a-z][a-z0-9-]{1,46}[a-z0-9]$/.test(slug.value)||!title.value.trim()||confirmation.value!==exact()};
   for(const input of [slug,title,confirmation])input.addEventListener('input',hint);
   hint();box.append(publish);content.append(box);
  }
  for(const p of state.publications){
   const article=node('article');summary(article,p);
   if(p.active){
    article.append(link(p.namespace+'/'+p.slug,'/public-repositories/'+p.namespace+'/'+p.slug),
     button(t('withdraw'),async ticket=>{await privateApi({action:'withdraw',publicationId:p.publicationId,revision:p.revision},ticket);await loadPrivate(ticket)}));
   }
   article.append(button(t('reports'),async ticket=>{
    const detail=await privateApi({action:'reports',publicationId:p.publicationId},ticket);if(!current(ticket))return;
    const existing=article.querySelector('[data-reports]');existing?.remove();
    const panel=node('section');panel.dataset.reports='true';panel.append(node('h3',t('reports')));
    if(!detail.reports.length)panel.append(node('p',t('none')));
    for(const report of detail.reports){
     const row=node('article');row.append(node('p',t(report.reason)+' · '+report.state),node('pre',report.message));
     if(report.state==='pending')row.append(button(t('reviewed'),async next=>{
      await privateApi({action:'reportReviewed',publicationId:p.publicationId,revision:detail.publication.revision,reportId:report.id},next);await loadPrivate(next);
     }));panel.append(row);
    }
    panel.append(node('h3',t('audit')));for(const event of detail.events)panel.append(node('p',event.revision+' · '+event.action+' · '+event.at));article.append(panel);
   }));content.append(article);
  }
 }
 let directoryQuery='',after='';
 async function loadDirectory(ticket){
  const value=await request('/api/public-git?query='+encodeURIComponent(directoryQuery)+'&after='+encodeURIComponent(after),undefined,ticket);
  if(!current(ticket))return;state=value;renderDirectory();
 }
 function renderDirectory(){
  content.replaceChildren();
  const form=node('form'),q=field(form,t('search'),directoryQuery,80),submit=node('button',t('search'));submit.type='submit';form.append(submit);
  form.addEventListener('submit',e=>{e.preventDefault();work(async ticket=>{directoryQuery=q.value;after='';await loadDirectory(ticket)})});content.append(form);
  const records=state?.repositories||[];if(!records.length)content.append(node('p',t('empty')));
  for(const p of records.slice(0,10)){const article=node('article');article.append(node('h2',p.title),link(p.namespace+'/'+p.slug,'/public-repositories/'+p.namespace+'/'+p.slug));content.append(article)}
  if(records.length>10)content.append(button(t('next'),async ticket=>{const p=records[9];after=p.namespace+'/'+p.slug;await loadDirectory(ticket)}));
 }
 const address=()=>{const p=location.pathname.split('/');return '/api/public-git/'+p[2]+'/'+p[3]};
 let branch='refs/heads/main',directory='',workspace=null,view=null;
 async function gitRead(extra,ticket){
  if(!state?.repository||!state.refs?.[branch])throw Error('Missing snapshot');
  return request(address()+'/workspace',{revision:state.repository.revision,ref:branch,oid:state.refs[branch],...extra},ticket);
 }
 async function loadRepository(ticket){
  const value=await request(address(),undefined,ticket);if(!current(ticket))return;state=value;branch='refs/heads/main';directory='';view=null;
  workspace=await gitRead({operation:'tree',path:'',offset:0},ticket);if(current(ticket))renderRepository();
 }
 async function showTree(path,offset,ticket){
  const value=await gitRead({operation:'tree',path,offset},ticket);if(!current(ticket))return;directory=path;workspace=value;view=null;renderRepository();
 }
 async function showFile(entry,ticket){
  const value=await gitRead({operation:'file',path:entry.path},ticket);if(!current(ticket))return;view={kind:'file',value};renderRepository();
 }
 async function verifiedDownload(response,{expectedDigest,expectedOid,expectedSize,extension},ticket){
  const declared=response.headers.get('content-length'),hash=response.headers.get('x-veyrost-content-sha256'),oid=response.headers.get('x-veyrost-git-oid');
  if(!declared||!/^\d+$/.test(declared)||Number(declared)>4194304||!/^[a-f0-9]{64}$/.test(hash||'')||
   (expectedDigest&&hash!==expectedDigest)||(expectedOid&&oid!==expectedOid)||(expectedSize!==undefined&&Number(declared)!==expectedSize)){cancelResponse(response);throw Error('Unverified download')}
  if(expectedOid&&(!Number.isSafeInteger(expectedSize)||expectedSize<0||expectedSize>1048576)){cancelResponse(response);throw Error('Invalid selected file size')}
  const bytes=await boundedBytes(response,expectedOid?expectedSize:Math.min(4194304,Number(declared)),ticket),data=bytes.buffer;
  if(!current(ticket)||data.byteLength!==Number(declared))throw Error('Unverified download');
  const hex=value=>Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,'0')).join('');
  if(hex(await crypto.subtle.digest('SHA-256',data))!==hash)throw Error('Unverified download');
  let filename=hash+'.bundle';
  if(expectedOid){
   const prefix=new TextEncoder().encode('blob '+data.byteLength+'\0'),canonical=new Uint8Array(prefix.length+data.byteLength);
   canonical.set(prefix);canonical.set(new Uint8Array(data),prefix.length);
   if(hex(await crypto.subtle.digest('SHA-1',canonical))!==expectedOid)throw Error('Unverified Git blob');filename=expectedOid+'.bin';
  }
  if(!current(ticket))return;
  const url=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'})),a=node('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function markdown(parent,text){
  // A small inert README renderer. No HTML, images, links, scripts or remote
  // requests are interpreted; original source remains available separately.
  const lines=text.split('\n');if(lines.length>1000){parent.append(node('pre',text));return}
  for(const line of lines){
   const heading=/^(#{1,3}) (.*)$/.exec(line);
   parent.append(heading?node('h'+heading[1].length,heading[2]):node('p',line||' '));
  }
 }
 function renderRepository(){
  content.replaceChildren();if(!state?.repository)return;
  const p=state.repository;content.append(link(t('back'),'/public-repositories'),node('h2',p.title),node('p',p.namespace+'/'+p.slug),
   node('p',t('pin')+': '+p.digest),node('h3',t('clone')),node('pre',state.cloneUrl),
   button(t('bundle'),async ticket=>verifiedDownload(await request(address()+'/bundle',undefined,ticket,true),{expectedDigest:p.digest},ticket)));
  const label=node('label',t('branch')),select=node('select');select.setAttribute('aria-label',t('branch'));
  for(const ref of Object.keys(state.refs)){const o=node('option',ref);o.value=ref;o.selected=ref===branch;select.append(o)}
  select.addEventListener('change',()=>work(async ticket=>{branch=select.value;await showTree('',0,ticket)}));label.append(select);content.append(label);
  content.append(button(t('previous'),ticket=>showTree('',0,ticket)),button(t('history'),async ticket=>{
   const value=await gitRead({operation:'history',path:'',offset:0},ticket);if(current(ticket)){view={kind:'history',path:'',value};renderRepository()}
  }));
  const search=node('form'),q=field(search,t('contentSearch'),'',128),submit=node('button',t('search'));submit.type='submit';search.append(submit);
  search.addEventListener('submit',e=>{e.preventDefault();work(async ticket=>{const value=await gitRead({operation:'search',query:q.value},ticket);if(current(ticket)){view={kind:'search',value};renderRepository()}})});content.append(search);
  const tree=node('section');tree.append(node('h3',t('tree')+' /'+directory));
  for(const entry of workspace?.entries||[]){
   const row=node('p');row.append(node('span',entry.kind+' · '));
   if(entry.kind==='directory')row.append(button(entry.path,ticket=>showTree(entry.path,0,ticket)));
   else if(entry.kind==='file')row.append(button(entry.path,ticket=>showFile(entry,ticket)));
   else row.append(node('span',entry.path+' · '+t('unsupported')));tree.append(row);
  }
  if(workspace?.nextOffset!==null&&workspace?.nextOffset!==undefined)tree.append(button(t('next'),ticket=>showTree(directory,workspace.nextOffset,ticket)));
  content.append(tree);
  if(view?.kind==='file'){
   const value=view.value,entry=value.entry,panel=node('article');panel.append(node('h3',entry.path),node('p',entry.oid+' · '+entry.size));
   if(value.renderable){
    if(/(^|\/)readme(?:\.md|\.markdown|\.txt)?$/i.test(entry.path)){panel.append(node('h3',t('readme')));markdown(panel,value.text)}
    else panel.append(node('pre',value.text));
   }else panel.append(node('p',t('binary')));
   panel.append(button(t('download'),async ticket=>{
    const response=await request(address()+'/workspace',{revision:p.revision,ref:branch,oid:state.refs[branch],operation:'raw',path:entry.path},ticket,true);
    await verifiedDownload(response,{expectedOid:entry.oid,expectedSize:entry.size},ticket);
   }),button(t('fileHistory'),async ticket=>{
    const value=await gitRead({operation:'history',path:entry.path,offset:0},ticket);if(current(ticket)){view={kind:'history',path:entry.path,value};renderRepository()}
   }));content.append(panel);
  }else if(view?.kind==='history'){
   const panel=node('section');panel.append(node('h3',t('history')));
   for(const commit of view.value.commits){
    panel.append(button(commit.oid,async ticket=>{
     const value=await gitRead({operation:'commit',oid:commit.oid},ticket);if(current(ticket)){view={kind:'commit',value};renderRepository()}
    }),node('pre',JSON.stringify(commit,null,2)));
   }
   if(view.value.nextOffset!==null)panel.append(button(t('next'),async ticket=>{
    const value=await gitRead({operation:'history',path:view.path,offset:view.value.nextOffset},ticket);if(current(ticket)){view={kind:'history',path:view.path,value};renderRepository()}
   }));content.append(panel);
  }else if(view?.kind==='commit'){
   content.append(node('h3',t('commit')),node('pre',JSON.stringify(view.value.commit,null,2)),node('pre',view.value.diff));
  }else if(view?.kind==='search'){
   content.append(node('h3',t('search')));if(!view.value.matches.length)content.append(node('p',t('empty')));
   for(const match of view.value.matches)content.append(node('pre',match.path+':'+match.line+'\n'+match.text));
  }
  const report=node('form');report.append(node('h3',t('report')));
  const labelReason=node('label',t('reason')),reason=node('select');reason.setAttribute('aria-label',t('reason'));
  for(const r of ['security','malware','copyright','abuse','other']){const o=node('option',t(r));o.value=r;reason.append(o)}labelReason.append(reason);report.append(labelReason);
  const message=field(report,t('message'),'',512,'textarea'),send=node('button',t('send'));send.type='submit';report.append(send);
  const requestId=crypto.randomUUID();
  report.addEventListener('submit',e=>{e.preventDefault();work(async ticket=>{
   await request(address()+'/report',{requestId,reason:reason.value,message:message.value},ticket);
   if(current(ticket)){message.value='';report.append(node('p',t('accepted')));send.disabled=true}
  })});content.append(report);
 }
 async function load(ticket){if(privatePage)await loadPrivate(ticket);else if(location.pathname==='/public-repositories')await loadDirectory(ticket);else await loadRepository(ticket)}
 choice.addEventListener('change',()=>{language=Object.hasOwn(translations,choice.value)?choice.value:'en';clear();labels();work(load)});
 document.querySelector('#refresh').addEventListener('click',()=>{clear();work(load)});
 addEventListener('pagehide',()=>{clear();workspace=null;view=null});
 addEventListener('pageshow',event=>{if(event.persisted){clear();labels()}});
 labels();work(load);
}
