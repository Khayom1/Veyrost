import {createHash} from 'node:crypto';
import {createStudioProjectBackend} from './project-app.mjs';
import {createStudioDiscussionBackend} from './discussion-app.mjs';
import {createStudioProfileBackend} from './profile-app.mjs';
import {collaborationIdentity} from './collaboration-store.mjs';
import {workspaceOnboardingPage} from './workspace-onboarding.mjs';
import {authRecoveryAsset,authRecoveryPage,authRecoveryScript,presentAuthRecovery} from './team-auth-recovery.mjs';

export const studioOrigin='https://studio.veyrost.com';
const security=Object.freeze({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",'X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin'});
const reply=(status,h={})=>new Response(null,{status,headers:{...security,...h}});
const assets=new Map(Object.entries({
 '/api/personal-projects':'personal','/personal-projects':'personal','/personal-projects.js':'personal','/personal-projects.css':'personal',
 '/workspace-start':'onboard','/workspace-start.css':'onboard','/workspace-start.js':'onboard',
 '/projects':'projects','/project.js':'projects','/project.css':'projects','/api/projects':'projects',
 '/organizations':'org','/collaboration.js':'org','/collaboration.css':'org','/api/collaboration':'org',
 '/discussions':'discussions','/discussion.js':'discussions','/discussion.css':'discussions','/api/discussions':'discussions',
 '/profile':'profile','/profile.js':'profile','/profile.css':'profile','/api/profile':'profile',
 [authRecoveryScript]:'recovery','/auth/start':'auth','/auth/callback':'auth','/auth/logout':'auth','/repositories':'start','/workspace':'start'
}));
const boundApis=new Set(['/api/personal-projects','/api/collaboration','/api/projects','/api/profile']);
export const ownsStudioTeamPath=path=>assets.has(path);
function validPool(p){
 const o=p?.options;
 return typeof p?.connect==='function'&&o?.user==='studio_collab_runtime_backend'&&o.database==='veyrost_studio'&&
  Number.isSafeInteger(o.max)&&o.max>0&&o.max<=2&&Number.isSafeInteger(o.connectionTimeoutMillis)&&o.connectionTimeoutMillis>0&&o.connectionTimeoutMillis<=5000&&
  Number.isSafeInteger(o.query_timeout)&&o.query_timeout>0&&o.query_timeout<=6500&&o.ssl?.rejectUnauthorized===true&&
  (typeof o.ssl.ca==='string'||Buffer.isBuffer(o.ssl.ca))&&o.ssl.ca.length>0;
}
const sessionBinding=s=>createHash('sha256').update('studio-onboarding:v1:'+s.sessionId).digest('hex');
// Private same-origin team surface only, no public editor, native Git, child process, public profile or DB owner role.
export function createStudioTeamRuntime({enabled=false,pool,gateway,admit,personalProjects=false,createPersonalProjectsBackend}={}){
 if(enabled!==true)return Object.freeze({fetch:async()=>reply(503),stop(){},activeRequests:0,pendingHostWork:0});
 if(typeof personalProjects!=='boolean'||(personalProjects&&typeof createPersonalProjectsBackend!=='function')||!validPool(pool)||[admit,gateway?.verifyBrowserSession,gateway?.verifyLiveSession,gateway?.auth].some(fn=>typeof fn!=='function')||!gateway.revocation)
  throw Error('Verified restricted PostgreSQL pool, Account gateway, ingress and revocation binding required');
 let open=true,active=0,pending=0;
 async function guarded(fn){
  if(pending>=6)throw Error('busy');
  pending++;
  const task=Promise.resolve().then(fn);
  task.then(()=>pending--,()=>pending--);
  let timer;try{return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('deadline')),3500)})]);}
  finally{clearTimeout(timer);}
 }
 const session=header=>guarded(()=>gateway.verifyBrowserSession(header));
 const authority=Object.freeze({verifyBrowserSession:session,verifyLiveSession:(c,id)=>guarded(()=>gateway.verifyLiveSession(c,id))});
 const admission=(req,scope)=>guarded(()=>admit(req,scope)).then(result=>result===true);
 // Each backend retains Origin/POST, size, post-checkout transport, session and SQL access control.
 const projects=createStudioProjectBackend({enabled:true,pool,gateway:authority,admit:r=>admission(r,assets.get(new URL(r.url).pathname)),origin:studioOrigin});
 const discussions=createStudioDiscussionBackend({enabled:true,pool,gateway:authority,admit:r=>admission(r,'discussions')});
 const personal=personalProjects?createPersonalProjectsBackend({enabled:true,pool,gateway:authority,admit:r=>admission(r,'private-personal-projects'),origin:studioOrigin}):null;
 if(personalProjects&&typeof personal?.fetch!=='function')throw Error('Missing private personal-projects integration');
 const profiles=createStudioProfileBackend({enabled:true,pool,gateway:authority,publicEnabled:false,admit:r=>admission(r,'profile'),origin:studioOrigin});
 async function fetch(req){
  if(!open)return reply(503);
  const url=new URL(req.url),path=url.pathname,scope=assets.get(path);
  if(url.origin!==studioOrigin||url.hash||url.username||url.password||req.url.length>4096||!scope||(scope==='personal'&&!personalProjects))return reply(404);
  if(scope==='start'){if(req.method!=='GET'||url.search)return reply(404);return reply(303,{Location:studioOrigin+'/workspace-start'});}
  if(active>=4)return reply(503);
  active++;
  try{
   if(scope==='recovery'){
    if(!['GET','HEAD'].includes(req.method)||url.search)return reply(404);
    if(!await admission(req,'auth'))return reply(429);
    return authRecoveryAsset(req);
   }
   if(scope==='auth'){
    if(!await admission(req,'auth'))return reply(429);
    const response=await guarded(()=>gateway.auth(req));
    return path===authRecoveryPage&&req.method==='GET'?presentAuthRecovery(response):response;
   }
   if(scope==='onboard'){
    if(!['GET','HEAD'].includes(req.method)||url.search)return reply(404);
    if(!await admission(req,'auth'))return reply(429);
    const id=path==='/workspace-start'?collaborationIdentity(await session(req.headers.get('cookie'))):null;
    return workspaceOnboardingPage(req,{binding:id?sessionBinding(id):null,nativeGit:false,personalProjects,teamLocale:true,authorizationOrigin:gateway.authorizationOrigin});
   }
   if(req.headers.has('x-studio-onboarding')){
    const value=req.headers.get('x-studio-onboarding');
    if(!boundApis.has(path)||!/^[a-f0-9]{64}$/.test(value))return reply(403);
    if(!await admission(req,'auth'))return reply(429);
    const id=collaborationIdentity(await session(req.headers.get('cookie')));
    if(!id||sessionBinding(id)!==value)return reply(403);
   }
   return await (scope==='personal'?personal:scope==='profile'?profiles:scope==='discussions'?discussions:projects).fetch(req);
  }catch{return reply(503);}finally{active--;}
 }
 return Object.freeze({fetch,stop(){open=false;},get activeRequests(){return active},get pendingHostWork(){return pending},revocation:gateway.revocation});
}
