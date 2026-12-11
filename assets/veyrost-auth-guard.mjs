import { accountEntryPath, AUTH_PENDING_NEXT_KEY, getPendingDestination, isConfirmedUser, classifyAssurance, safeNextPath, serializePendingDestination } from "./veyrost-account-flow.mjs";

// Inject browser boundaries for deterministic, offline regression tests.
export function createPrivatePageGuard({document,location,window,localStorage,loadClient=()=>import("./veyrost-auth-client.mjs")}){
let supabase;
const root = document.documentElement;
const nextKey = AUTH_PENDING_NEXT_KEY;
const accountPath = accountEntryPath(location.origin);
const currentPath = () => location.pathname + location.search + location.hash;

function safeNext(value) {
  return safeNextPath(value, location.origin);
}

let redirecting=false;
function goToAccount() {
  if(redirecting)return;redirecting=true;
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
async function protectPage() {
  root.classList.add("veyrost-auth-pending");
  try {
    ({supabase}=await loadClient());
    const { data, error } = await supabase.auth.getUser();
    if (error && temporaryFailure(error)) { showUnavailable(); return; }
    const owner=verifiedOwner(data?.user);
    if (error || !owner) { goToAccount(); return; }
    // Subscribe before asynchronous assurance checks; a sign-out or account
    // change during admission must not reopen the private view.
    supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT" || verifiedOwner(nextSession?.user)!==owner) {
        root.classList.add("veyrost-auth-pending");
        goToAccount();
      }
    });
    const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if(redirecting)return;
    if (assurance.error && temporaryFailure(assurance.error)) { showUnavailable(); return; }
    if (assurance.error) { goToAccount(); return; }
    const state=classifyAssurance(assurance.data);
    if(state==="unavailable"){showUnavailable();return;}
    if(state==="challenge"){goToAccount();return;}
    // Reconfirm the authoritative owner after asynchronous MFA verification.
    const final=await supabase.auth.getUser();
    if(redirecting)return;
    if(final.error&&temporaryFailure(final.error)){showUnavailable();return;}
    if(final.error||verifiedOwner(final.data?.user)!==owner){goToAccount();return;}
    if (consumeVerifiedDestination()) return;
    root.classList.remove("veyrost-auth-pending");
  } catch {
    if(!redirecting)showUnavailable();
  }
}
if (!/^\/account(?:\.html)?\/?$/i.test(location.pathname)) {
  // A back/forward cache restore can otherwise display a previously verified
  // private page after logout in another tab. Hide before caching and reload
  // on restore to rerun all account and page-specific data initialization.
  window.addEventListener("pagehide",event=>{if(event.persisted)root.classList.add("veyrost-auth-pending");});
  window.addEventListener("pageshow",event=>{if(event.persisted){root.classList.add("veyrost-auth-pending");location.reload();}});
  return protectPage();
}
}
if(typeof window!=="undefined"&&typeof document!=="undefined"){
  createPrivatePageGuard({document,location,window,localStorage:{getItem:key=>window.localStorage.getItem(key),setItem:(key,value)=>window.localStorage.setItem(key,value),removeItem:key=>window.localStorage.removeItem(key)}});
}
