import {GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {readNativeGitBody} from './native-git-service.mjs';
import {createNativeGitImportStore} from './native-git-import-store.mjs';
import {decodeNativeImport,nativeGitImportAction,importLimits} from './native-git-import.mjs';
import {nativeImportClient} from './native-git-import-client.mjs';
const origin='https://studio.veyrost.com';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
const statuses={ACCESS_DENIED:403,AUTHENTICATION_REQUIRED:401,INVALID_ARGUMENTS:400,INVALID_BUNDLE:400,UNSUPPORTED_BUNDLE:400,
 CONFLICT:409,ACCOUNT_CHANGED:409,CAPACITY:413,BUSY:429,UNAVAILABLE:503,INTEGRITY:503};
function answer(value,status=200){
 const body=JSON.stringify(value);
 return Buffer.byteLength(body)>importLimits.response?new Response(null,{status:503,headers}):
  new Response(body,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
}
function code(error){try{const v=error?.code;return typeof v==='string'&&Object.hasOwn(statuses,v)?v:'UNAVAILABLE'}catch{return 'UNAVAILABLE'}}
export function createNativeGitImportBackend({enabled=false,isolated=false,pool,gateway,admit}={}){
 if(enabled!==true)return Object.freeze({fetch:async()=>answer({error:'UNAVAILABLE'},503),stop(){},activeRequests:0,pendingHostWork:0});
 if(isolated!==true||typeof admit!=='function'||typeof gateway?.verifyBrowserSession!=='function'||typeof gateway?.verifyLiveSession!=='function')
  throw Error('Isolated private Git and Account gateway required');
 let pendingHostWork=0,active=0,accepting=true;
 function bounded(work){
  if(pendingHostWork>=4)return Promise.reject(new GitStoreError('UNAVAILABLE'));
  pendingHostWork++;const task=Promise.resolve().then(work);
  task.then(()=>{pendingHostWork--;},()=>{pendingHostWork--;});
  let timer;return Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('UNAVAILABLE')),3500);})])
   .finally(()=>clearTimeout(timer));
 }
 const store=createNativeGitImportStore({pool,verifyLiveSession:(c,i)=>bounded(()=>gateway.verifyLiveSession(c,i))});
 async function fetch(request){
  if(!accepting)return answer({error:'UNAVAILABLE'},503);
  const url=new URL(request.url);
  if(url.origin!==origin||url.search||url.hash||request.url.length>1024)return answer({error:'NOT_FOUND'},404);
  if(request.method==='GET'){
   const asset=url.pathname==='/git-import'?[html,'text/html; charset=utf-8']:
    url.pathname==='/native-import.js'?['('+nativeImportClient.toString()+')();','text/javascript; charset=utf-8']:
    url.pathname==='/native-import.css'?[css,'text/css; charset=utf-8']:null;
   if(asset)return new Response(asset[0],{headers:{...headers,'Content-Type':asset[1]}});
  }
  if(url.pathname!=='/api/native-import'||request.method!=='POST')return answer({error:'NOT_FOUND'},404);
  if(request.headers.get('origin')!==origin||request.headers.has('authorization')||request.headers.has('content-encoding')||
   request.headers.get('content-type')!=='application/vnd.veyrost.git-import'||
   (request.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(request.headers.get('sec-fetch-site'))))
   return answer({error:'ACCESS_DENIED'},403);
  if(active>=2)return answer({error:'BUSY'},429);
  active++;const deadline=performance.now()+60000,alive=()=>accepting&&!request.signal.aborted&&performance.now()<deadline;
  try{
   if(await bounded(()=>admit(request,'native-import'))!==true)return answer({error:'BUSY'},429);
   const session=await bounded(()=>gateway.verifyBrowserSession(request.headers.get('cookie')));
   if(!alive()||!nativeGitIdentity(session))return answer({error:'AUTHENTICATION_REQUIRED'},401);
   let bytes;
   try{
    bytes=await readNativeGitBody(request,importLimits.request,5000);
    const declared=request.headers.get('content-length');
    if(declared!==null&&Number(declared)!==bytes.length)throw Error('Length mismatch');
   }catch{throw new GitStoreError('INVALID_ARGUMENTS')}
   const {data,bundle}=decodeNativeImport(bytes);
   if(!alive())throw new GitStoreError('ACCESS_DENIED');
   const result=await nativeGitImportAction({store,session,data,bundle:data.action==='list'?null:bundle,stillAllowed:alive});
   if(!alive())throw new GitStoreError('ACCESS_DENIED');
   return answer(result);
  }catch(error){const value=code(error);return answer({error:value},statuses[value]);}
  finally{active--;}
 }
 return Object.freeze({fetch,stop(){accepting=false;},get activeRequests(){return active;},get pendingHostWork(){return pendingHostWork;}});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>VEYROST Studio — Private Git import</title><link rel="stylesheet" href="/native-import.css"></head><body>'+
 '<header><a href="/">VEYROST Studio</a><label>Language <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="title"></h1><p id="intro"></p><p id="limits"></p><p id="status" role="status" aria-live="polite"></p>'+
 '<section id="upload"></section><section id="candidate"></section><section id="receipts"></section></main><script src="/native-import.js" defer></script></body></html>';
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:64rem;margin:auto;padding:1rem}'+
 'header{display:flex;justify-content:space-between;gap:1rem;align-items:center}button,input,select{font:inherit;max-width:100%;box-sizing:border-box;min-height:2.75rem;padding:.4rem .6rem}'+
 'button{cursor:pointer;margin:.4rem .4rem .4rem 0}button:disabled{cursor:default;opacity:.6}label{display:block;margin:.6rem 0}input{display:block;width:100%}'+
 'fieldset,article{min-width:0;border:1px solid GrayText;border-radius:.5rem;padding:.8rem;margin:.8rem 0}'+
 'pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:24rem;overflow:auto}h1,h2,h3,p,li,a,code{overflow-wrap:anywhere}ul{padding-inline-start:1.2rem}#status{min-height:1.5em}'+
 'button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid Highlight;outline-offset:2px}'+
 '@media(max-width:40rem){header{flex-wrap:wrap}button{width:100%}}';
