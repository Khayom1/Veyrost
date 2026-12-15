import {GitStoreError,nativeGitIdentity,gitUuid} from './native-git-store.mjs';
import {readNativeGitBody} from './native-git-service.mjs';
import {createChangeLinksStore} from './change-links-store.mjs';
import {changeLinksAction} from './change-links-action.mjs';
import {decodeChangeLinksRequest,changeLinksLimits} from './change-links-policy.mjs';

const origin='https://studio.veyrost.com';
const headers=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
const statuses=Object.freeze({INVALID_ARGUMENTS:400,AUTHENTICATION_REQUIRED:401,ACCESS_DENIED:403,CONFLICT:409,CAPACITY:413,
 BUSY:429,UNAVAILABLE:503,INTEGRITY:503});
function answer(value,status=200){
 const body=JSON.stringify(value);
 if(Buffer.byteLength(body)>changeLinksLimits.responseBytes)return answer({error:'CAPACITY'},413);
 return new Response(body,{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
}
function errorCode(error){try{return Object.hasOwn(statuses,error?.code)?error.code:'UNAVAILABLE'}catch{return 'UNAVAILABLE'}}
function restrictedPool(pool){
 const p=pool?.options;
 return typeof pool?.connect==='function'&&p?.user==='studio_git_runtime_backend'&&p.database==='veyrost_studio'&&
  Number.isSafeInteger(p.max)&&p.max>=1&&p.max<=2&&Number.isSafeInteger(p.connectionTimeoutMillis)&&p.connectionTimeoutMillis>=1&&p.connectionTimeoutMillis<=5000&&
  Number.isSafeInteger(p.query_timeout)&&p.query_timeout>=1&&p.query_timeout<=6500&&p.ssl?.rejectUnauthorized===true&&
  (typeof p.ssl.ca==='string'||Buffer.isBuffer(p.ssl.ca))&&p.ssl.ca.length>0;
}
// This factory adds one private API. It creates no listener, login or browser asset.
export function createStudioChangeLinksBackend({enabled=false,isolated=false,pool,gateway,admit}={}){
 if(typeof enabled!=='boolean')throw Error('Literal change-links feature flag required');
 if(!enabled)return Object.freeze({fetch:async()=>answer({error:'NOT_FOUND'},404),stop(){},activeRequests:0,pendingHostWork:0});
 if(isolated!==true||!restrictedPool(pool)||typeof gateway?.verifyBrowserSession!=='function'||
  typeof gateway?.verifyLiveSession!=='function'||typeof admit!=='function')throw Error('Isolated native pool and verified Account gateway required');
 let accepting=true,active=0,pendingHostWork=0;
 function bounded(work){
  if(pendingHostWork>=4)return Promise.reject(new GitStoreError('UNAVAILABLE'));
  pendingHostWork++;
  const task=Promise.resolve().then(work);
  task.then(()=>{pendingHostWork--;},()=>{pendingHostWork--;});
  let timer;
  return Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('UNAVAILABLE')),3500)})])
   .finally(()=>clearTimeout(timer));
 }
 const store=createChangeLinksStore({pool,verifyLiveSession:(c,identity)=>bounded(()=>gateway.verifyLiveSession(c,identity))});
 async function fetch(request){
  if(!accepting)return answer({error:'UNAVAILABLE'},503);
  const url=new URL(request.url);
  if(url.origin!==origin||url.username||url.password||url.search||url.hash||request.url.length>1024||
   url.pathname!=='/api/change-links'||request.method!=='POST')return answer({error:'NOT_FOUND'},404);
  if(request.headers.get('origin')!==origin||request.headers.has('authorization')||request.headers.has('content-encoding')||
   request.headers.get('content-type')!=='application/json'||
   request.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(request.headers.get('sec-fetch-site')))
   return answer({error:'ACCESS_DENIED'},403);
  if(active>=2)return answer({error:'BUSY'},429);
  active++;
  const deadline=performance.now()+60000,alive=()=>accepting&&!request.signal.aborted&&performance.now()<deadline;
  try{
   if(!alive())throw new GitStoreError('ACCESS_DENIED');
   if(await bounded(()=>admit(request,'change-links'))!==true)throw new GitStoreError('BUSY');
   const session=await bounded(()=>gateway.verifyBrowserSession(request.headers.get('cookie'))),identity=nativeGitIdentity(session);
   if(!alive()||!identity)throw new GitStoreError('AUTHENTICATION_REQUIRED');
   const declared=request.headers.get('content-length');
   if(declared!==null&&(!/^[0-9]+$/.test(declared)||Number(declared)>changeLinksLimits.requestBytes))
    throw new GitStoreError(/^[0-9]+$/.test(declared)?'CAPACITY':'INVALID_ARGUMENTS');
   let bytes;
   try{bytes=await readNativeGitBody(request,changeLinksLimits.requestBytes,5000);}
   catch(error){throw new GitStoreError(error?.message==='Input quota'?'CAPACITY':'INVALID_ARGUMENTS')}
   if(declared!==null&&Number(declared)!==bytes.length)throw new GitStoreError('INVALID_ARGUMENTS');
   const data=decodeChangeLinksRequest(bytes);
   // Expected identity is only a CAS hint. Cookie/Account verification supplies
   // the actual actor; a switched same-org cookie must never write for that actor.
   if(data.action!=='capability'&&(!gitUuid(request.headers.get('X-VEYROST-Subject'))||
    request.headers.get('X-VEYROST-Subject')!==identity.ownerId))throw new GitStoreError('ACCESS_DENIED');
   if(!alive())throw new GitStoreError('ACCESS_DENIED');
   const result=await changeLinksAction({store,session,data,stillAllowed:alive});
   if(!alive())throw new GitStoreError('ACCESS_DENIED');
   return answer(result);
  }catch(error){const code=errorCode(error);return answer({error:code},statuses[code]);}
  finally{active--;}
 }
 return Object.freeze({fetch,stop(){accepting=false},get activeRequests(){return active},get pendingHostWork(){return pendingHostWork}});
}
