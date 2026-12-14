export function nativeImportClient(){
 'use strict';
 const dictionaries={
 en:{title:'Import a private Git bundle',intro:'Create a new personal native Git repository from your local bundle. Existing repositories are never overwritten. Every supported branch and original object is retained.',limits:'Full SHA-1 version2 bundles only: main, up to16 supported lowercase branch names,4MiB bundle,2,048 objects and16MiB expanded. Tags, incremental/v3 bundles and a HEAD pointing away from main are explicitly rejected.',file:'Local Git bundle',name:'New private repository name',inspect:'Inspect bundle',create:'Create private repository',retry:'Retry the same import',confirmation:'Type the exact confirmation',required:'Required confirmation',candidate:'Verified candidate',digest:'SHA-256',bytes:'Bundle bytes',objects:'Objects',expanded:'Expanded bytes',branches:'Original branches',history:'Your import receipts',refresh:'Refresh import receipts',reset:'Start another import',open:'Open repositories',empty:'No imports yet.',selected:'Selected file',ready:'Ready.',working:'Checking the private import…',done:'Private repository created. Its immutable receipt is shown below.',recovered:'The prior import receipt was recovered; no second repository was created.',invalid:'Choose a supported bundle and valid name, then type the exact confirmation.',unsupported:'This bundle uses unsupported refs, tags, prerequisites or format. No refs were dropped or renamed.',bad:'The bundle is corrupted, incomplete or fails bounded Git validation.',conflict:'This request ID was already used for different content or a different name. Refresh receipts before starting another import.',capacity:'A Git or repository limit was reached. No partial import was saved.',denied:'The live session or recent MFA is unavailable. Sign in and refresh.',busy:'The private service is busy. Retry the same import.',failed:'The result is uncertain. Refresh receipts or retry the same import; the request ID prevents duplicates.',cleared:'Private import view cleared. Refresh to reload receipts.',identityChanged:'The signed-in Account changed. Select the file and inspect it again in the intended account before importing.',private:'The inspected candidate is bound to the signed-in Account. The imported repository is private. Organization adoption and public publication require separate explicit actions. Imported Git author metadata remains unchanged.'},
 ru:{title:'Импорт приватного Git bundle',intro:'Создайте новый личный репозиторий Native Git из локального пакета. Существующие репозитории не перезаписываются. Поддерживаемые ветки и исходные объекты сохраняются.',limits:'Только полный SHA-1 bundle версии2: main, до16 допустимых веток в нижнем регистре,4МиБ пакета,2048 объектов и16МиБ распакованных данных. Теги, неполные пакеты, v3 и HEAD вне main отклоняются явно.',file:'Локальный Git bundle',name:'Имя нового приватного репозитория',inspect:'Проверить пакет',create:'Создать приватный репозиторий',retry:'Повторить тот же импорт',confirmation:'Введите точное подтверждение',required:'Нужное подтверждение',candidate:'Проверенный пакет',digest:'SHA-256',bytes:'Байты пакета',objects:'Объекты',expanded:'Распакованные байты',branches:'Исходные ветки',history:'Квитанции ваших импортов',refresh:'Обновить квитанции импорта',reset:'Начать другой импорт',open:'Открыть репозитории',empty:'Импортов пока нет.',selected:'Выбранный файл',ready:'Готово.',working:'Проверка приватного импорта…',done:'Приватный репозиторий создан. Его неизменяемая квитанция показана ниже.',recovered:'Квитанция предыдущего импорта восстановлена; второй репозиторий не создавался.',invalid:'Выберите допустимый пакет и имя, затем введите точное подтверждение.',unsupported:'Формат, ветки, теги или зависимости пакета не поддерживаются. Ветки не удалялись и не переименовывались.',bad:'Пакет повреждён, неполон или не прошёл ограниченную проверку Git.',conflict:'Этот ID запроса уже использован с другим содержимым или именем. Обновите квитанции перед новым импортом.',capacity:'Достигнут лимит Git или репозиториев. Частичный импорт не сохранён.',denied:'Активная сессия или недавняя MFA недоступны. Войдите и обновите.',busy:'Приватный сервис занят. Повторите тот же импорт.',failed:'Результат неизвестен. Обновите квитанции или повторите тот же импорт: ID запроса предотвращает дубликаты.',cleared:'Приватный просмотр очищен. Обновите квитанции.',identityChanged:'Учётная запись Account изменилась. Выберите файл и снова проверьте его в нужной учётной записи перед импортом.',private:'Проверенный пакет привязан к текущей учётной записи Account. Импортированный репозиторий приватный. Передача организации и публичная публикация требуют отдельных явных действий. Исходные данные авторов Git сохраняются.'},
 tg:{title:'Воридоти Git bundle-и хусусӣ',intro:'Аз бастаи маҳаллӣ repository-и нави шахсии Native Git созед. Repository-ҳои мавҷуда рӯйнавис намешаванд. Ҳар branch-и дастгиришуда ва объекти аслӣ нигоҳ дошта мешавад.',limits:'Танҳо бастаи пурраи SHA-1 версияи2: main, то16 branch бо ҳарфҳои хурди дастгиришуда,4МиБ баста,2048 объект ва16МиБ ҳаҷми кушодашуда. Tag, бастаи нопурра, v3 ва HEAD-и берун аз main равшан рад мешаванд.',file:'Git bundle-и маҳаллӣ',name:'Номи repository-и нави хусусӣ',inspect:'Санҷиши баста',create:'Сохтани repository-и хусусӣ',retry:'Такрори ҳамин воридот',confirmation:'Матни дақиқи тасдиқро ворид кунед',required:'Тасдиқи зарурӣ',candidate:'Бастаи санҷидашуда',digest:'SHA-256',bytes:'Байтҳои баста',objects:'Объектҳо',expanded:'Байтҳои кушодашуда',branches:'Branch-ҳои аслӣ',history:'Расидҳои воридоти шумо',refresh:'Навсозии расидҳои воридот',reset:'Оғози воридоти дигар',open:'Кушодани repository-ҳо',empty:'Ҳанӯз воридот нест.',selected:'Файли интихобшуда',ready:'Омода.',working:'Санҷиши воридоти хусусӣ…',done:'Repository-и хусусӣ сохта шуд. Расиди тағйирнопазири он дар поён аст.',recovered:'Расиди воридоти пешина барқарор шуд; repository-и дуюм сохта нашуд.',invalid:'Баста ва номи мувофиқро интихоб карда, тасдиқи дақиқро нависед.',unsupported:'Формат, branch, tag ё вобастагии баста дастгирӣ намешавад. Ягон branch ҳазф ё дигарном нашуд.',bad:'Баста вайрон, нопурра ё дар санҷиши маҳдуди Git рад шуд.',conflict:'Ин ID-и дархост қаблан бо маълумот ё номи дигар истифода шудааст. Пеш аз воридоти нав расидҳоро навсозӣ кунед.',capacity:'Маҳдудияти Git ё repository пур шуд. Воридоти қисман сабт нашуд.',denied:'Сессияи фаъол ё MFA-и наздик дастрас нест. Ворид шавед ва навсозӣ кунед.',busy:'Хизматрасонии хусусӣ банд аст. Ҳамин воридотро такрор кунед.',failed:'Натиҷа номуайян аст. Расидҳоро навсозӣ ё ҳамин воридотро такрор кунед; ID-и дархост нусхаи такрориро пешгирӣ мекунад.',cleared:'Намоиши хусусӣ тоза шуд. Барои расидҳо навсозӣ кунед.',identityChanged:'Ҳисоби фаъоли Account иваз шуд. Пеш аз воридот файлро интихоб карда, дар ҳисоби зарурӣ аз нав санҷед.',private:'Бастаи санҷидашуда ба ҳисоби фаъоли Account пайваст аст. Repository-и воридшуда хусусӣ аст. Додан ба organization ва нашри оммавӣ амалҳои ҷудогонаи равшан мехоҳанд. Маълумоти муаллифони аслии Git нигоҳ дошта мешавад.'}
 };
 const $=id=>document.getElementById(id),language=$('language'),t=k=>dictionaries[language.value][k];
 const node=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
 let file=null,bytes=null,candidate=null,submitted=null,name='',confirmation='',requestId=crypto.randomUUID(),receipts=[],busy=false,message='ready',epoch=0,pending=0;
 const tasks=new Map(),validName=v=>typeof v==='string'&&v.isWellFormed()&&v===v.trim()&&v.length>0&&v.length<=60&&!/[\x00-\x1f\x7f]/.test(v);
 const same=(task)=>task.epoch===epoch&&tasks.get(task.epoch)===task&&!task.controller.signal.aborted&&performance.now()<task.expires;
 const hex=value=>Array.from(new Uint8Array(value),v=>v.toString(16).padStart(2,'0')).join('');
 function cancel(response){try{void response.body?.cancel()?.catch(()=>{})}catch{}}
 async function wait(promise,task){
  const work=Promise.resolve(promise);if(!same(task)){void work.catch(()=>{});throw Error('EXPIRED')}
  let abort;try{return await Promise.race([work,new Promise((_,reject)=>{abort=()=>reject(Error('EXPIRED'));task.controller.signal.addEventListener('abort',abort,{once:true});if(task.controller.signal.aborted)abort();})]);}
  finally{if(abort)task.controller.signal.removeEventListener('abort',abort);}
 }
 async function bounded(fn,task){
  if(pending>=4)throw Error('BUSY');pending++;const job=Promise.resolve().then(fn);job.then(()=>pending--,()=>pending--);return wait(job,task);
 }
 async function responseJson(response,task){
  const length=response.headers.get('content-length');
  if(!response.ok){cancel(response);const e=Error('REQUEST');e.status=response.status;throw e;}
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')||'')||
   (length!==null&&(!/^\d+$/.test(length)||Number(length)>65536))){cancel(response);throw Error('INTEGRITY')}
  let reader;try{reader=response.body?.getReader()}catch(e){cancel(response);throw e;}
  if(!reader){cancel(response);throw Error('INTEGRITY')}
  let total=0,count=0;const chunks=[];
  try{
   for(;;){const {done,value}=await wait(reader.read(),task);if(!same(task))throw Error('EXPIRED');if(done)break;
    if(!(value instanceof Uint8Array)||++count>2048||(total+=value.byteLength)>65536)throw Error('INTEGRITY');
    chunks.push(value);if(count%64===0)await wait(new Promise(resolve=>setTimeout(resolve,0)),task);}
   if(length!==null&&Number(length)!==total)throw Error('INTEGRITY');
   const result=new Uint8Array(total);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
   return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(result));
  }finally{try{void reader.cancel().catch(()=>{})}catch{}try{reader.releaseLock()}catch{}}
 }
 async function api(data,payload,task){
  const meta=new TextEncoder().encode(JSON.stringify(data));if(meta.length>2048||payload&&payload.byteLength>4194304)throw Error('INVALID_ARGUMENTS');
  const envelope=new Uint8Array(4+meta.length+(payload?.byteLength||0));new DataView(envelope.buffer).setUint32(0,meta.length);
  envelope.set(meta,4);if(payload)envelope.set(payload,4+meta.length);
  const response=await bounded(()=>fetch('/api/native-import',{method:'POST',credentials:'same-origin',redirect:'error',headers:{'Content-Type':'application/vnd.veyrost.git-import'},
   body:envelope,signal:task.controller.signal}).then(value=>{if(!same(task)){cancel(value);throw Error('EXPIRED')}return value;}),task);
  if(!same(task)){cancel(response);throw Error('EXPIRED')}
  if(!response.ok){
   let errorCode;try{const value=await responseJson(new Response(response.body,{status:200,headers:response.headers}),task);errorCode=value.error;}catch{}
   const e=Error(typeof errorCode==='string'?errorCode:'REQUEST');e.status=response.status;throw e;
  }
  return responseJson(response,task);
 }
 function reset(){file=null;bytes=null;candidate=null;submitted=null;name='';confirmation='';requestId=crypto.randomUUID();}
 async function refresh(task){
  const result=await api({action:'list'},null,task);if(!same(task)||!Array.isArray(result.imports)||result.imports.length>8)throw Error('INTEGRITY');
  receipts=result.imports;
  if(submitted&&receipts.some(r=>r.requestId===submitted.requestId&&r.digest===submitted.digest&&r.name===submitted.name)){reset();message='recovered';}
 }
 async function work(fn){
  if(busy||tasks.size>=2)return;
  const task={epoch:++epoch,controller:new AbortController(),expires:performance.now()+65000};tasks.set(task.epoch,task);busy=true;message='working';draw();
  const timer=setTimeout(()=>task.controller.abort(),65000),job=Promise.resolve().then(()=>fn(task));
  job.then(()=>tasks.delete(task.epoch),()=>tasks.delete(task.epoch));
  try{await wait(job,task);if(task.epoch===epoch&&!task.controller.signal.aborted&&message==='working')message='ready';}
  catch(error){if(task.epoch!==epoch)return;
   const key=error.message;
   if(key==='ACCOUNT_CHANGED'){reset();receipts=[];message='identityChanged';}
   else if([401,403].includes(error.status)||key==='ACCESS_DENIED'||key==='AUTHENTICATION_REQUIRED'){reset();receipts=[];message='denied';}
   else message=key==='UNSUPPORTED_BUNDLE'?'unsupported':key==='INVALID_BUNDLE'?'bad':key==='CONFLICT'?'conflict':key==='CAPACITY'?'capacity':
    key==='BUSY'?'busy':key==='INVALID_ARGUMENTS'?'invalid':'failed';
  }finally{clearTimeout(timer);if(task.epoch===epoch){busy=false;draw();}}
 }
 function button(key,fn,disabled=false){const b=node('button',t(key),{type:'button'});b.disabled=busy||disabled;b.onclick=fn;return b;}
 function draw(){
  document.documentElement.lang=language.value;$('title').textContent=t('title');$('intro').textContent=t('intro');$('limits').textContent=t('limits');$('status').textContent=t(message);
  const upload=$('upload');upload.replaceChildren();
  const label=node('label',t('file')),input=node('input',null,{type:'file','aria-label':t('file'),id:'bundle-file',accept:'.bundle,application/octet-stream'});input.disabled=busy||!!submitted;
  input.onchange=()=>{if(busy||submitted)return;file=input.files?.[0]||null;bytes=null;candidate=null;confirmation='';requestId=crypto.randomUUID();message='ready';draw();};
  label.append(input);upload.append(label);
  if(file)upload.append(node('p',t('selected')+': '+file.name+' · '+file.size));
  const nameLabel=node('label',t('name')),nameInput=node('input',null,{'aria-label':t('name'),maxlength:'60',id:'repository-name'});nameInput.value=name;nameInput.readOnly=busy||!!submitted;
  nameInput.oninput=()=>{if(busy||submitted)return;name=nameInput.value;confirmation='';const e=$('import-confirmation');if(e)e.value='';const hint=$('required');if(hint)hint.textContent=t('required')+': IMPORT PRIVATE '+name;};
  nameLabel.append(nameInput);upload.append(nameLabel,button('inspect',()=>work(async task=>{
   if(!file||file.size<32||file.size>4194304)throw Error('INVALID_ARGUMENTS');
   const chosen=file,value=await bounded(()=>chosen.arrayBuffer(),task);if(!same(task)||value.byteLength!==chosen.size)throw Error('INTEGRITY');
   const payload=new Uint8Array(value),result=await api({action:'inspect'},payload,task);
   const hash=hex(await wait(crypto.subtle.digest('SHA-256',value),task));
   if(!same(task)||result.candidate?.digest!==hash||result.candidate.bundleBytes!==payload.byteLength||!result.candidate.refs||
    typeof result.candidate.subjectId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(result.candidate.subjectId)||
    !Number.isSafeInteger(result.candidate.objects)||result.candidate.objects<1||result.candidate.objects>2048||
    !Number.isSafeInteger(result.candidate.expandedBytes)||result.candidate.expandedBytes<1||result.candidate.expandedBytes>16777216)throw Error('INTEGRITY');
   bytes=payload;candidate=result.candidate;confirmation='';
  }),!file||!!submitted));
  upload.append(button('refresh',()=>work(refresh)),button('reset',()=>{reset();message='ready';draw();}));
  const preview=$('candidate');preview.replaceChildren();
  if(candidate){
   const group=node('fieldset');group.append(node('legend',t('candidate')),node('p',t('private')),node('p',t('digest')+': '+candidate.digest),
    node('p',t('bytes')+': '+candidate.bundleBytes+' · '+t('objects')+': '+candidate.objects+' · '+t('expanded')+': '+candidate.expandedBytes),
    node('h2',t('branches')),node('pre',JSON.stringify(candidate.refs,null,2)),node('p',t('required')+': IMPORT PRIVATE '+name,{id:'required'}));
   const confirmLabel=node('label',t('confirmation')),confirm=node('input',null,{'aria-label':t('confirmation'),id:'import-confirmation',maxlength:'75','aria-describedby':'required'});
   confirm.value=confirmation;confirm.readOnly=busy||!!submitted;confirm.oninput=()=>{if(!busy&&!submitted)confirmation=confirm.value;};confirmLabel.append(confirm);
   group.append(confirmLabel,button(submitted?'retry':'create',()=>work(async task=>{
    if(!candidate||!bytes||!validName(name)||confirmation!=='IMPORT PRIVATE '+name)throw Error('INVALID_ARGUMENTS');
    submitted??={action:'create',requestId,expectedSubject:candidate.subjectId,name,digest:candidate.digest,confirmation};
    const result=await api(submitted,bytes,task);
    if(!same(task)||result.import?.requestId!==submitted.requestId||result.import.digest!==candidate.digest||typeof result.replayed!=='boolean')throw Error('INTEGRITY');
    reset();message=result.replayed?'recovered':'done';await refresh(task);
   })));preview.append(group);
  }
  const history=$('receipts');history.replaceChildren(node('h2',t('history')));
  if(!receipts.length)history.append(node('p',t('empty')));
  for(const receipt of receipts){
   const article=node('article');article.append(node('h3',receipt.name),node('p',receipt.repositoryId),node('p',t('digest')+': '+receipt.digest),
    node('p',t('objects')+': '+receipt.objects+' · '+t('bytes')+': '+receipt.bundleBytes),node('p',receipt.createdAt),
    node('pre',JSON.stringify(receipt.refs,null,2)));history.append(article);
  }
  history.append(node('a',t('open'),{href:'/git-repositories'}));
 }
 language.value=['tg','ru'].includes(navigator.language.slice(0,2))?navigator.language.slice(0,2):'en';language.onchange=draw;
 addEventListener('pagehide',()=>{epoch++;for(const task of tasks.values())task.controller.abort();busy=false;reset();receipts=[];message='cleared';$('upload').replaceChildren();$('candidate').replaceChildren();$('receipts').replaceChildren();$('status').textContent=t(message);});
 addEventListener('pageshow',event=>{if(event.persisted){draw();work(refresh);}});
 draw();work(refresh);
}
