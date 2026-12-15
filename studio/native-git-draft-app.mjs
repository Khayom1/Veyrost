import {GitStoreError,nativeGitIdentity} from './native-git-store.mjs';
import {createCollaborativeNativeGitStore} from './native-git-collaboration-store.mjs';
import {createNativeGitDraftStore} from './native-git-draft-store.mjs';
import {createNativeGitBranchStore} from './native-git-branch-store.mjs';
import {nativeGitDraftAction} from './native-git-draft-action.mjs';
import {draftLimits} from './native-git-draft-policy.mjs';
import {draftClient} from './native-git-draft-client.mjs';
const origin='https://studio.veyrost.com';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
const statuses={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:413,BUSY:429,UNAVAILABLE:503,INTEGRITY:503,ARCHIVED:403,
 BRANCH_PROTECTED:409,BRANCH_UNMERGED:409,BRANCH_DRAFT_BLOCKED:409,BRANCH_REVIEW_BLOCKED:409,
 BRANCH_NAME_TAKEN:409,BRANCH_RECEIPT_INVALID:409};
function answer(value,status=200){
 const body=JSON.stringify(value);
 if(Buffer.byteLength(body)>draftLimits.responseBytes)return new Response(null,{status:503,headers});
 return new Response(body,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
}
async function body(request){
 const reader=request.body?.getReader();if(!reader)throw new GitStoreError('INVALID_ARGUMENTS');
 let size=0,timer;const chunks=[];
 try{
  return await Promise.race([(async()=>{
   while(true){const row=await reader.read();if(row.done)break;
    if((size+=row.value.byteLength)>draftLimits.requestBytes)throw new GitStoreError('CAPACITY');chunks.push(row.value);}
   try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}
   catch{throw new GitStoreError('INVALID_ARGUMENTS')}
  })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('INVALID_ARGUMENTS')),5000);})]);
 }finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
}
// Private Node/Linux factory. Host configuration must establish actual process,
// network, ingress and free-tier limits before enabling this optional route.
export function createNativeGitDraftBackend({enabled=false,isolated=false,branchLifecycle=false,pool,gateway,admit}={}){
 if(enabled!==true)return Object.freeze({fetch:async()=>answer({error:'UNAVAILABLE'},503)});
 if(typeof branchLifecycle!=='boolean'||isolated!==true||typeof admit!=='function'||typeof gateway?.verifyBrowserSession!=='function'||typeof gateway?.verifyLiveSession!=='function')
  throw Error('Isolated private Git and Account gateway required');
 let pendingHostWork=0,active=0,accepting=true;
 function bounded(work){
  if(pendingHostWork>=4)return Promise.reject(new GitStoreError('UNAVAILABLE'));
  pendingHostWork++;const task=Promise.resolve().then(work);
  task.then(()=>{pendingHostWork--;},()=>{pendingHostWork--;});
  let timer;return Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('UNAVAILABLE')),3500);})])
   .finally(()=>clearTimeout(timer));
 }
 const verifyLiveSession=(c,identity)=>bounded(()=>gateway.verifyLiveSession(c,identity));
 const nativeStore=createCollaborativeNativeGitStore({pool,verifyLiveSession});
 const store=createNativeGitDraftStore({pool,verifyLiveSession});
 const branchStore=branchLifecycle===true?createNativeGitBranchStore({pool,verifyLiveSession}):null;
 async function fetch(request){
  if(!accepting)return answer({error:'UNAVAILABLE'},503);
  const url=new URL(request.url),path=url.pathname;
  if(url.origin!==origin||url.search||url.hash||request.url.length>2048)return answer({error:'NOT_FOUND'},404);
  if(request.method==='GET'){
   const asset=path==='/git-editor'?[html,'text/html; charset=utf-8']:
    path==='/native-draft.js'?['('+draftClient.toString()+')();','text/javascript; charset=utf-8']:
    path==='/native-draft.css'?[css,'text/css; charset=utf-8']:null;
   if(asset)return new Response(asset[0],{headers:{...headers,'Content-Type':asset[1]}});
  }
  if(path!=='/api/native-draft'||request.method!=='POST')return answer({error:'NOT_FOUND'},404);
  if(request.headers.get('origin')!==origin||request.headers.has('authorization')||
   request.headers.get('content-type')!=='application/json'||request.headers.get('sec-fetch-site')==='cross-site')return answer({error:'ACCESS_DENIED'},403);
  if(active>=2)return answer({error:'BUSY'},429);
  active++;
  try{
   if(await bounded(()=>admit(request,'native-draft'))!==true)return answer({error:'BUSY'},429);
   const session=await bounded(()=>gateway.verifyBrowserSession(request.headers.get('cookie')));
   if(!nativeGitIdentity(session))return answer({error:'AUTHENTICATION_REQUIRED'},401);
   const data=await body(request),deadline=performance.now()+45000;
   const stillAllowed=()=>!request.signal.aborted&&performance.now()<deadline;
   const result=await nativeGitDraftAction({store,nativeStore,branchStore,session,data,stillAllowed});
   if(!stillAllowed())throw new GitStoreError('ACCESS_DENIED');
   return answer(result);
  }catch(error){
   let code='UNAVAILABLE';
   try{const supplied=error?.code;if(typeof supplied==='string'&&Object.hasOwn(statuses,supplied))code=supplied;}catch{}
   return answer({error:code},statuses[code]);
  }
  finally{active--;}
 }
 return Object.freeze({fetch,stop(){accepting=false;},get activeRequests(){return active;},get pendingHostWork(){return pendingHostWork;}});
}
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>VEYROST Studio — Git editor</title><link rel="stylesheet" href="/native-draft.css"></head><body>'+
 '<header><a href="/">VEYROST Studio</a><label>Language <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="title">Canonical Git editor</h1><p id="intro"></p><p id="status" role="status" aria-live="polite"></p>'+
 '<section id="choices"></section><section id="work" hidden></section></main><script src="/native-draft.js" defer></script></body></html>';
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:80rem;margin:auto;padding:1rem}'+
 'header{display:flex;justify-content:space-between;gap:1rem;align-items:center}button,input,select,textarea{font:inherit;max-width:100%;box-sizing:border-box}'+
 'button,input,select{min-height:2.75rem;padding:.4rem .6rem}button{cursor:pointer}button:disabled{cursor:default;opacity:.6}'+
 'label{display:flex;flex-direction:column;gap:.25rem}fieldset{min-width:0;border:1px solid GrayText;border-radius:.5rem;padding:.8rem;margin:.8rem 0}'+
 '.row{display:flex;flex-wrap:wrap;gap:.6rem;align-items:end}.row>*{max-width:100%}.grid{display:grid;grid-template-columns:minmax(13rem,1fr) minmax(0,3fr);gap:1rem}'+
 '.files{max-height:28rem;overflow:auto}.files button{display:block;width:100%;text-align:start;overflow-wrap:anywhere}'+
 'textarea{display:block;width:100%;min-height:24rem;font:14px/1.6 ui-monospace,monospace;tab-size:2;resize:vertical}'+
 'pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:30rem;overflow:auto;padding:.75rem;background:Canvas;border:1px solid GrayText}'+
 'h1,h2,h3,p,li,code{overflow-wrap:anywhere}ul{padding-inline-start:1.2rem}.change{border:1px solid GrayText;border-radius:.4rem;padding:.7rem;margin:.5rem 0}'+
 '#status{min-height:1.5em}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid Highlight;outline-offset:2px}'+
 '@media(max-width:45rem){.grid{grid-template-columns:1fr}header{flex-wrap:wrap}.row>label{width:100%}}';
