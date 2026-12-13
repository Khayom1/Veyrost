export const AUTH_PENDING_NEXT_KEY = "veyrost-auth-next";
export const AUTH_PENDING_TTL_MS = 48 * 60 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 72;

export function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email);
}

export function validateAccountForm({ email, password, fullName = "", mode = "login" } = {}) {
  if (!isValidEmail(email)) return "emailRequired";
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    return "passwordRequired";
  }
  if (mode === "register") {
    const name = typeof fullName === "string" ? fullName.trim() : "";
    if (name.length < 2 || name.length > 120) return "nameRequired";
  }
  return "";
}

// Canonicalize old browser destinations only on the production domain. Local
// fixtures and the transitional old callback retain their existing file URLs.
export const ACCOUNT_CENTER_ORIGIN = "https://account.veyrost.com";
export function accountHomePath(origin = "https://veyrost.com") {
  if (origin === ACCOUNT_CENTER_ORIGIN) return "/account";
  return /^https:\/\/(?:www\.)?veyrost\.com$/i.test(origin) ? "/" : "/index" + ".html";
}
export function accountEntryPath(origin = "https://veyrost.com") {
  return origin === ACCOUNT_CENTER_ORIGIN || accountHomePath(origin) === "/" ? "/account" : "/account" + ".html";
}
export function safeNextPath(value, origin = "https://veyrost.com") {
  const fallback = accountHomePath(origin);
  // Isolated account-center migration: no cross-origin or arbitrary return paths.
  if (origin === ACCOUNT_CENTER_ORIGIN) return fallback;
  if (typeof value !== "string") return fallback;
  const candidate = value.trim();
  if(candidate.length>2048)return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\") || /[\u0000-\u001f\u007f]/u.test(candidate)) return fallback;
  try {
    const base = new URL(origin);
    const target = new URL(candidate, base);
    const decoded = decodeURIComponent(target.pathname);
    if (/[\u0000-\u001f\u007f]/u.test(decoded)||/%[0-9a-f]{2}/i.test(decoded)) return fallback;
    if (target.origin !== base.origin || decoded.startsWith("//") || decoded.includes("\\") || /^\/account(?:\.html)?\/?$/i.test(decoded)) return fallback;
    let path = target.pathname;
    if (fallback === "/") {
      if (path === "/index" + ".html") path = "/";
      else if (/^\/(?:3d|add-cars)\/index\.html$/i.test(path)) path = path.slice(0, -10);
      else if (/^\/(?:project-[a-z0-9-]+)\.html$/i.test(path)) path = path.replace(/^\/project-/, "/projects/").slice(0,-5);
      else if (/^\/(?:orders|dashboard|moderator|developer-tools|studio|services(?:-ru|-tg)?|help(?:-ru|-tg)?|brief(?:-ru|-tg)?|status(?:-ru|-tg)?|projects|contact|privacy|terms|company|research(?:-ru|-tg)?|person(?:-ru|-tg)?|portfolio|press|reports|engineering-status|spatial|aura-lab|matter-lab|request-help(?:-ru|-tg)?|add-cars\/demo|posts\/[a-z0-9-]+)\.html$/i.test(path)) path = path.slice(0,-5);
    }
    // Never carry authentication tokens or arbitrary callback parameters into a destination.
    const permitted=new URLSearchParams();
    if(/^\/brief(?:-ru|-tg)?(?:\.html)?$/i.test(path)){
      const values=target.searchParams.getAll("service");
      if(values.length===1&&["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit","other"].includes(values[0]))permitted.set("service",values[0]);
    }
    // Preserve existing ordinary local route parameters, but remove sensitive authentication fields.
    else for(const [key,value] of target.searchParams){if(!/^(?:access_token|refresh_token|provider_token|provider_refresh_token|token|token_hash|code|otp|password|secret|session|error_description|next|redirect_to)$/i.test(key))permitted.append(key,value);}
    const hash=target.hash;
    const safeHash=/^#[a-zA-Z][a-zA-Z0-9_-]{0,100}$/.test(hash)?hash:"";
    const query=permitted.toString();
    return path+(query?"?"+query:"")+safeHash;
  } catch {
    return fallback;
  }
}

export function serializePendingDestination(value, now = Date.now(), origin = "https://veyrost.com") {
  return JSON.stringify({ path: safeNextPath(value, origin), createdAt: now });
}

export function getPendingDestination(rawValue, now = Date.now(), origin = "https://veyrost.com") {
  try {
    const saved = JSON.parse(rawValue || "null");
    if (!saved || typeof saved.path !== "string" || !Number.isFinite(saved.createdAt)) return null;
    if(!Number.isFinite(now))return null;
    const age = now - saved.createdAt;
    if (age < 0 || age > AUTH_PENDING_TTL_MS) return null;
    return safeNextPath(saved.path, origin);
  } catch {
    return null;
  }
}

export function isConfirmedUser(user) {
  if(!user||typeof user!=="object"||Array.isArray(user)||user.is_anonymous===true)return false;
  return [user.email_confirmed_at,user.confirmed_at].some(value=>typeof value==="string"&&value.trim().length>0);
}

export function authErrorKey(error) {
  const code = String(error?.code || error?.error_code || "").toLowerCase();
  const message = String(error?.message || error?.msg || "").toLowerCase();
  const combined = code + " " + message;

  if (/email_not_confirmed|email not confirmed|email confirmation required/u.test(combined)) return "emailNotConfirmed";
  if (/access_denied|user[_ -]?cancelled|user[_ -]?canceled|oauth.{0,20}cancel/u.test(combined)) return "authCancelled";
  if (/provider_disabled|provider_not_enabled|provider.*not enabled|unsupported provider|google.{0,30}(not configured|disabled)/u.test(combined)) return "googleUnavailable";
  if (/code_verifier_not_found|flow_state_not_found|pkce.{0,30}verifier|verifier.{0,30}(missing|not found)/u.test(combined)) return "confirmationSameBrowser";
  if (/otp_expired|otp_disabled|expired.{0,30}(link|token)|invalid.{0,30}(link|token)|link.{0,30}(expired|invalid)/u.test(combined)) return "confirmationExpired";
  if (Number(error?.status) === 429 || /over_request_rate_limit|rate.?limit|too many requests|429/u.test(combined)) return "rateLimited";
  if (/captcha|turnstile/u.test(combined)) return "captchaRequired";
  if (/smtp|sending (confirmation|recovery|email)|email (delivery|sending)|email_not_allowed|email_address_not_authorized/u.test(combined)) return "emailDeliveryFailed";
  if (/invalid_login_credentials|invalid_credentials|invalid credentials|invalid email or password/u.test(combined)) return "invalidCredentials";
  if (/user_already_exists|already registered|user exists/u.test(combined)) return "registrationNotice";
  if (/failed to fetch|network|timeout|timed out|fetch error/u.test(combined)) return "networkError";
  return "sendFailed";
}

export function authRedirectErrorKey(search = "", hash = "") {
  const query = String(search || "").replace(/^\?/u, "");
  const fragment = String(hash || "").replace(/^#/u, "");
  const params = new URLSearchParams([query, fragment].filter(Boolean).join("&"));
  if (!params.has("error") && !params.has("error_code") && !params.has("error_description")) return "";
  return authErrorKey({
    code: params.get("error_code") || params.get("error") || "",
    message: params.get("error_description") || ""
  });
}

// Only a positive runtime setting authorizes showing an OAuth provider.
export function isOAuthProviderEnabled(settings, provider) {
  return typeof provider === "string" && Object.hasOwn(settings?.external ?? {}, provider) && settings.external[provider] === true;
}

// Keep signup and recovery as distinct actions. The generic "email" API type
// also accepts recovery codes and does not emit PASSWORD_RECOVERY.
export function buildEmailCodeVerification(purpose, address, value) {
  const email = normalizeEmail(address);
  const token = typeof value === "string" ? value.trim() : "";
  if (!isValidEmail(email) || !/^[0-9]{8}$/u.test(token)) return null;
  if (purpose !== "signup" && purpose !== "recovery") return null;
  return { email, token, type: purpose };
}

// Treat absent, invalid or inconsistent assurance levels as unavailable, never verified.
export function classifyAssurance(data){
 const current=data?.currentLevel,next=data?.nextLevel;
 if(!["aal1","aal2"].includes(current)||!["aal1","aal2"].includes(next))return "unavailable";
 if(current==="aal2"&&next==="aal1")return "unavailable";
 return next==="aal2"&&current!=="aal2"?"challenge":"verified";
}

// One monotonic deadline for a complete read-only account operation.
export function createAccountReadDeadline({timeoutMs=30000,current=()=>true,errorMessage="Account request unavailable"}={}){
 const fail=()=>{throw Error(errorMessage);};
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000||typeof current!=="function")fail();
 const controller=new AbortController(),expires=performance.now()+timeoutMs;
 const ensure=()=>{if(controller.signal.aborted||performance.now()>=expires||!current())fail();};
 async function run(work){
  ensure();
  let timer,onAbort;
  try{
   const deadline=new Promise((_,reject)=>{
    onAbort=()=>reject(Error(errorMessage));
    controller.signal.addEventListener("abort",onAbort,{once:true});
    if(controller.signal.aborted)onAbort();
    timer=setTimeout(()=>controller.abort(),Math.max(0,Math.ceil(expires-performance.now())));
   });
   const result=await Promise.race([Promise.resolve().then(()=>{ensure();return work(controller.signal);}),deadline]);
   ensure();
   return result;
  }finally{clearTimeout(timer);if(onAbort)controller.signal.removeEventListener("abort",onAbort);}
 }
 return Object.freeze({run,ensure,close:()=>controller.abort()});
}

// Read-only Security Checkup result; never infer device/session count from local state.
export async function accountSecuritySnapshot(client,expectedOwner,{timeoutMs=12000,current=()=>true}={}){
 const budget=createAccountReadDeadline({timeoutMs,current,errorMessage:"Security status unavailable"});
 try{
  const initial=await budget.run(()=>client.auth.getUser());
  const user=initial?.data?.user;
  if(initial?.error||!isConfirmedUser(user)||typeof user.id!=="string"||user.id!==expectedOwner)throw Error("Security status unavailable");
  const result=await budget.run(()=>client.auth.mfa.getAuthenticatorAssuranceLevel());
  const assurance=classifyAssurance(result?.data);
  if(result?.error||assurance==="unavailable")throw Error("Security status unavailable");
  const final=await budget.run(()=>client.auth.getUser());
  if(final?.error||!isConfirmedUser(final?.data?.user)||final.data.user.id!==expectedOwner)throw Error("Security status unavailable");
  return {emailVerified:true,mfaEnabled:result.data.nextLevel==="aal2",mfaVerified:result.data.currentLevel==="aal2",sessionVerified:true};
 }finally{budget.close();}
}

/** Revalidate the same visible account before dispatching a sensitive browser action.
 * Provider authorization remains authoritative; this is a stale-UI defense.
 */
export async function verifyAccountSession(client,{expectedOwner,current,checkAssurance,timeoutMs=12000}){
 const active=()=>typeof expectedOwner==="string"&&expectedOwner.length>0&&typeof current==="function"&&current();
 if(!active()||typeof checkAssurance!=="function")return null;
 const budget=createAccountReadDeadline({timeoutMs,current:active,errorMessage:"Account verification unavailable"});
 const stillActive=()=>{try{budget.ensure();return true;}catch{return false;}};
 const matches=result=>!result?.error&&isConfirmedUser(result?.data?.user)&&result.data.user.id===expectedOwner;
 try{
  const before=await budget.run(()=>client.auth.getUser());
  if(!matches(before))return null;
  if(!await budget.run(()=>checkAssurance(stillActive)))return null;
  const after=await budget.run(()=>client.auth.getUser());
  return stillActive()&&matches(after)?after.data.user:null;
 }catch{return null;}
 finally{budget.close();}
}

export async function verifyAccountAction(client,options){
 return Boolean(await verifyAccountSession(client,options));
}
