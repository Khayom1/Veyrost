import {createHash,randomBytes} from 'node:crypto';
import {gitLimits,gitBranch,packetLine,receiveCommand} from './native-git-pack.mjs';
import {gitUuid,nativeGitIdentity,GitStoreError} from './native-git-store.mjs';
import {initialGitRepository,nativeGitRead,nativeGitAdvertise,nativeGitReceive} from './native-git-process.mjs';
import {nativeGitReviewAction} from './native-git-review.mjs';
import {nativeGitLifecycleAction} from './native-git-lifecycle.mjs';
import {nativeGitWorkspaceAction} from './native-git-workspace.mjs';
import {exportNativeGitBundle} from './native-git-export.mjs';
import {nativeGitCollaborationAction,nativeRepositoryPermission,nativeRepositoryAuthority} from './native-git-collaboration.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const controls=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'});
const failure=(status=403)=>new Response(null,{status,headers:{...controls,...(status===401?{'WWW-Authenticate':'Basic realm="VEYROST Git"'}:{})}});
const originIsDedicated=value=>{
 try{const u=new URL(value);return u.origin===value&&u.protocol==='https:'&&
  !['veyrost.com','www.veyrost.com','account.veyrost.com','studio.veyrost.com'].includes(u.hostname.replace(/\.$/,''))}
 catch{return false}
};
export async function readNativeGitBody(req,maxBytes,deadlineMs=5000){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>gitLimits.input||!Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>5000)throw Error('Invalid input budget');
 if(req.headers.has('content-encoding'))throw Error('Encoded input denied');
 const declared=req.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))throw Error('Input quota');
 const reader=req.body?.getReader();
 if(!reader)throw Error('Body required');
 let timedOut=false,total=0,count=0,empty=0,cancellation;
 const cancel=()=>{
  if(!cancellation)try{cancellation=Promise.resolve(reader.cancel()).catch(()=>{})}catch{cancellation=Promise.resolve()}
  return cancellation;
 };
 const expires=performance.now()+deadlineMs;
 const chunks=[],timer=setTimeout(()=>{timedOut=true;void cancel()},deadlineMs);
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(timedOut||req.signal.aborted||performance.now()>=expires)throw Error('Input interrupted');
   if(done)break;
   if(!(value instanceof Uint8Array)||++count>8192||(value.length===0&&++empty>16))throw Error('Input chunk quota');
   total+=value.length;
   if(total>maxBytes)throw Error('Input quota');
   chunks.push(value);
   if(count%64===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(!total)throw Error('Body required');
  return Buffer.concat(chunks,total);
 }finally{
  clearTimeout(timer);
  // Finish ordinary Request wrapper cancellation before releasing the lock.
  // A hostile source can return a never-settling cancel promise, so cleanup
  // itself also has a strict bound and reuses the first cancellation attempt.
  let cleanupTimer;
  try{
   await Promise.all([
    Promise.race([cancel(),new Promise(resolve=>{cleanupTimer=setTimeout(resolve,25)})]),
    // Even an early deadline before the 64-chunk yield must let pending
    // cancellation/admission timers run instead of finishing in microtasks.
    new Promise(resolve=>setTimeout(resolve,0))
   ]);
  }
  finally{clearTimeout(cleanupTimer);reader.releaseLock()}
 }
}
const exact=(data,keys)=>data&&typeof data==='object'&&!Array.isArray(data)&&
 Object.keys(data).length===keys.length&&keys.every(k=>Object.hasOwn(data,k));

// In-memory authorization only. Repository data is committed separately in
// PostgreSQL. A broker restart revokes every grant; it never deletes Git data.
export function createNativeGitGrants({store}){
 if(typeof store?.get!=='function')throw Error('Private Git store required');
 const grants=new Map(),active=new Set(),pending=new Set();
 const live=g=>g&&g.revoked===false&&nativeGitIdentity(g.identity)&&g.expiresAt>Date.now();
 const cleanup=()=>{for(const [key,g] of grants)if(!live(g))grants.delete(key)};
 function revoke(ownerId,id){
  for(const ticket of pending)if(ticket.ownerId===ownerId&&ticket.repositoryId===id)pending.delete(ticket);
  for(const [key,g] of grants)if(g.identity.ownerId===ownerId&&g.repositoryId===id){g.revoked=true;grants.delete(key)}
  for(const g of active)if(g.identity.ownerId===ownerId&&g.repositoryId===id)g.revoked=true;
 }
 return Object.freeze({
  async issue(session,id,scope,ref=null){
   const identity=nativeGitIdentity(session);
   if(!identity||!gitUuid(id)||!['read','write'].includes(scope)||
      (scope==='write'?(!gitBranch(ref)||ref==='refs/heads/main'):ref!==null)||pending.size>=16)throw Error('Grant denied');
   const ticket={ownerId:identity.ownerId,repositoryId:id};pending.add(ticket);
   try{
    const repo=await store.get(identity,id);
    if(!nativeRepositoryPermission(repo,scope)||(scope==='write'&&(repo.archived===true||repo.protectedRefs?.includes(ref))))throw new GitStoreError('ACCESS_DENIED');
    if(!pending.has(ticket)||!nativeGitIdentity(identity))throw Error('Grant revoked');
    cleanup();
    if(grants.size>=64)throw Error('Grant capacity');
    const secret=randomBytes(32).toString('base64url');
    const expiresAt=Math.min(Date.now()+120000,identity.expiresAt,identity.mfaAt+300000);
    const grant={identity,repositoryId:id,scope,ref,revision:repo.revision,authority:repo.authority,expiresAt,revoked:false};
    grants.set(digest(secret),grant);
    return {secret,expiresAt,revision:repo.revision};
   }finally{pending.delete(ticket)}
  },
  peek(secret){cleanup();return typeof secret==='string'&&/^[A-Za-z0-9_-]{43}$/.test(secret)?grants.get(digest(secret)):null},
  consume(secret,expected){
   const key=digest(secret);
   if(grants.get(key)!==expected||!live(expected)||expected.scope!=='write')return false;
   grants.delete(key);active.add(expected);return true;
  },
  valid:grant=>Boolean(live(grant)),
  finish:grant=>active.delete(grant),revoke
 });
}

export function createNativeGitService({enabled=false,isolated=false,origin,store,broker,admit}={}){
 if(enabled!==true)return async()=>failure(503);
 if(isolated!==true||!originIsDedicated(origin)||typeof store?.get!=='function'||typeof store?.commit!=='function'||
    typeof broker?.peek!=='function'||typeof admit!=='function')throw Error('Isolated Git configuration required');
 let busy=0;
 return async req=>{
  const url=new URL(req.url),match=/^\/git\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.git\/(info\/refs|git-upload-pack|git-receive-pack)$/.exec(url.pathname);
  if(url.origin!==origin||!match||req.headers.has('cookie')||req.headers.has('origin'))return failure(404);
  const [,id,path]=match,advertise=path==='info/refs';
  const service=advertise?url.searchParams.get('service'):path;
  if(!['git-upload-pack','git-receive-pack'].includes(service)||
   (advertise?(req.method!=='GET'||url.search!=='?service='+service):
    (req.method!=='POST'||url.search||req.headers.get('content-type')!=='application/x-'+service+'-request')))return failure(400);
  if(busy>=2)return failure(503);
  busy++;
  let consumed;
  try{
   if(await admit(req)!==true)return failure(429);
   const auth=req.headers.get('authorization')||'';
   if(!/^Basic [A-Za-z0-9+/]{4,256}={0,2}$/.test(auth))return failure(401);
   const token=/^studio:([A-Za-z0-9_-]{43})$/.exec(Buffer.from(auth.slice(6),'base64').toString('ascii'))?.[1];
   const grant=broker.peek(token),write=service==='git-receive-pack';
   if(!grant||grant.repositoryId!==id||grant.scope!==(write?'write':'read')||!broker.valid(grant))return failure(401);
   const repo=await store.get(grant.identity,id);
   if(!nativeRepositoryPermission(repo,write?'write':'read')||(write&&(repo.archived===true||repo.protectedRefs?.includes(grant.ref))))return failure(403);
   if(repo.revision!==grant.revision||repo.authority!==grant.authority)return failure(409);
   let output;
   if(advertise)output=write?await nativeGitAdvertise(repo):await nativeGitRead(repo,true);
   else{
    const input=await readNativeGitBody(req,write?gitLimits.input:128*1024);
    if(write){
     const command=receiveCommand(input);
     if(command.ref!==grant.ref)return failure(403);
     if(!broker.consume(token,grant))return failure(401);
     consumed=grant;
     const value=await nativeGitReceive(repo,input);
     await store.commit(grant.identity,id,repo.revision,{...value,authority:grant.authority},()=>broker.valid(grant)&&!req.signal.aborted);
     // Native receive-pack output is held until durable CAS succeeds.
     output=value.response;
    }else output=await nativeGitRead(repo,false,input);
   }
   if(!write||advertise){
    if(req.signal.aborted||!broker.valid(grant))return failure(401);
    const latest=await store.get(grant.identity,id);
    if(latest.revision!==repo.revision||!nativeRepositoryAuthority(repo,latest))return failure(409);
    if(req.signal.aborted||!broker.valid(grant))return failure(401);
   }
   const bytes=advertise?Buffer.concat([packetLine('# service='+service+'\n'),Buffer.from('0000'),output]):output;
   return new Response(bytes,{headers:{...controls,'Content-Type':'application/x-'+service+'-'+(advertise?'advertisement':'result')}});
  }catch(error){
   if(error?.code==='BUSY')return failure(503);
   return failure(error instanceof GitStoreError?(error.code==='CONFLICT'?409:error.code==='CAPACITY'?413:error.code==='ACCESS_DENIED'?403:503):400);
  }finally{if(consumed)broker.finish(consumed);busy--}
 };
}

// Same-origin Studio control API, separate from the cookie-free Git host.
// Supply the existing gateway verifier and the SAME private store and broker.
export function createNativeGitApi({enabled=false,origin,store,broker,verifyBrowserSession,admit}={}){
 if(enabled!==true)return async()=>failure(503);
 if(!originIsDedicated(origin)||[store?.list,store?.create,broker?.issue,verifyBrowserSession,admit].some(fn=>typeof fn!=='function'))
  throw Error('Studio Git admission required');
 let busy=0;
 return async req=>{
  if(req.url!=='https://studio.veyrost.com/api/native-git'||req.method!=='POST')return failure(404);
  if(req.headers.get('origin')!=='https://studio.veyrost.com'||req.headers.has('authorization')||
    (req.headers.has('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin')||
    req.headers.get('content-type')!=='application/json')return failure(403);
  if(busy>=2)return failure(503);
  busy++;
  try{
   if(await admit(req)!==true)return failure(429);
   const session=nativeGitIdentity(await verifyBrowserSession(req.headers.get('cookie')));
   if(!session)return failure(401);
   const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readNativeGitBody(req,8192)));
   let output;
   if(data?.action==='list'&&(exact(data,['action'])||exact(data,['action','query']))){
    output={repositories:(await store.list(session,Object.hasOwn(data,'query')?data.query:'')).map(({bundle,digest,...r})=>({...r,cloneUrl:origin+'/git/'+r.repositoryId+'.git'}))};
   }else if(data?.action==='create'&&exact(data,['action','name'])){
    const initial=await initialGitRepository();
    if(req.signal.aborted)return failure(400);
    output=await store.create(session,data.name,initial);
   }else if(data?.action==='grant'&&exact(data,['action','repositoryId','scope','ref'])){
    output=await broker.issue(session,data.repositoryId,data.scope,data.ref);
   }else if(data?.action==='revoke'&&exact(data,['action','repositoryId'])&&gitUuid(data.repositoryId)){
    broker.revoke(session.ownerId,data.repositoryId);output={revoked:true};
   }else if(data?.action==='workspaceRead'){
    output=await nativeGitWorkspaceAction({store,session,data,stillAllowed:()=>!req.signal.aborted});
    if(output instanceof Response)return output;
   }else if(data?.action==='exportBundle'){
    return await exportNativeGitBundle({store,session,data,stillAllowed:()=>!req.signal.aborted});
   }else if(typeof data?.action==='string'&&(data.action.startsWith('access')||data.action.startsWith('review'))){
    output=await nativeGitCollaborationAction({store,session,data,stillAllowed:()=>!req.signal.aborted});
   }else if(typeof data?.action==='string'&&data.action.startsWith('pull')){
    output=await nativeGitReviewAction({store,session,data,stillAllowed:()=>!req.signal.aborted});
   }else if(typeof data?.action==='string'&&data.action.startsWith('repository')){
    output=await nativeGitLifecycleAction({store,broker,session,data,stillAllowed:()=>!req.signal.aborted});
   }else return failure(400);
   return Response.json(output,{headers:controls});
  }catch(error){return failure(error?.code==='BUSY'?503:error?.code==='CAPACITY'?413:error?.code==='CONFLICT'?409:error?.code==='INVALID_ARGUMENTS'?400:
    error instanceof GitStoreError&&error.code!=='ACCESS_DENIED'?503:403)}
  finally{busy--}
 };
}
