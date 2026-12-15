import {createProfileStore,validProfileAction,validPublicProfileAction,validPublicProfileResult,profileUsername} from './profile-store.mjs';
import {collaborationIdentity} from './collaboration-store.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {profileClient} from './profile-client.mjs';
const headers=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const statuses={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:429,UNAVAILABLE:503,INTEGRITY:503};
const json=(status,value)=>{
 const body=JSON.stringify(value);
 return new TextEncoder().encode(body).length<=65536?
  new Response(body,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}}):new Response(null,{status:503,headers});
};
async function bounded(fn,ms=3500){
 let timer;try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('unavailable')),ms)})])}
 finally{clearTimeout(timer)}
}
export function createProfileApp({enabled=false,publicEnabled=false,store,verifyBrowserSession,admit,origin='https://studio.veyrost.com'}={}){
 if(enabled&&(typeof store?.run!=='function'||typeof store?.publicRead!=='function'||typeof verifyBrowserSession!=='function'||
  typeof admit!=='function'||new URL(origin).origin!==origin||!origin.startsWith('https://')))throw Error('Private profile admission required');
 return async request=>{
  if(enabled!==true)return new Response(null,{status:503,headers});
  const url=new URL(request.url),path=url.pathname;
  if(url.origin!==origin||request.url.length>2048)return new Response(null,{status:404,headers});
  if(path==='/profile.js'||path==='/profile.css'){
   if(request.method!=='GET'||url.search)return new Response(null,{status:404,headers});
   return new Response(path.endsWith('.js')?'('+profileClient.toString()+')();':css,{headers:{...headers,'Content-Type':path.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8'}});
  }
  if(path==='/profile'){
   if(request.method!=='GET'||url.search)return new Response(null,{status:404,headers});
   return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
  }
  try{
   if(path==='/api/profile'){
    if(url.search||request.method!=='POST'||request.headers.get('origin')!==origin||request.headers.has('authorization')||
     (request.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(request.headers.get('sec-fetch-site'))))return json(403,{error:'ACCESS_DENIED'});
    if(request.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return json(400,{error:'INVALID_ARGUMENTS'});
    if(await bounded(()=>admit(request,{scope:'private-profile'}))!==true)return json(429,{error:'CAPACITY'});
    const identity=collaborationIdentity(await bounded(()=>verifyBrowserSession(request.headers.get('cookie'))));
    if(!identity)return json(401,{error:'ACCESS_DENIED'});
    const input=await readBoundedUtf8Body(request,{maxBytes:8192,deadlineMs:3000});
    if(!input.ok)return json(input.status,{error:input.code});
    let value;try{value=JSON.parse(input.value)}catch{return json(400,{error:'INVALID_ARGUMENTS'})}
    if(!validProfileAction(value))return json(400,{error:'INVALID_ARGUMENTS'});
    if(value.action==='publish'&&publicEnabled!==true)return json(503,{error:'PUBLIC_UNAVAILABLE'});
    const expires=Date.now()+8000;
    const allowed=()=>!request.signal.aborted&&Date.now()<expires&&!!collaborationIdentity(identity);
    if(!allowed())return json(403,{error:'ACCESS_DENIED'});
    const result=await bounded(()=>store.run(identity,value,allowed),8000);
    // A committed store command can settle after cancellation or identity expiry.
    // Recheck at the response boundary before serializing private draft or audit data.
    if(!allowed())return json(403,{error:'ACCESS_DENIED'});
    return json(200,{...result,publishingEnabled:publicEnabled===true});
   }
   const api=path==='/api/developers'||path.startsWith('/api/developers/');
   const page=path==='/developers'||path.startsWith('/developers/');
   if(!api&&!page)return new Response(null,{status:404,headers});
   if(publicEnabled!==true)return new Response(null,{status:503,headers});
   if(request.method!=='GET'||request.headers.has('authorization')||request.headers.has('content-encoding'))return json(400,{error:'INVALID_ARGUMENTS'});
   let value;
   const directory=path==='/developers'||path==='/api/developers';
   if(directory){
    if(page&&url.search)return new Response(null,{status:404,headers});
    if(api){
     if([...url.searchParams.keys()].length!==2||url.searchParams.getAll('query').length!==1||url.searchParams.getAll('after').length!==1)return json(400,{error:'INVALID_ARGUMENTS'});
     value={action:'search',query:url.searchParams.get('query'),after:url.searchParams.get('after')};
    }
   }else{
    const username=path.slice((api?'/api/developers/':'/developers/').length);
    if(url.search||!profileUsername(username))return json(404,{error:'NOT_FOUND'});
    value={action:'lookup',username};
   }
   if(await bounded(()=>admit(request,{scope:'public-profile'}))!==true)return json(429,{error:'CAPACITY'});
   if(page&&directory)return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
   if(!validPublicProfileAction(value))return json(400,{error:'INVALID_ARGUMENTS'});
   const expires=Date.now()+8000;
   const result=await bounded(()=>store.publicRead(value,()=>!request.signal.aborted&&Date.now()<expires),8000);
   if(!validPublicProfileResult(result,value.action))return json(503,{error:'INTEGRITY'});
   if(value.action==='lookup'&&!result.profile)return json(404,{error:'NOT_FOUND'});
   return page?new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}}):json(200,result);
  }catch(error){const code=Object.hasOwn(statuses,error?.code)?error.code:'UNAVAILABLE';return json(statuses[code],{error:code})}
 };
}
export function createStudioProfileBackend({enabled=false,publicEnabled=false,pool,gateway,admit,origin}={}){
 if(enabled!==true)return Object.freeze({fetch:createProfileApp()});
 if(typeof gateway?.verifyBrowserSession!=='function'||typeof gateway?.verifyLiveSession!=='function')throw Error('Account gateway required');
 const store=createProfileStore({pool,verifyLiveSession:gateway.verifyLiveSession});
 return Object.freeze({store,fetch:createProfileApp({enabled:true,publicEnabled,store,verifyBrowserSession:gateway.verifyBrowserSession,admit,origin})});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>Developer profiles · VEYROST Studio</title><link rel="stylesheet" href="/profile.css"></head><body><header>'+
 '<a href="/">VEYROST Studio</a><label>Language <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="heading"></h1><p id="scope"></p><p id="status" role="status" aria-live="polite"></p><button id="refresh" type="button">Refresh</button>'+
 '<section id="content"></section></main><script src="/profile.js" defer></script></body></html>';
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:54rem;margin:auto;padding:1rem}header{display:flex;align-items:center;justify-content:space-between;gap:1rem}h1,h2,h3,p,li,a,pre{overflow-wrap:anywhere}fieldset,article{min-width:0;border:1px solid GrayText;border-radius:.5rem;padding:1rem;margin:1rem 0}label{display:block;margin:.7rem 0}input,textarea,button,select{font:inherit;box-sizing:border-box;max-width:100%;min-height:2.75rem}input,textarea{display:block;width:100%;padding:.5rem}textarea{min-height:8rem}button,select{padding:.45rem .7rem}button{margin:.3rem}pre{white-space:pre-wrap;font:inherit}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid Highlight;outline-offset:3px}#status{min-height:1.5em}@media(max-width:40rem){header,main{padding:.7rem}fieldset,article{padding:.65rem}button{margin:.3rem 0;width:100%}}';
