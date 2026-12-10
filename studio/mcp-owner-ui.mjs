// Candidate owner-only UI. Mount into an authenticated Studio page with an
// independently managed owner session. No external scripts, token storage,
// HTML injection, automatic consent, or production routing.
const ORIGIN="https://studio.veyrost.com";
const routes=new Set(["/api/mcp-oauth/inspect","/api/mcp-oauth/decide","/api/mcp-oauth/grants","/api/mcp-review","/api/mcp-review/decision"]);
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const requestOk=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43}$/.test(s);
const scopeLabels={
 "studio:project:read":["Хондани файлҳои лоиҳаи интихобшуда","Чтение файлов выбранного проекта","Read files in the selected project"],
 "studio:project:propose":["Пешниҳоди тағйирот барои тасдиқи соҳиб","Предложение изменений на утверждение владельцем","Submit changes for owner review"]
};
const labels={
 consent:["Иҷозати пайвастшавӣ","Разрешение подключения","Connection permission"],
 client:["Барномаи дархосткунанда","Запрашивающее приложение","Requesting client"],
 destination:["Суроғаи бозгашт","Адрес возврата","Callback destination"],
 choose:["Лоиҳаро интихоб кунед","Выберите проект","Choose a project"],
 consentNote:["Танҳо лоиҳаи интихобшуда дастрас мешавад. Тасдиқи тағйирот дар Studio ҷудогона мемонад.","Доступ только к выбранному проекту. Изменения утверждаются отдельно в Studio.","Only the selected project is shared. Changes are approved separately in Studio."],
 confirm:["Иҷозатҳои дар боло зикршударо қабул мекунам","Я разрешаю перечисленные действия","I authorize the permissions above"],
 approve:["Иҷозат додан","Разрешить","Authorize"],
 deny:["Рад кардан","Отказать","Deny"],
 loading:["Дар ҳоли санҷиш…","Проверка…","Checking…"],
 failed:["Дархост иҷро нашуд. Сессия ё муҳлати иҷозатро санҷед.","Запрос не выполнен. Проверьте сессию или срок действия.","Request failed. Check your session or authorization expiry."],
 expired:["Муҳлати дархост гузаштааст.","Срок запроса истёк.","The request has expired."],
 noProjects:["Лоиҳаи абрии дастрас нест.","Нет доступных облачных проектов.","No eligible cloud projects."],
 grants:["Пайвастҳои AI","Подключения ИИ","AI connections"],
 revoke:["Қатъи иҷозат","Отозвать доступ","Revoke access"],
 revoked:["Иҷозат қатъ шудааст.","Доступ отозван.","Access revoked."],
 empty:["Пайвасти сабтшуда нест.","Нет сохранённых подключений.","No recorded connections."],
 review:["Баррасии пешниҳоди AI","Проверка предложения ИИ","Review AI proposal"],
 before:["Пеш аз тағйир","До изменения","Before"],
 after:["Пас аз тағйир","После изменения","After"],
 stale:["Версияи лоиҳа тағйир ёфтааст. Тасдиқ манъ аст.","Версия проекта изменилась. Утверждение запрещено.","Project revision changed. Approval is blocked."],
 reviewConfirm:["Ман тамоми тағйироти нишон додашударо баррасӣ кардам.","Я проверил все показанные изменения.","I reviewed all displayed changes."],
 apply:["Тасдиқи тағйирот","Утвердить изменения","Approve changes"],
 rejected:["Пешниҳод рад шуд.","Предложение отклонено.","Proposal rejected."],
 applied:["Тағйирот тасдиқ шуд.","Изменения утверждены.","Changes approved."],
};
function tr(locale,key){return labels[key][locale==="tg"?0:locale==="ru"?1:2]}
function element(doc,tag,text){const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function caption(doc,parent,title,value){const p=element(doc,"p");p.append(element(doc,"strong",title+": "),element(doc,"span",value));parent.append(p)}
function status(doc,parent){const s=element(doc,"p");s.className="mcp-status";s.setAttribute("role","status");s.setAttribute("aria-live","polite");s.setAttribute("aria-atomic","true");s.tabIndex=-1;parent.append(s);return s}
function button(doc,title){const b=element(doc,"button",title);b.type="button";return b}
function check(doc,title){const label=element(doc,"label"),input=element(doc,"input");label.className="mcp-check";input.type="checkbox";label.append(input,doc.createTextNode(" "+title));return {label,input}}
function start(root,locale,title){root.classList.add("mcp-owner");root.lang=["tg","ru","en"].includes(locale)?locale:"en";const h=element(root.ownerDocument,"h1",title);h.tabIndex=-1;root.replaceChildren(h);return h}
function actions(doc,root,primary,secondary){const row=element(doc,"div");row.className="mcp-actions";primary.dataset.primary="";row.append(primary,secondary);root.append(row)}
export function consentRequestId(fragment){
 if(typeof fragment!=="string"||!fragment.startsWith("#"))return null;
 const p=new URLSearchParams(fragment.slice(1)),ids=p.getAll("request");
 return [...p.keys()].length===1&&ids.length===1&&requestOk(ids[0])?ids[0]:null;
}
export function safeCallback(actual,expected){
 try{
  const a=new URL(actual),e=new URL(expected);
  if(a.protocol!=="https:"||e.protocol!=="https:"||a.username||a.password||a.hash||e.username||e.password||e.hash||a.origin!==e.origin||a.pathname!==e.pathname)return null;
  if(a.searchParams.getAll("state").length!==1||a.searchParams.getAll("iss").length!==1||a.searchParams.get("iss")!==ORIGIN+"/mcp-oauth")return null;
  const hasCode=a.searchParams.getAll("code").length===1,hasError=a.searchParams.getAll("error").length===1;
  if(hasCode===hasError||hasCode&&!requestOk(a.searchParams.get("code"))||hasError&&a.searchParams.get("error")!=="access_denied")return null;
  for(const k of ["state","iss","code","error"]){if(e.searchParams.has(k)||a.searchParams.getAll(k).length>1)return null;a.searchParams.delete(k)}
  if(a.searchParams.toString()!==e.searchParams.toString())return null;
  return new URL(actual).href;
 }catch{return null}
}
export function createOwnerApi({getOwnerToken,fetchImpl=fetch}={}){
 if(typeof getOwnerToken!=="function"||typeof fetchImpl!=="function")throw Error("Authenticated owner adapter required");
 return async(path,args)=>{
  if(!routes.has(path))throw Error("Invalid owner route");
  const token=await getOwnerToken();
  if(typeof token!=="string"||!token||token.length>4096||/\s/.test(token))throw Error("Owner session unavailable");
  const r=await fetchImpl(ORIGIN+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(args),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
  if(!r.ok)throw Error("Owner request rejected");
  const data=await r.json();if(!data||data.ok!==true)throw Error("Owner request rejected");return data;
 };
}
function validConsent(x){return x&&typeof x.clientId==="string"&&x.clientId.length<=200&&typeof x.redirectUri==="string"&&x.redirectUri.length<=500&&x.resource===ORIGIN+"/mcp"&&Number.isSafeInteger(x.expiresAt)&&Array.isArray(x.scopes)&&x.scopes.length>0&&x.scopes.length<=2&&new Set(x.scopes).size===x.scopes.length&&x.scopes.every(s=>Object.hasOwn(scopeLabels,s))&&Array.isArray(x.projects)&&x.projects.length<=10&&x.projects.every(p=>uuid(p.projectId)&&typeof p.name==="string"&&p.name.length<=60&&Number.isSafeInteger(p.revision)&&p.revision>0)}
export async function mountConsent(root,{api,requestId,locale="en",clock=Date.now,navigate=url=>location.assign(url)}={}){
 const doc=root.ownerDocument,t=k=>tr(locale,k);
 start(root,locale,t("consent"));const message=status(doc,root);message.textContent=t("loading");
 if(!requestOk(requestId)){message.textContent=t("failed");return}
 let info;try{info=await api("/api/mcp-oauth/inspect",{requestId});if(!validConsent(info))throw Error("shape")}catch{message.textContent=t("failed");return}
 if(info.expiresAt<=clock()){message.textContent=t("expired");return}
 caption(doc,root,t("client"),info.clientId);
 caption(doc,root,t("destination"),info.redirectUri);
 root.append(element(doc,"p",t("consentNote")));
 const list=element(doc,"ul");
 for(const s of info.scopes)list.append(element(doc,"li",scopeLabels[s][locale==="tg"?0:locale==="ru"?1:2]));root.append(list);
 const label=element(doc,"label",t("choose")),select=element(doc,"select");select.required=true;
 const initial=element(doc,"option",t("choose"));initial.value="";select.append(initial);
 for(const p of info.projects){const option=element(doc,"option",p.name+" · "+p.revision);option.value=p.projectId;select.append(option)}
 label.append(select);root.append(label);
 const confirmed=check(doc,t("confirm"));root.append(confirmed.label);
 const approve=button(doc,t("approve")),deny=button(doc,t("deny"));actions(doc,root,approve,deny);
 let busy=false,finished=false;
 function sync(){approve.disabled=busy||finished||!confirmed.input.checked||!info.projects.some(p=>p.projectId===select.value)||info.expiresAt<=clock();deny.disabled=busy||finished;select.disabled=busy||finished;confirmed.input.disabled=busy||finished}
 select.addEventListener("change",sync);confirmed.input.addEventListener("change",sync);
 message.textContent=info.projects.length?"":t("noProjects");sync();
 async function decide(decision){
  sync();if(decision==="approve"?approve.disabled:deny.disabled)return;
  if(info.expiresAt<=clock()){message.textContent=t("expired");return}
  busy=true;sync();message.textContent=t("loading");
  try{
   const r=await api("/api/mcp-oauth/decide",{requestId,projectId:decision==="approve"?select.value:null,decision});
   const destination=safeCallback(r.redirect,info.redirectUri);if(!destination)throw Error("callback");
   finished=true;sync();navigate(destination);
  }catch{message.textContent=t("failed")}finally{busy=false;sync()}
 }
 approve.addEventListener("click",()=>decide("approve"));deny.addEventListener("click",()=>decide("deny"));
}
export async function mountGrantManager(root,{api,locale="en",clock=Date.now}={}){
 const doc=root.ownerDocument,t=k=>tr(locale,k);start(root,locale,t("grants"));const message=status(doc,root);message.textContent=t("loading");
 let r;try{r=await api("/api/mcp-oauth/grants",{action:"list",grantId:null});if(!Array.isArray(r.grants)||r.grants.length>100)throw Error("shape")}catch{message.textContent=t("failed");return}
 message.textContent=r.grants.length?"":t("empty");
 for(const g of r.grants){
  if(!uuid(g.grantId)||!uuid(g.projectId)||typeof g.clientId!=="string"||!Number.isSafeInteger(g.expiresAt)||typeof g.revoked!=="boolean"||!Array.isArray(g.scopes)||!g.scopes.every(s=>Object.hasOwn(scopeLabels,s)))continue;
  const section=element(doc,"section");section.append(element(doc,"h2",g.clientId),element(doc,"p",g.projectId));
  const revoke=button(doc,t("revoke"));revoke.disabled=g.revoked||g.expiresAt<=clock();section.append(revoke);root.append(section);
  revoke.addEventListener("click",async()=>{if(revoke.disabled)return;revoke.disabled=true;try{await api("/api/mcp-oauth/grants",{action:"revoke",grantId:g.grantId});message.textContent=t("revoked")}catch{message.textContent=t("failed");revoke.disabled=false}});
 }
}
export async function mountProposalReview(root,{api,projectId,proposalId,locale="en"}={}){
 const doc=root.ownerDocument,t=k=>tr(locale,k);start(root,locale,t("review"));const message=status(doc,root);message.textContent=t("loading");
 if(!uuid(projectId)||!uuid(proposalId)){message.textContent=t("failed");return}
 let r;try{r=await api("/api/mcp-review",{projectId,proposalId});if(r.projectId!==projectId||r.proposalId!==proposalId||!Array.isArray(r.changes)||r.changes.length<1||r.changes.length>10||typeof r.stale!=="boolean"||typeof r.digest!=="string"||!/^[0-9a-f]{64}$/.test(r.digest)||r.changes.some(c=>typeof c.path!=="string"||typeof c.after!=="string"||c.before!==null&&typeof c.before!=="string"||c.after.length>65536||(c.before?.length??0)>65536))throw Error("shape")}catch{message.textContent=t("failed");return}
 message.textContent=r.stale?t("stale"):"";
 for(const c of r.changes){const section=element(doc,"section"),diff=element(doc,"div"),before=element(doc,"div"),after=element(doc,"div");diff.className="mcp-diff";before.append(element(doc,"h3",t("before")),element(doc,"pre",c.before??""));after.append(element(doc,"h3",t("after")),element(doc,"pre",c.after));diff.append(before,after);section.append(element(doc,"h2",c.path),diff);root.append(section)}
 const confirmed=check(doc,t("reviewConfirm")),approve=button(doc,t("apply")),reject=button(doc,t("deny"));root.append(confirmed.label);actions(doc,root,approve,reject);
 let busy=false,done=false;const sync=()=>{approve.disabled=busy||done||r.stale||!confirmed.input.checked;reject.disabled=busy||done;confirmed.input.disabled=busy||done};
 confirmed.input.addEventListener("change",sync);sync();
 async function decision(choice){sync();if(choice==="approve"?approve.disabled:reject.disabled)return;busy=true;sync();try{const result=await api("/api/mcp-review/decision",{projectId,proposalId,decision:choice,reviewedDigest:r.digest});if(result.state!==(choice==="approve"?"approved":"rejected"))throw Error("decision");done=true;message.textContent=t(choice==="approve"?"applied":"rejected")}catch{message.textContent=t("failed")}finally{busy=false;sync()}}
 approve.addEventListener("click",()=>decision("approve"));reject.addEventListener("click",()=>decision("reject"));
}
