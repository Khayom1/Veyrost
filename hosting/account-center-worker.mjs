import {boundedSession,AccountPilotSession,isPilotConfigured} from "./account-server-session.mjs";
export {AccountPilotSession};
export {AccountRecoveryLedger} from "./account-recovery-requests.mjs";
export {AccountPrivacyLedger} from "./account-privacy-requests.mjs";
import {sensitivePermissions} from "./portal-security.mjs";
const origin="https://account.veyrost.com";
const assets=new Set(["/assets/account-pilot.mjs","/assets/account-pilot.css","/assets/veyrost-emblem.svg","/assets/veyrost-emblem.png"]);
const publicLinks=new Map([["/index.html","/"],["/orders.html","/orders"],["/orders","/orders"],["/privacy.html","/privacy"],["/privacy","/privacy"],["/terms","/terms"],["/terms.html","/terms"]]);
const headers=()=>new Headers({"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Permissions-Policy":sensitivePermissions,"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
export default {async fetch(request,env){
 const url=new URL(request.url),h=headers();
 const reply=(status,body=null)=>new Response(request.method==="HEAD"?null:body,{status,headers:h});
 // Do not expose the existing production browser SDK or login page on the candidate origin.
 if(url.origin!==origin||env.ACCOUNT_ISOLATED_TEST!=="true"||!isPilotConfigured(env)||!/^[a-zA-Z0-9_-]{10,100}$/.test(env.ACCOUNT_TEST_TURNSTILE_SITE_KEY||""))return reply(404);
 if(url.pathname.startsWith("/api/session"))return boundedSession(request,env);
 if(!["GET","HEAD"].includes(request.method)){h.set("Allow","GET, HEAD");return reply(405);}
 const path=url.pathname;
 if(path==="/"){h.set("Location",origin+"/account");return reply(302);}
 if(publicLinks.has(path)){h.set("Location","https://veyrost.com"+publicLinks.get(path));return reply(302);}
 const account=path==="/account"||path==="/account.html";
 if(!account&&!assets.has(path))return reply(404);
 const target=new URL(account?"/account.html":path,origin);
 const asset=await env.ASSETS.fetch(new Request(target,{method:request.method}));
 if(asset.status!==200)return reply(asset.status);
 h.set("Content-Type",asset.headers.get("Content-Type")||"application/octet-stream");
 if(account&&request.method==="GET"){
   const html=await asset.text();
   if(!html.includes('data-sitekey="ACCOUNT_TEST_SITEKEY"'))return reply(503);
   const page=html.replace('data-oauth="false"','data-oauth="'+String(env.ACCOUNT_TEST_OAUTH==="true"&&!!env.ACCOUNT_TEST_TURNSTILE_SECRET)+'"')
      .replace('data-recovery-requests="false"','data-recovery-requests="'+(env.ACCOUNT_TEST_RECOVERY_REQUESTS==="true"&&env.ACCOUNT_TEST_EMAIL_OPS==="true"&&env.ACCOUNT_TEST_TURNSTILE_SECRET&&env.ACCOUNT_RECOVERY?"true":"false")+'"').replace('data-privacy="false"','data-privacy="'+String(env.ACCOUNT_TEST_PRIVACY==="true"&&!!env.ACCOUNT_PRIVACY)+'"')
     .replace('data-totp="false"','data-totp="'+String(env.ACCOUNT_TEST_MFA==="true")+'"')
     .replace('data-sso="false"','data-sso="'+String(env.ACCOUNT_TEST_SSO==="true")+'"').replace('data-sitekey="ACCOUNT_TEST_SITEKEY"','data-sitekey="'+env.ACCOUNT_TEST_TURNSTILE_SITE_KEY+'"').replace('data-email-ops="false"','data-email-ops="'+String(env.ACCOUNT_TEST_EMAIL_OPS==="true"&&env.ACCOUNT_TEST_BREACH_SCREEN==="true")+'"');
   h.set("Content-Security-Policy","default-src 'none'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
   return reply(200,page);
 }
 return reply(200,asset.body);
}};
