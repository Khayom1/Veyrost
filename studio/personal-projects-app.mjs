import {collaborationIdentity,CollaborationError} from './collaboration-store.mjs';
import {readBoundedUtf8Body} from './cloud-repository-admission.mjs';
import {createPersonalProjectsStore,personalDeadline,validPersonalAction} from './personal-projects-store.mjs';
import {personalProjectsClient,personalProjectsCss,personalProjectsHtml} from './personal-projects-ui.mjs';

const home='/personal-projects',api='/api/personal-projects';
const headers=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const empty=status=>new Response(null,{status,headers});
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
const statusFor={ACCESS_DENIED:403,INVALID_ARGUMENTS:400,CONFLICT:409,CAPACITY:429,INTEGRITY:503,UNAVAILABLE:503};
const binding=async i=>Buffer.from(await crypto.subtle.digest('SHA-256',
 new TextEncoder().encode('studio-personal-projects:v1:'+i.ownerId+':'+i.sessionId))).toString('hex');
export function createPersonalProjectsBackend({enabled=false,pool,gateway,admit,origin='https://studio.veyrost.com'}={}){
 if(enabled!==true)return Object.freeze({fetch:async()=>empty(404)});
 if(typeof gateway?.verifyBrowserSession!=='function'||typeof gateway?.verifyLiveSession!=='function'||typeof admit!=='function'||
  !origin.startsWith('https://')||new URL(origin).origin!==origin)throw Error('Private Studio Account gateway and admission required');
 // An ignored upstream timeout cannot strand infinite host callbacks or PG work.
 let pending=0,inFlight=0;
 function host(fn){
  if(pending>=6)throw new CollaborationError('UNAVAILABLE');
  pending++;
  const job=Promise.resolve().then(fn);
  job.then(()=>pending--,()=>pending--);
  return personalDeadline(()=>job,3500);
 }
 const admitRequest=r=>host(()=>admit(r,{scope:'private-personal-projects'}));
 const session=r=>host(()=>gateway.verifyBrowserSession(r.headers.get('cookie')));
 const store=createPersonalProjectsStore({pool,verifyLiveSession:(c,i)=>host(()=>gateway.verifyLiveSession(c,i))});
 return Object.freeze({async fetch(request){
  const url=new URL(request.url),path=url.pathname,head=request.method==='HEAD';
  if(url.origin!==origin||request.url.length>2048||url.search||url.hash||![home,home+'.js',home+'.css',api].includes(path))return empty(404);
  if(path!==api&&!head&&request.method!=='GET')return empty(404);
  if(path!==home&&path!==api){
   return new Response(head?null:path.endsWith('.css')?personalProjectsCss:'('+personalProjectsClient.toString()+')();',
    {headers:{...headers,'Content-Type':path.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'}});
  }
  if(inFlight>=4)return json(429,{error:'CAPACITY'});
  inFlight++;
  try{
   if(path===home){
    if(await admitRequest(request)!==true)return empty(429);
    const identity=collaborationIdentity(await session(request));
    return new Response(head?null:personalProjectsHtml(identity?await binding(identity):null),
     {status:identity?200:401,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
   }
   const fetchSite=request.headers.get('sec-fetch-site');
   if(request.method!=='POST'||request.headers.get('origin')!==origin||request.headers.has('authorization')||
    (fetchSite&&!['same-origin','none'].includes(fetchSite)))return json(403,{error:'ACCESS_DENIED'});
   if(request.headers.has('content-encoding')||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))
    return json(400,{error:'INVALID_ARGUMENTS'});
   if(await admitRequest(request)!==true)return json(429,{error:'CAPACITY'});
   const identity=collaborationIdentity(await session(request));
   if(!identity)return json(401,{error:'ACCESS_DENIED'});
   // This consistency token is not a credential; it prevents a stale document
   // from making accidental reads/writes after switching to another Account.
   if(request.headers.get('x-studio-personal')!==await binding(identity))return json(403,{error:'ACCESS_DENIED'});
   const input=await readBoundedUtf8Body(request,{maxBytes:8192,deadlineMs:3000});
   if(!input.ok)return json(input.status,{error:input.code});
   let value;try{value=JSON.parse(input.value)}catch{return json(400,{error:'INVALID_ARGUMENTS'});}
   if(!validPersonalAction(value))return json(400,{error:'INVALID_ARGUMENTS'});
   const deadline=Date.now()+8000,allowed=()=>!request.signal.aborted&&Date.now()<deadline&&!!collaborationIdentity(identity);
   const result=await store.run(identity,value,allowed);
   if(!allowed())return json(403,{error:'ACCESS_DENIED'});
   return json(200,result);
  }catch(error){
   const code=Object.hasOwn(statusFor,error?.code)?error.code:'UNAVAILABLE';
   return json(statusFor[code],{error:code});
  }finally{inFlight--;}
 }});
}
