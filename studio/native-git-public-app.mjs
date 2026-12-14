import {createGitPublicationStore,createPublicGitReader,validPublicationAction,validPublicGitReport,publicGitNamespace,publicGitSlug} from './native-git-public-store.mjs';
import {createCollaborativeNativeGitStore} from './native-git-collaboration-store.mjs';
import {nativeGitIdentity,GitStoreError} from './native-git-store.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {gitPublicationAction,publicGitReadAction,createPublicNativeGitService,publicGitOrigin,gitPublicHeaders,publicGitErrorCode} from './native-git-public-service.mjs';
import {publicGitClient} from './native-git-public-client.mjs';
const origin='https://studio.veyrost.com';
const headers={...gitPublicHeaders,'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const errorStatus={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:429,UNAVAILABLE:503,INTEGRITY:503,NOT_FOUND:404,SCAN_REJECTED:409,BUSY:503};
const json=(status,value,max=524288)=>{
 const body=JSON.stringify(value);
 return Buffer.byteLength(body)<=max?new Response(body,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}}):new Response(null,{status:503,headers});
};
const blank=status=>new Response(null,{status,headers});
async function parse(request){
 if(request.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))
  throw new GitStoreError('INVALID_ARGUMENTS');
 const body=await readBoundedUtf8Body(request,{maxBytes:8192,deadlineMs:3000});
 if(!body.ok)throw new GitStoreError('INVALID_ARGUMENTS');
 try{return JSON.parse(body.value)}catch{throw new GitStoreError('INVALID_ARGUMENTS')}
}
function hostBudget(){
 let pending=0;
 const bounded=async fn=>{
  if(pending>=6)throw new GitStoreError('UNAVAILABLE');pending++;
  let timer;const task=Promise.resolve().then(fn);
  task.then(()=>{pending--},()=>{pending--});
  try{return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('UNAVAILABLE')),3500)})])}
  finally{clearTimeout(timer)}
 };
 Object.defineProperty(bounded,'pending',{get:()=>pending});return bounded;
}
export function createPublicGitApp({enabled=false,publicEnabled=false,store,nativeStore,reader,verifyBrowserSession,admit,gitOrigin}={}){
 if(enabled!==true)return async()=>blank(503);
 if(typeof publicEnabled!=='boolean'||[store?.run,store?.publish,nativeStore?.get,nativeStore?.list,verifyBrowserSession,admit].some(fn=>typeof fn!=='function')||
  (publicEnabled&&([reader?.lookup,reader?.search,reader?.report].some(fn=>typeof fn!=='function')||!publicGitOrigin(gitOrigin))))
  throw Error('Private publication and separately gated anonymous stores required');
 const host=hostBudget();let busy=0,accepting=true;
 const app=async request=>{
  const url=new URL(request.url),path=url.pathname;
  if(!accepting)return blank(503);
  if(url.origin!==origin||url.hash||request.url.length>2048)return blank(404);
  const privateRoute=path==='/api/git-publication'||path==='/git-publication'||path==='/git-publication.js'||path==='/git-publication.css';
  const publicRoute=path==='/public-repositories'||path.startsWith('/public-repositories/')||
   path==='/api/public-git'||path.startsWith('/api/public-git/')||path==='/public-git.js'||path==='/public-git.css';
  if(!privateRoute&&!publicRoute)return blank(404);
  if(publicRoute&&!publicEnabled)return blank(503);
  if(path.endsWith('.js')||path.endsWith('.css')){
   if(request.method!=='GET'||url.search||!['/git-publication.js','/git-publication.css','/public-git.js','/public-git.css'].includes(path))return blank(404);
   return new Response(path.endsWith('.js')?'('+publicGitClient.toString()+')();':css,{headers:{...headers,'Content-Type':path.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8'}});
  }
  if(path==='/git-publication'){
   if(request.method!=='GET'||url.search)return blank(404);
   return new Response(html(true),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
  }
  if(busy>=2)return blank(503);
  busy++;const deadline=performance.now()+55000,alive=()=>accepting&&!request.signal.aborted&&performance.now()<deadline;
  try{
   if(await host(()=>admit(request,{scope:privateRoute?'git-publication':'public-git'}))!==true)return blank(429);
   if(!alive())return blank(503);
   if(privateRoute){
    if(path!=='/api/git-publication'||url.search||request.method!=='POST'||request.headers.get('origin')!==origin||
     request.headers.has('authorization')||(request.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(request.headers.get('sec-fetch-site'))))return blank(403);
    const identity=nativeGitIdentity(await host(()=>verifyBrowserSession(request.headers.get('cookie'))));if(!identity)return blank(401);
    const data=await parse(request);if(!validPublicationAction(data))return json(400,{error:'INVALID_ARGUMENTS'});
    if(data.action==='publish'&&!publicEnabled)return json(503,{error:'PUBLIC_UNAVAILABLE'});
    const result=await gitPublicationAction({nativeStore,store,session:identity,data,stillAllowed:alive});
    if(!alive()||!nativeGitIdentity(identity))return blank(403);
    if(data.action==='list'){
     const repositories=(await nativeStore.list(identity)).filter(r=>r.permissions?.includes('manage')).map(r=>({repositoryId:r.repositoryId,name:r.name,archived:r.archived}));
     if(!alive()||!nativeGitIdentity(identity))return blank(403);
     return json(200,{...result,repositories,publishingEnabled:publicEnabled,gitOrigin:publicEnabled?gitOrigin:null},131072);
    }
    return json(200,{...result,publishingEnabled:publicEnabled},131072);
   }
   if(request.headers.has('authorization')||request.headers.has('content-encoding'))return blank(400);
   if(path==='/public-repositories'){
    if(request.method!=='GET'||url.search)return blank(404);
    return new Response(html(false),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
   }
   if(path==='/api/public-git'){
    if(request.method!=='GET'||[...url.searchParams.keys()].length!==2||url.searchParams.getAll('query').length!==1||url.searchParams.getAll('after').length!==1)return blank(400);
    return json(200,await reader.search(url.searchParams.get('query'),url.searchParams.get('after'),alive));
   }
   const match=/^\/(api\/public-git|public-repositories)\/([a-z][a-z0-9-]{1,30}[a-z0-9])\/([a-z][a-z0-9-]{1,46}[a-z0-9])(?:\/(workspace|bundle|report))?$/.exec(path);
   if(!match||url.search)return blank(404);
   const [,prefix,namespace,slug,suffix]=match;
   if(!publicGitNamespace(namespace)||!publicGitSlug(slug))return blank(404);
   if(prefix==='public-repositories'){
    if(suffix||request.method!=='GET')return blank(404);
    await publicGitReadAction({reader,namespace,slug,operation:'metadata',stillAllowed:alive});
    return new Response(html(false),{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
   }
   if(!suffix||suffix==='bundle'){
    if(request.method!=='GET')return blank(404);
    const result=await publicGitReadAction({reader,namespace,slug,operation:suffix==='bundle'?'bundle':'metadata',stillAllowed:alive});
    return result instanceof Response?result:json(200,{...result,cloneUrl:gitOrigin+'/public/'+namespace+'/'+slug+'.git'});
   }
   if(request.method!=='POST'||request.headers.get('origin')!==origin||
    (request.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(request.headers.get('sec-fetch-site'))))return blank(403);
   const data=await parse(request);
   if(suffix==='report'){
    if(!validPublicGitReport(data))return blank(400);
    return json(202,await reader.report(namespace,slug,data,alive));
   }
   const result=await publicGitReadAction({reader,namespace,slug,data,operation:'workspace',stillAllowed:alive});
   return result instanceof Response?result:json(200,result);
  }catch(error){const code=publicGitErrorCode(error);return json(errorStatus[code],{error:code})}
  finally{busy--}
 };
 app.stop=()=>{accepting=false};
 Object.defineProperties(app,{activeRequests:{get:()=>busy},pendingHostWork:{get:()=>host.pending}});
 return app;
}
function poolValid(pool,user){
 const p=pool?.options;
 return typeof pool?.connect==='function'&&p?.user===user&&p.database==='veyrost_studio'&&p.ssl?.rejectUnauthorized===true&&
  (typeof p.ssl.ca==='string'||Buffer.isBuffer(p.ssl.ca))&&p.ssl.ca.length>0;
}
export function createStudioPublicGitBackend({enabled=false,publicEnabled=false,nativePool,readerPool,gateway,admit,gitAdmit,gitOrigin,isolatedGit=false}={}){
 if(enabled!==true)return Object.freeze({fetch:async()=>blank(503),gitFetch:async()=>blank(503),stop(){},activeRequests:0,pendingHostWork:0});
 if(!poolValid(nativePool,'studio_git_runtime_backend')||[gateway?.verifyBrowserSession,gateway?.verifyLiveSession,admit].some(fn=>typeof fn!=='function')||
  (publicEnabled&&(readerPool===nativePool||!poolValid(readerPool,'studio_git_public_reader_backend')||!publicGitOrigin(gitOrigin)||isolatedGit!==true||typeof gitAdmit!=='function')))
  throw Error('Verified private/native and separate function-only anonymous pools required');
 const host=hostBudget(),verifyLiveSession=(c,i)=>host(()=>gateway.verifyLiveSession(c,i));
 const nativeStore=createCollaborativeNativeGitStore({pool:nativePool,verifyLiveSession});
 const store=createGitPublicationStore({pool:nativePool,verifyLiveSession});
 const reader=publicEnabled?createPublicGitReader({pool:readerPool}):null;
 const app=createPublicGitApp({enabled:true,publicEnabled,store,nativeStore,reader,verifyBrowserSession:gateway.verifyBrowserSession,admit,gitOrigin});
 const git=createPublicNativeGitService({enabled:publicEnabled,isolated:isolatedGit,origin:gitOrigin,reader,admit:gitAdmit});
 let accepting=true;
 return Object.freeze({store,reader,nativeStore,fetch:app,gitFetch:request=>accepting?git(request):Promise.resolve(blank(503)),
  stop(){accepting=false;app.stop();git.stop?.()},get activeRequests(){return app.activeRequests+(git.activeRequests||0)},
  get pendingHostWork(){return host.pending+app.pendingHostWork+(git.pendingHostWork||0)}});
}
const html=privatePage=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<title>Public Git snapshots · VEYROST Studio</title><link rel="stylesheet" href="'+(privatePage?'/git-publication.css':'/public-git.css')+'"></head><body>'+
 '<header><a href="/">VEYROST Studio</a><label>Language <select id="language" aria-label="Language"><option value="en">English</option><option value="ru">Русский</option><option value="tg">Тоҷикӣ</option></select></label></header>'+
 '<main><h1 id="heading"></h1><p id="scope"></p><p id="status" role="status" aria-live="polite"></p><button type="button" id="refresh">Refresh</button><section id="content"></section></main>'+
 '<script defer src="'+(privatePage?'/git-publication.js':'/public-git.js')+'"></script></body></html>';
const css=':root{color-scheme:light dark;font:16px/1.5 system-ui,sans-serif}body{margin:0}header,main{max-width:64rem;margin:auto;padding:1rem}header{display:flex;align-items:center;justify-content:space-between;gap:1rem}article,fieldset{border:1px solid GrayText;border-radius:.5rem;padding:1rem;margin:1rem 0;min-width:0}h1,h2,h3,p,a,code,li,pre{overflow-wrap:anywhere}label{display:block;margin:.7rem 0}input,textarea,select,button{font:inherit;max-width:100%;min-height:2.75rem;box-sizing:border-box}input,textarea{width:100%;display:block;padding:.5rem}textarea{min-height:6rem}button,select{padding:.45rem .7rem}button{margin:.25rem}pre{white-space:pre-wrap;max-width:100%;overflow:auto;font:14px/1.5 monospace}ul{padding-left:1.5rem}button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid Highlight;outline-offset:3px}#status{min-height:1.5em}@media(max-width:40rem){header,main{padding:.7rem}fieldset,article{padding:.6rem}button{width:100%;margin:.3rem 0}}';
