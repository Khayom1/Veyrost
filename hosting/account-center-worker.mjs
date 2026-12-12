import {handleAccountSession,AccountPilotSession} from "./account-server-session.mjs";
export {AccountPilotSession};
import {documentPolicy,sensitivePermissions} from "./portal-security.mjs";
const origin="https://accounts.veyrost.com";
const assets=new Set(["/assets/veyrost-account.css","/assets/veyrost-corporate.css","/assets/veyrost-brand.css","/assets/veyrost-emblem.png","/assets/veyrost-emblem.svg","/assets/veyrost-logo.png","/assets/veyrost-account-flow.mjs","/assets/veyrost-auth-client.mjs"]);
const publicLinks=new Map([["/index.html","/"],["/orders.html","/orders"],["/orders","/orders"],["/privacy.html","/privacy"],["/privacy","/privacy"],["/terms","/terms"],["/terms.html","/terms"]]);
const headers=()=>new Headers({"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Permissions-Policy":sensitivePermissions,"Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"});
export default {async fetch(request,env){
 const url=new URL(request.url),h=headers();
 const reply=(status,body=null)=>new Response(request.method==="HEAD"?null:body,{status,headers:h});
 // The transitional browser-storage candidate is disabled outside isolated testing.
 if(url.origin!==origin||env.ACCOUNT_ISOLATED_TEST!=="true")return reply(404);
 if(url.pathname.startsWith("/api/session"))return handleAccountSession(request,env);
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
   const page=html.replace('rel="canonical" href="https://veyrost.com/account"','rel="canonical" href="'+origin+'/account"').replace('class="brand" href="/"','class="brand" href="https://veyrost.com/"');
   h.set("Content-Security-Policy",(await documentPolicy(page)).replace("frame-ancestors 'self'","frame-ancestors 'none'"));
   return reply(200,page);
 }
 return reply(200,asset.body);
}};
