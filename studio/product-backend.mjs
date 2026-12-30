import {createStudioProjectBackend} from './project-app.mjs';
import {createStudioDiscussionBackend} from './discussion-app.mjs';
import {createStudioProfileBackend} from './profile-app.mjs';
import {createCollaborativeNativeGitStore} from './native-git-collaboration-store.mjs';
import {createNativeGitGrants,createNativeGitService} from './native-git-service.mjs';
import {createNativeGitApp} from './native-git-app.mjs';
import {GitStoreError} from './native-git-store.mjs';
import {productNavigation} from './product-navigation.mjs';
import {workspaceOnboardingPage} from './workspace-onboarding.mjs';
import {collaborationIdentity} from './collaboration-store.mjs';
import {createNativeGitDraftBackend} from './native-git-draft-app.mjs';
import {createStudioPublicGitBackend} from './native-git-public-app.mjs';
import {createStudioInboxBackend} from './inbox-app.mjs';
import {createNativeGitImportBackend} from './native-git-import-app.mjs';

const origin='https://studio.veyrost.com';
const headers=Object.freeze({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
 'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
 'Cross-Origin-Resource-Policy':'same-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
const answer=status=>new Response(null,{status,headers});
const sharedRoutes=new Set(['/organizations','/collaboration.js','/collaboration.css','/api/collaboration',
 '/projects','/project.js','/project.css','/api/projects']);
const discussionRoutes=new Set(['/discussions','/discussion.js','/discussion.css','/api/discussions']);
const nativeRoutes=new Set(['/git-repositories','/native-git.js','/native-git.css','/api/native-git',
 '/git-workspace','/native-git-workspace.js','/native-git-workspace.css','/git-collaboration','/git-collaboration.js','/git-collaboration.css']);
const draftRoutes=new Set(['/git-editor','/native-draft.js','/native-draft.css','/api/native-draft']);
const inboxRoutes=new Set(['/inbox','/inbox.js','/inbox.css','/api/inbox']);
const importRoutes=new Set(['/git-import','/native-import.js','/native-import.css','/api/native-import']);
const publicationRoutes=new Set(['/git-publication','/git-publication.js','/git-publication.css','/api/git-publication',
 '/public-repositories','/public-git.js','/public-git.css','/api/public-git']);
const onboardingApi=new Set(['/api/collaboration','/api/profile','/api/projects']);
async function onboardingBinding(identity){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode('studio-onboarding:v1:'+identity.sessionId))),b=>b.toString(16).padStart(2,'0')).join('');
}
const onboardingRoutes=new Set(['/workspace-start','/workspace-start.js','/workspace-start.css']);
const authRoutes=new Set(['/auth/start','/auth/callback','/auth/logout']);
function validPool(pool,username){
 const p=pool?.options;
 return typeof pool?.connect==='function'&&p?.user===username&&p.database==='veyrost_studio'&&
  Number.isSafeInteger(p.max)&&p.max>=1&&p.max<=2&&
  Number.isSafeInteger(p.connectionTimeoutMillis)&&p.connectionTimeoutMillis>=1&&p.connectionTimeoutMillis<=5000&&
  Number.isSafeInteger(p.query_timeout)&&p.query_timeout>=1&&p.query_timeout<=6500&&
  p.ssl?.rejectUnauthorized===true&&(typeof p.ssl.ca==='string'||Buffer.isBuffer(p.ssl.ca))&&p.ssl.ca.length>0;
}
async function bounded(work){
 let timer;
 try{return await Promise.race([Promise.resolve().then(work),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new GitStoreError('UNAVAILABLE')),3500);})]);}
 finally{clearTimeout(timer);}
}
function dedicatedGit(value){
 try{const u=new URL(value);return u.origin===value&&u.protocol==='https:'&&
  !['veyrost.com','www.veyrost.com','account.veyrost.com','studio.veyrost.com'].includes(u.hostname.replace(/\.$/,''));}
 catch{return false;}
}
// A composition factory, not a deployment entrypoint. Host-owned verified pools,
// Account gateway and trusted ingress controls are mandatory. Revocation remains
// a private binding and is never selected by the public HTTP router.
export function createStudioProductBackend({enabled=false,publicProfiles=false,publicGit=false,gitImport=false,gitBranches=false,workspaceOnboarding=false,collaborationPool,nativePool,publicGitPool,
 gateway,admit,gitAdmit,gitOrigin,isolatedGit=false}={}){
 if(enabled!==true)return Object.freeze({fetch:async()=>answer(503),gitFetch:async()=>answer(503)});
 if(typeof publicProfiles!=='boolean'||typeof publicGit!=='boolean'||typeof gitImport!=='boolean'||typeof gitBranches!=='boolean'||typeof workspaceOnboarding!=='boolean'||isolatedGit!==true||!dedicatedGit(gitOrigin)||
  collaborationPool===nativePool||!validPool(collaborationPool,'studio_collab_runtime_backend')||
  !validPool(nativePool,'studio_git_runtime_backend')||
  (publicGit&&(publicGitPool===nativePool||publicGitPool===collaborationPool||!validPool(publicGitPool,'studio_git_public_reader_backend')))||
  [gateway?.auth,gateway?.verifyBrowserSession,gateway?.verifyLiveSession,admit,gitAdmit].some(fn=>typeof fn!=='function')||
  (gateway?.admissionScope!==undefined&&gateway.admissionScope!=='repository')||
  !gateway?.revocation)throw Error('Separate verified private pools, repository Account gateway and Git ingress required');
 // Deadlines bound HTTP responses; they do not prove cancellation of a trusted
 // host callback. Keep its slot until actual settlement, including after a
 // timeout, so retries cannot create an unbounded queue of invisible work.
 let pendingHostWork=0;
 function hostBounded(work){
  if(pendingHostWork>=6)return Promise.reject(new GitStoreError('UNAVAILABLE'));
  pendingHostWork++;
  const task=Promise.resolve().then(work);
  task.then(()=>{pendingHostWork--;},()=>{pendingHostWork--;});
  return bounded(()=>task);
 }
 const verifyBrowserSession=header=>hostBounded(()=>gateway.verifyBrowserSession(header));
 const verifyLiveSession=(connection,identity)=>hostBounded(()=>gateway.verifyLiveSession(connection,identity));
 const controlAdmission=(request,scope)=>hostBounded(()=>admit(request,scope));
 const gitAdmission=request=>hostBounded(()=>gitAdmit(request));
 const boundGateway=Object.freeze({verifyBrowserSession,verifyLiveSession});
 const projects=createStudioProjectBackend({enabled:true,pool:collaborationPool,gateway:boundGateway,admit:controlAdmission,origin});
 const discussions=createStudioDiscussionBackend({enabled:true,pool:collaborationPool,gateway:boundGateway,admit:controlAdmission});
 const profiles=createStudioProfileBackend({enabled:true,publicEnabled:publicProfiles,pool:collaborationPool,gateway:boundGateway,admit:controlAdmission,origin});
 const nativeStore=createCollaborativeNativeGitStore({pool:nativePool,verifyLiveSession});
 const broker=createNativeGitGrants({store:nativeStore});
 const native=createNativeGitApp({enabled:true,origin:gitOrigin,store:nativeStore,broker,verifyBrowserSession,admit:controlAdmission});
 const git=createNativeGitService({enabled:true,isolated:true,origin:gitOrigin,store:nativeStore,broker,admit:gitAdmission});
 const drafts=createNativeGitDraftBackend({enabled:true,isolated:true,branchLifecycle:gitBranches,pool:nativePool,gateway:boundGateway,admit:controlAdmission});
 const inbox=createStudioInboxBackend({enabled:true,pool:collaborationPool,gateway:boundGateway,admit:controlAdmission});
 const imports=createNativeGitImportBackend({enabled:gitImport,isolated:isolatedGit,pool:nativePool,gateway:boundGateway,admit:controlAdmission});
 const publication=createStudioPublicGitBackend({enabled:true,publicEnabled:publicGit,nativePool,readerPool:publicGitPool,
  gateway:boundGateway,admit:controlAdmission,gitAdmit:gitAdmission,gitOrigin,isolatedGit:true});
 let inFlight=0,gitInFlight=0,accepting=true;
 async function fetch(request){
  if(!accepting)return answer(503);
  const url=new URL(request.url),path=url.pathname;
  if(url.origin!==origin||request.url.length>4096||url.hash)return answer(404);
  // Git wire protocol is exclusively available through gitFetch on its own
  // origin. Neither this route nor any prefix fallback exposes private RPCs.
  let handler;
  if(authRoutes.has(path))handler=async req=>{
   if((await controlAdmission(req,'auth'))!==true)return answer(429);
   return hostBounded(()=>gateway.auth(req));
  };
  else if(onboardingRoutes.has(path)){
   if(!workspaceOnboarding||!['GET','HEAD'].includes(request.method)||url.search)return answer(404);
   handler=async req=>{
    if((await controlAdmission(req,'auth'))!==true)return answer(429);
    const identity=path==='/workspace-start'?collaborationIdentity(await verifyBrowserSession(req.headers.get('cookie'))):null;
    return workspaceOnboardingPage(req,{binding:identity?await onboardingBinding(identity):null,activityInbox:true,authorizationOrigin:gateway.authorizationOrigin});
   };
  }
  else if(sharedRoutes.has(path))handler=projects.fetch;
  else if(discussionRoutes.has(path))handler=discussions.fetch;
  else if(nativeRoutes.has(path))handler=native;
  else if(draftRoutes.has(path))handler=drafts.fetch;
  else if(inboxRoutes.has(path))handler=inbox.fetch;
  else if(importRoutes.has(path))handler=imports.fetch;
  else if(publicationRoutes.has(path)||path.startsWith('/public-repositories/')||path.startsWith('/api/public-git/'))handler=publication.fetch;
  else if(['/profile','/profile.js','/profile.css','/api/profile','/developers','/api/developers'].includes(path)||
   path.startsWith('/developers/')||path.startsWith('/api/developers/'))handler=profiles.fetch;
  else if(['/','/workspace','/product-navigation.js','/product-navigation.css'].includes(path)){
   if(request.method!=='GET'||url.search)return answer(404);
   return productNavigation(request,{publicProfiles,publicGit,gitImport,workspaceOnboarding});
  }else if(path==='/repositories'&&request.method==='GET'&&!url.search){
   // Keep the existing Account callback. A host that explicitly opted into
   // private onboarding offers that first, without changing the SSO flow.
   return new Response(null,{status:303,headers:{...headers,Location:origin+(workspaceOnboarding?'/workspace-start':'/git-repositories')}});
  }else return answer(404);
  if(inFlight>=4)return answer(503);
  inFlight++;
  try{
   if(onboardingApi.has(path)&&request.headers.has('x-studio-onboarding')){
    const presented=request.headers.get('x-studio-onboarding');
    if(!workspaceOnboarding||!/^[a-f0-9]{64}$/.test(presented))return answer(403);
    if((await controlAdmission(request,'auth'))!==true)return answer(429);
    const identity=collaborationIdentity(await verifyBrowserSession(request.headers.get('cookie')));
    if(!identity||await onboardingBinding(identity)!==presented)return answer(403);
   }
   return await handler(request);
  }
  catch{return answer(503)}
  finally{inFlight--}
 }
 async function gitFetch(request){
  if(!accepting||gitInFlight>=2)return answer(503);
  gitInFlight++;
  try{
   const url=new URL(request.url);
   if(url.origin!==gitOrigin)return answer(404);
   return await (url.pathname.startsWith('/public/')?publication.gitFetch(request):git(request));
  }catch{return answer(503)}
  finally{gitInFlight--;}
 }
 return Object.freeze({fetch,gitFetch,
  revocation:gateway.revocation,
  // Stops new admissions. The host must then drain active requests/pools before
  // NOLOGIN; this method deliberately never drops data or reenables a legacy
  // owner-only adapter. Existing requests retain their normal final live checks.
  stop(){accepting=false;drafts.stop();inbox.stop();imports.stop();publication.stop();},
  get activeRequests(){return inFlight+gitInFlight+drafts.activeRequests+inbox.activeRequests+inbox.activeStoreCommands+imports.activeRequests+publication.activeRequests;},
  get pendingHostWork(){return pendingHostWork+drafts.pendingHostWork+inbox.pendingHostWork+imports.pendingHostWork+publication.pendingHostWork;}
 });
}
