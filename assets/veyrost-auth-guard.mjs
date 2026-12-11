import { accountEntryPath, AUTH_PENDING_NEXT_KEY, getPendingDestination, isConfirmedUser, classifyAssurance, safeNextPath, serializePendingDestination } from "./veyrost-account-flow.mjs";

// Inject browser boundaries for deterministic, offline regression tests.
export function createPrivatePageGuard({document,location,window,localStorage,loadClient=()=>import("./veyrost-auth-client.mjs"),verificationDeadlineMs=12000}){
if(!Number.isInteger(verificationDeadlineMs)||verificationDeadlineMs<1||verificationDeadlineMs>12000)throw Error("Invalid auth verification deadline");
let supabase;
const root = document.documentElement;
const nextKey = AUTH_PENDING_NEXT_KEY;
const accountPath = accountEntryPath(location.origin);
const currentPath = () => location.pathname + location.search + location.hash;

function safeNext(value) {
  return safeNextPath(value, location.origin);
}

let redirecting=false,unavailable=false,owner=null,generation=0,checking=false,admitted=false,initialNavigation=true;
function goToAccount() {
  if(redirecting)return;redirecting=true;generation++;admitted=false;root.classList.add("veyrost-auth-pending");
  try {
    localStorage.setItem(nextKey, serializePendingDestination(currentPath(), Date.now(), location.origin));
  } catch {}
  location.replace(accountPath);
}

function consumeVerifiedDestination() {
  if (!/^\/orders(?:\.html)?\/?$/i.test(location.pathname)) return false;
  let raw = null;
  try { raw = localStorage.getItem(nextKey); } catch {}
  const target = getPendingDestination(raw, Date.now(), location.origin);
  if (!target) {
    try { localStorage.removeItem(nextKey); } catch {}
    return false;
  }
  try { localStorage.removeItem(nextKey); } catch {}
  if (target !== currentPath()) {
    location.replace(target);
    return true;
  }
  return false;
}

function showUnavailable() {
  if(redirecting||unavailable)return;unavailable=true;generation++;admitted=false;
  const copy={en:["Sign-in service is unavailable","Your private data remains protected. Retry the connection or open your account.","Retry","Account"],ru:["Сервис входа недоступен","Ваши данные защищены. Повторите подключение или откройте аккаунт.","Повторить","Аккаунт"],tg:["Хизматрасонии воридшавӣ дастнорас аст","Маълумоти хусусии шумо муҳофизат шудааст. Дубора кӯшиш кунед ё ҳисобро кушоед.","Дубора","Ҳисоб"]};
  const t=copy[root.lang==="tj"?"tg":root.lang]||copy.en;
  const panel=document.createElement("main"),heading=document.createElement("h1"),message=document.createElement("p"),retry=document.createElement("button"),account=document.createElement("a");
  panel.style.cssText="max-width:36rem;margin:12vh auto;padding:24px;font:16px system-ui;line-height:1.6;overflow-wrap:anywhere";
  heading.textContent=t[0];message.textContent=t[1];retry.textContent=t[2];retry.type="button";retry.addEventListener("click",()=>location.reload());account.href=accountPath;account.textContent=t[3];account.style.marginInlineStart="16px";panel.append(heading,message,retry,account);
  document.body.replaceChildren(panel);root.classList.remove("veyrost-auth-pending");
}
function temporaryFailure(error){
  const status=Number(error?.status);
  return error?.name==="AuthRetryableFetchError"||status===0||status>=500||status===429;
}
function verifiedOwner(user){
  return isConfirmedUser(user)&&typeof user.id==="string"&&user.id.trim()!==""?user.id:null;
}
// Never hold a Supabase auth callback open while calling another SDK method.
// Bound SDK import and each admission attempt separately. Monotonic elapsed
// time also rejects late results when browser scheduling delays the timer.
function bounded(work){
 let timer;const expires=performance.now()+verificationDeadlineMs;
 const check=()=>{if(performance.now()>=expires)throw Error("Auth verification deadline");};
 return Promise.race([Promise.resolve().then(()=>{check();return work(check);}).then(value=>{check();return value;}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Auth verification deadline")),verificationDeadlineMs)})]).finally(()=>clearTimeout(timer));
}
function valid(ticket){return !redirecting&&!unavailable&&ticket===generation;}
function scheduleVerification(){
 if(redirecting||unavailable)return;
 root.classList.add("veyrost-auth-pending");admitted=false;
 const ticket=++generation;
 setTimeout(()=>{if(valid(ticket))void verify(ticket);},0);
}
function authChanged(event,nextSession){
 if(redirecting||unavailable)return;
 if(event==="SIGNED_OUT"||event==="PASSWORD_RECOVERY"||verifiedOwner(nextSession?.user)!==owner){goToAccount();return;}
 // A refresh caused by this verification's own SDK call does not recursively
 // enqueue another verification. Explicit security changes always invalidate it.
 if(event==="USER_UPDATED"||event==="MFA_CHALLENGE_VERIFIED"||
    ((event==="TOKEN_REFRESHED"||event==="SIGNED_IN")&&admitted&&!checking))scheduleVerification();
}
async function verify(ticket){
 checking=true;
 try{
  const result=await bounded(async check=>{
   const initial=await supabase.auth.getUser();
   check();
   if(!valid(ticket))return "stale";
   if(initial.error)return temporaryFailure(initial.error)?"unavailable":"account";
   const verified=verifiedOwner(initial.data?.user);
   if(!verified||owner!==null&&verified!==owner)return "account";
   if(owner===null){
    owner=verified;
    supabase.auth.onAuthStateChange(authChanged);
   }
   if(!valid(ticket))return "stale";
   const assurance=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
   check();
   if(!valid(ticket))return "stale";
   if(assurance.error)return temporaryFailure(assurance.error)?"unavailable":"account";
   const state=classifyAssurance(assurance.data);
   if(state!=="verified")return state==="challenge"?"account":"unavailable";
   const final=await supabase.auth.getUser();
   check();
   if(!valid(ticket))return "stale";
   if(final.error)return temporaryFailure(final.error)?"unavailable":"account";
   if(verifiedOwner(final.data?.user)!==owner)return "account";
   return "verified";
  });
  if(!valid(ticket))return;
  if(result==="account"){goToAccount();return;}
  if(result!=="verified"){showUnavailable();return;}
  if(initialNavigation){initialNavigation=false;if(consumeVerifiedDestination()){redirecting=true;generation++;return;}}
  admitted=true;root.classList.remove("veyrost-auth-pending");
 }catch{if(valid(ticket))showUnavailable();}
 finally{if(ticket===generation)checking=false;}
}
async function protectPage(){
 root.classList.add("veyrost-auth-pending");
 const ticket=++generation;
 try{
  ({supabase}=await bounded(loadClient));
  if(valid(ticket))await verify(ticket);
 }catch{if(valid(ticket))showUnavailable();}
}
if (!/^\/account(?:\.html)?\/?$/i.test(location.pathname)) {
  // A back/forward cache restore can otherwise display a previously verified
  // private page after logout in another tab. Hide before caching and reload
  // on restore to rerun all account and page-specific data initialization.
  window.addEventListener("pagehide",event=>{if(event.persisted){generation++;admitted=false;root.classList.add("veyrost-auth-pending");}});
  window.addEventListener("pageshow",event=>{if(event.persisted){generation++;admitted=false;root.classList.add("veyrost-auth-pending");location.reload();}});
  document.addEventListener?.("visibilitychange",()=>{if(document.visibilityState==="visible"&&admitted)scheduleVerification();});
  return protectPage();
}
}
if(typeof window!=="undefined"&&typeof document!=="undefined"){
  createPrivatePageGuard({document,location,window,localStorage:{getItem:key=>window.localStorage.getItem(key),setItem:(key,value)=>window.localStorage.setItem(key,value),removeItem:key=>window.localStorage.removeItem(key)}});
}
