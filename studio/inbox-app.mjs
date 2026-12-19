import {createInboxStore,validInboxAction,createInboxControl,isInboxControl,inboxErrorCode} from './inbox-store.mjs';
import {collaborationIdentity} from './collaboration-store.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {inboxClient} from './inbox-client.mjs';
const headers=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const status={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:429,UNAVAILABLE:503,INTEGRITY:503};
const json=(code,value)=>{
 const body=JSON.stringify(value);
 if(new TextEncoder().encode(body).length>65536)return new Response(null,{status:503,headers});
 return new Response(body,{status:code,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
};
export function createInboxApp({enabled=false,store,verifyBrowserSession,admit,origin='https://studio.veyrost.com',control=createInboxControl()}={}){
 if(!isInboxControl(control))throw Error('Private retained admission budget required');
 if(enabled===true&&(typeof store?.run!=='function'||typeof verifyBrowserSession!=='function'||typeof admit!=='function'||
  new URL(origin).origin!==origin||!origin.startsWith('https://')))throw Error('Private collaboration admission required');
 return async request=>{
  if(enabled!==true||!control.allowed())return new Response(null,{status:503,headers});
  const url=new URL(request.url);
  if(url.origin!==origin||url.search||request.url.length>2048)return new Response(null,{status:404,headers});
  if(url.pathname==='/api/inbox'){
   if(request.method!=='POST'||request.headers.get('origin')!==origin||request.headers.has('authorization')||
    (request.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(request.headers.get('sec-fetch-site'))))return json(403,{error:'ACCESS_DENIED'});
   if(request.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return json(400,{error:'INVALID_ARGUMENTS'});
   let release;
   try{
    if(request.signal.aborted)return json(403,{error:'ACCESS_DENIED'});
    release=control.enter();
    const admitted=await control.work(()=>request.signal.aborted?false:admit(request),3500);
    if(!control.allowed())return json(503,{error:'UNAVAILABLE'});
    if(request.signal.aborted)return json(403,{error:'ACCESS_DENIED'});
    if(admitted!==true)return json(429,{error:'CAPACITY'});
    const identity=collaborationIdentity(await control.work(()=>request.signal.aborted?null:verifyBrowserSession(request.headers.get('cookie')),3500));
    if(!control.allowed())return json(503,{error:'UNAVAILABLE'});
    if(request.signal.aborted)return json(403,{error:'ACCESS_DENIED'});
    if(!identity)return json(401,{error:'ACCESS_DENIED'});
    const body=await readBoundedUtf8Body(request,{maxBytes:2048,deadlineMs:3000});
    if(!body.ok)return json(body.status,{error:body.code});
    let value;try{value=JSON.parse(body.value)}catch{return json(400,{error:'INVALID_ARGUMENTS'})}
    if(!validInboxAction(value))return json(400,{error:'INVALID_ARGUMENTS'});
    if(!control.allowed())return json(503,{error:'UNAVAILABLE'});
    // Reading a bounded body is asynchronous; do not start persistence under an expired identity.
    if(request.signal.aborted||!collaborationIdentity(identity))return json(403,{error:'ACCESS_DENIED'});
    const expires=Date.now()+8000;let timer;
    try{return await Promise.race([
     store.run(identity,value,()=>control.allowed()&&!request.signal.aborted&&Date.now()<expires).then(result=>{
      // The store can settle after the final transaction proof, a stop, or a
      // cancelled request. Do not serialize private data after admission ends.
      if(!control.allowed()||Date.now()>=expires)return json(503,{error:'UNAVAILABLE'});
      if(request.signal.aborted||!collaborationIdentity(identity))return json(403,{error:'ACCESS_DENIED'});
      if(result?.subjectId!==identity.ownerId)return json(503,{error:'INTEGRITY'});
      return json(200,result);
     }),
     new Promise(resolve=>{timer=setTimeout(()=>resolve(json(503,{error:'UNAVAILABLE'})),8000)})
    ]);}finally{clearTimeout(timer)}
   }catch(error){const raw=inboxErrorCode(error),code=raw&&Object.hasOwn(status,raw)?raw:'UNAVAILABLE';return json(status[code],{error:code})}
   finally{release?.()}
  }
  if(request.method!=='GET'||!['/inbox','/inbox.js','/inbox.css'].includes(url.pathname))return new Response(null,{status:404,headers});
  if(url.pathname==='/inbox.js')return new Response('('+inboxClient.toString()+')();',{headers:{...headers,'Content-Type':'text/javascript; charset=utf-8'}});
  if(url.pathname==='/inbox.css')return new Response(css,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
  return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
 };
}
// Mount these four exact paths on the private Node host. This factory has no
// fallback router and does not mount itself or provision a runtime.
export function createStudioInboxBackend({enabled=false,pool,gateway,admit,origin}={}){
 const control=createInboxControl();
 if(enabled!==true)return Object.freeze({fetch:createInboxApp({control}),stop:()=>control.stop(),
  get activeRequests(){return control.activeRequests},get pendingHostWork(){return control.pendingHostWork},get activeStoreCommands(){return 0}});
 if(typeof gateway?.verifyLiveSession!=='function'||typeof gateway?.verifyBrowserSession!=='function')throw Error('Account-bound Studio gateway required');
 const store=createInboxStore({pool,verifyLiveSession:gateway.verifyLiveSession,control});
 return Object.freeze({store,fetch:createInboxApp({enabled:true,store,verifyBrowserSession:gateway.verifyBrowserSession,admit,origin,control}),
  stop:()=>control.stop(),get activeRequests(){return control.activeRequests},get pendingHostWork(){return control.pendingHostWork},
  get activeStoreCommands(){return store.activeCommands}});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Activity inbox · VEYROST Studio</title><link rel="stylesheet" href="/inbox.css"></head><body>'+
 '<header><a href="/">VEYROST Studio</a><label>Language <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="heading">Private activity inbox</h1><p id="description"></p><p id="status" role="status" aria-live="polite"></p><button id="refresh" type="button">Refresh</button>'+
 '<section id="organizations" aria-label="Organization"></section><section id="filters" aria-label="Filters"></section><p id="summary"></p>'+
 '<section id="items" aria-label="Activity"></section><nav id="pagination" aria-label="Activity pages"></nav><p id="limits"></p></main><script src="/inbox.js" defer></script></body></html>';
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:60rem;margin:auto;padding:1rem}'+
 'header{display:flex;justify-content:space-between;align-items:center;gap:1rem}h1,h2,h3,p,li{overflow-wrap:anywhere}section,fieldset,article{min-width:0}'+
 'fieldset,article{border:1px solid GrayText;border-radius:.5rem;margin:1rem 0;padding:1rem}label{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem;margin:.5rem 0}'+
 'button,input,select{font:inherit;box-sizing:border-box;max-width:100%;min-height:2.75rem}input{min-width:0;flex:1}button{padding:.5rem .8rem;margin:.25rem;cursor:pointer}'+
 'input,select{padding:.4rem}button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid Highlight;outline-offset:3px}'+
 '#status{min-height:1.5em}.metadata{font-size:.9rem}.read{border-style:dashed}nav{display:flex;flex-wrap:wrap;gap:.5rem}'+
 '@media(max-width:40rem){header,main{padding:.7rem}fieldset,article{padding:.65rem}label{display:block}label input,label select{display:block;width:100%}button{margin:.3rem 0;width:100%}}';
