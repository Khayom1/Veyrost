// Default-off canonical dispatch. The binding must be a trusted, private service,
// never an unrestricted URL fetch, browser-provided destination or public route.
import {studioOrigin,studioTeamScope} from './team-routes.mjs';
const flow='__Host-studio-flow',session='__Host-studio-session';
const flows=new Set([flow]),sessions=new Set([session]),both=new Set([flow,session]),none=new Set();
const authMutation=new Set(['/auth/start','/auth/logout']);
const forwarded=['origin','sec-fetch-site','content-type','x-studio-onboarding','x-studio-personal'];
const responseHeaders=['content-type','content-security-policy','permissions-policy','referrer-policy','x-content-type-options',
 'x-robots-tag','x-frame-options','cross-origin-resource-policy','cross-origin-opener-policy','allow','retry-after'];
const plain=Object.freeze({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'});
const empty=status=>new Response(null,{status,headers:plain});
const maxBody=32768;
const inputHandle=/^[A-Za-z0-9_-]{43}$/;
export function privateTeamRequest(request,personal=false){
 const url=new URL(request.url),path=url.pathname,scope=studioTeamScope(path);
 if(url.origin!==studioOrigin||url.username||url.password||url.hash||!scope||(scope==='personal'&&personal!==true))return null;
 const post=authMutation.has(path)||path.startsWith('/api/');
 const method=post?request.method==='POST':path==='/auth/callback'||scope==='start'?request.method==='GET':['GET','HEAD'].includes(request.method);
 return {url,path,valid:method&&request.url.length<=4096&&(path==='/auth/callback'||!url.search),post};
}
function cookie(header,names){
 if(!header||!names.size)return '';
 if(header.length>8192)throw Error('Cookie too large');
 const found=new Map();
 for(const part of header.split(';')){
  const piece=part.trim(),idx=piece.indexOf('='),name=piece.slice(0,idx);
  if(idx<1||!names.has(name))continue;
  const value=piece.slice(idx+1);
  if(found.has(name)||!inputHandle.test(value))throw Error('Duplicate or invalid Studio cookie');
  found.set(name,value);
 }
 return [...found].map(([n,v])=>n+'='+v).join('; ');
}
export function teamForwardHeaders(request,path){
 const headers=new Headers();
 for(const k of forwarded){
  const value=request.headers.get(k);
  if(value!==null){if(value.length>256||/[,\u0000-\u001f\u007f]/.test(value))throw Error('Invalid Studio header');headers.set(k,value);}
 }
 const names=path==='/auth/callback'?both:path==='/auth/logout'||path==='/workspace-start'||path==='/personal-projects'||path.startsWith('/api/')?sessions:none;
 const value=cookie(request.headers.get('cookie'),names);
 if(value)headers.set('Cookie',value);
 return headers;
}
async function boundedBytes(stream,signal,limit){
 const reader=stream?.getReader();
 if(!reader)return null;
 const chunks=[];let size=0,stopReading;
 const timeout=new Promise((_,reject)=>{stopReading=()=>reject(Error('Body unavailable'));signal.addEventListener('abort',stopReading,{once:true});});
 try{
  if(signal.aborted)throw Error('Body unavailable');
  for(;;){const {done,value}=await Promise.race([reader.read(),timeout]);if(done)break;size+=value.byteLength;
   if(size>limit)throw Error('Oversize body');chunks.push(value);}
  const bytes=new Uint8Array(size);let i=0;for(const v of chunks){bytes.set(v,i);i+=v.byteLength;}return bytes;
 }catch(e){void reader.cancel().catch(()=>{});throw e;}
 finally{signal.removeEventListener('abort',stopReading);reader.releaseLock();}
}
export async function readTeamEdgeBody(request,signal){
 const declared=request.headers.get('content-length');
 if(declared!==null&&(!/^\d{1,5}$/.test(declared)||Number(declared)>maxBody))throw Error('Oversize body');
 const bytes=await boundedBytes(request.body,AbortSignal.any([signal,AbortSignal.timeout(3500)]),maxBody);
 if(declared!==null&&(bytes?.byteLength??0)!==Number(declared))throw Error('Length mismatch');
 return bytes;
}
function authOrigin(raw){
 const u=new URL(raw);
 if(u.protocol!=='https:'||!u.hostname.includes('.')||u.port||u.username||u.password||raw!==u.origin||u.origin===studioOrigin)
  throw Error('Approved Account authorization origin required');
 return u.origin;
}
async function safeResponse(res,path,issuer,signal){
 if(!(res instanceof Response)||res.redirected||res.status<200||res.headers.has('content-encoding'))throw Error('Invalid private response');
 const headers=new Headers(plain);
 for(const k of responseHeaders){const v=res.headers.get(k);if(v!==null)headers.set(k,v);}
 const target=res.headers.get('location');
 if(target!==null){
  if(res.status!==303||target.length>4096)throw Error('Unexpected Studio redirect');
  const go=new URL(target);
  if(go.hash||go.username||go.password||!(path==='/auth/start'?go.origin===issuer&&go.pathname==='/auth/v1/oauth/authorize':
   path==='/auth/callback'?go.href===studioOrigin+'/repositories':
   ['/workspace','/repositories'].includes(path)&&go.href===studioOrigin+'/workspace-start'))throw Error('Unexpected Studio redirect');
  headers.set('Location',target);
 }else if(res.status>=300&&res.status<400)throw Error('Unexpected Studio redirect');
 const allow=path==='/auth/start'?flows:path==='/auth/callback'?both:path==='/auth/logout'?sessions:none;
 const seen=new Set();
 for(const s of res.headers.getSetCookie()){
  const m=s.match(/^(__Host-studio-(?:session|flow))=([A-Za-z0-9_-]{43}|); Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=(\d{1,3})$/);
  if(!m||!allow.has(m[1])||seen.has(m[1])||Number(m[3])>300||Boolean(m[2])!==(Number(m[3])>0))throw Error('Unexpected Studio cookie');
  seen.add(m[1]);headers.append('Set-Cookie',s);
 }
 return new Response(await boundedBytes(res.body,signal,1024*1024),{status:res.status,headers});
}
// `ready` is called with a deadline signal, never a URL, cookies or browser headers.
export function createStudioPrivateEdge(options={}){
 const {enabled=false,guest}=options;
 if(typeof enabled!=='boolean'||typeof guest?.fetch!=='function')throw Error('Canonical guest runtime required');
 if(!enabled)return guest;
 const {binding,issuerOrigin,personal=false,deadlineMs=14000}=options;
 if(typeof personal!=='boolean'||!Number.isSafeInteger(deadlineMs)||deadlineMs<50||deadlineMs>14000||
    typeof binding?.fetch!=='function'||typeof binding?.ready!=='function')throw Error('Fixed private binding required');
 const issuer=authOrigin(issuerOrigin);
 let outstanding=0;
 return Object.freeze({async fetch(request,...rest){
  const r=privateTeamRequest(request,personal);
  if(!r)return guest.fetch(request,...rest);
  if(!r.valid)return empty(404);
  if(request.headers.has('authorization')||request.headers.has('content-encoding'))return empty(400);
  if(outstanding>=8)return empty(503);
  if(request.signal.aborted)return empty(503);
  outstanding++;
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(deadlineMs)]);
  const task=(async()=>{
   try{
    let body,headers;
    try{headers=teamForwardHeaders(request,r.path);body=r.post?await readTeamEdgeBody(request,signal):null;}
    catch{return empty(signal.aborted?503:400);}
    if(signal.aborted||await binding.ready({signal})!==true||signal.aborted)return empty(503);
    const forwarded=new Request(r.url,{method:request.method,body,headers,signal,redirect:'manual',credentials:'omit',cache:'no-store'});
    const result=await binding.fetch(forwarded);
    if(signal.aborted){void result?.body?.cancel().catch(()=>{});return empty(503);}
    try{return await safeResponse(result,r.path,issuer,signal);}
    catch(e){void result?.body?.cancel().catch(()=>{});throw e;}
   }catch{return empty(503);}
  })();
  // Return promptly even if a private capability ignores abort, but leave its slot
  // occupied until it actually drains. A broken connector cannot accumulate jobs.
  task.then(()=>outstanding--,()=>outstanding--);
  let stop;
  try{return await Promise.race([task,new Promise(resolve=>{
   stop=()=>resolve(empty(503));
   if(signal.aborted)stop();else signal.addEventListener('abort',stop,{once:true});
  })]);}finally{signal.removeEventListener('abort',stop);}
 }});
}
