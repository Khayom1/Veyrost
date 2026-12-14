import {createHash} from 'node:crypto';
import {nativeGitIdentity,GitStoreError} from './native-git-store.mjs';
import {gitLimits,packetLine} from './native-git-pack.mjs';
import {nativeGitRead,nativeGitWorkspaceRead} from './native-git-process.mjs';
import {validateGitWorkspaceRead} from './native-git-workspace-policy.mjs';
import {readNativeGitBody} from './native-git-service.mjs';
import {inspectPublicGitCandidate} from './native-git-public-scan.mjs';
import {validPublicationAction,publicGitNamespace,publicGitSlug} from './native-git-public-store.mjs';
const fail=code=>{throw new GitStoreError(code)};
const safeErrorCodes=Object.freeze({ACCESS_DENIED:true,INVALID_ARGUMENTS:true,CONFLICT:true,CAPACITY:true,UNAVAILABLE:true,INTEGRITY:true,NOT_FOUND:true,SCAN_REJECTED:true,BUSY:true});
export function publicGitErrorCode(error){
 try{const code=error?.code;return typeof code==='string'&&Object.hasOwn(safeErrorCodes,code)?code:'UNAVAILABLE'}catch{return 'UNAVAILABLE'}
}
const same=(a,b)=>!!a&&!!b&&a.metadata.publicationId===b.metadata.publicationId&&a.metadata.snapshotId===b.metadata.snapshotId&&
 a.metadata.revision===b.metadata.revision&&a.metadata.digest===b.metadata.digest;
export const gitPublicHeaders=Object.freeze({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function publicRawResponse(result){
 if(!Buffer.isBuffer(result?.bytes)||result.bytes.length>gitLimits.object||!/^[0-9a-f]{40}$/.test(result.oid||''))fail('INTEGRITY');
 const oid=createHash('sha1').update(Buffer.from('blob '+result.bytes.length+'\0')).update(result.bytes).digest('hex');
 if(oid!==result.oid)fail('INTEGRITY');
 return new Response(result.bytes,{headers:{...gitPublicHeaders,'Content-Type':'application/octet-stream',
  'Content-Length':String(result.bytes.length),'Content-Disposition':'attachment; filename="'+oid+'.bin"',
  'X-VEYROST-Content-SHA256':sha(result.bytes),'X-VEYROST-Git-Oid':oid}});
}
export async function gitPublicationAction({nativeStore,store,session,data,stillAllowed}){
 if(!validPublicationAction(data)||typeof stillAllowed!=='function')fail('INVALID_ARGUMENTS');
 const alive=()=>stillAllowed()===true&&!!nativeGitIdentity(session);
 if(!alive())fail('ACCESS_DENIED');
 if(!['prepare','publish'].includes(data.action))return store.run(session,data,alive);
 const status=await store.run(session,{action:'status',repositoryId:data.repositoryId},alive);
 if(status.canPublish!==true)fail('ACCESS_DENIED');
 const source=await nativeStore.get(session,data.repositoryId);
 if(source.archived||!source.permissions?.includes('manage'))fail('ACCESS_DENIED');
 if(data.action==='publish'&&(source.revision!==data.revision||source.authority!==data.authority||source.digest!==data.digest))fail('CONFLICT');
 const scan=await inspectPublicGitCandidate(source);
 if(!alive())fail('ACCESS_DENIED');
 const latest=await nativeStore.get(session,data.repositoryId);
 if(latest.archived||latest.revision!==source.revision||latest.authority!==source.authority||latest.digest!==source.digest)fail('CONFLICT');
 // Final SQL publication rechecks owner authority, namespace consent, exact
 // bundle/revision/ACL pins and current live Account proof before COMMIT.
 if(data.action==='prepare')return {repositoryId:source.repositoryId,revision:source.revision,authority:source.authority,
  digest:source.digest,refs:source.refs,namespace:status.namespace,publications:status.publications,scan};
 if(scan.findings.length)fail('SCAN_REJECTED');
 return store.publish(session,data,scan,alive);
}
export async function publicGitReadAction({reader,namespace,slug,data,operation,stillAllowed}){
 if(!publicGitNamespace(namespace)||!publicGitSlug(slug)||typeof stillAllowed!=='function'||stillAllowed()!==true)fail('INVALID_ARGUMENTS');
 const snapshot=await reader.lookup(namespace,slug,stillAllowed);
 if(!snapshot)fail('NOT_FOUND');
 let result;
 if(operation==='metadata')result={repository:snapshot.metadata,refs:snapshot.refs};
 else if(operation==='bundle')result=new Response(snapshot.bundle,{headers:{...gitPublicHeaders,'Content-Type':'application/octet-stream',
  'Content-Length':String(snapshot.bundle.length),'Content-Disposition':'attachment; filename="'+snapshot.metadata.digest+'.bundle"',
  'X-VEYROST-Content-SHA256':snapshot.metadata.digest}});
 else if(operation==='workspace'){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.hasOwn(data,'action')||Object.hasOwn(data,'repositoryId'))fail('INVALID_ARGUMENTS');
  const command=validateGitWorkspaceRead({...data,action:'workspaceRead',repositoryId:snapshot.metadata.publicationId});
  if(command.revision!==snapshot.metadata.revision)fail('CONFLICT');
  const value=await nativeGitWorkspaceRead(snapshot,command);
  result=command.operation==='raw'?publicRawResponse(value):{revision:snapshot.metadata.revision,ref:command.ref,oid:command.oid,...value};
 }else fail('INVALID_ARGUMENTS');
 if(stillAllowed()!==true)fail('ACCESS_DENIED');
 const current=await reader.lookup(namespace,slug,stillAllowed);
 if(!same(snapshot,current))fail('CONFLICT');
 if(stillAllowed()!==true)fail('ACCESS_DENIED');
 return result;
}
export function publicGitOrigin(value){
 try{const u=new URL(value);return u.origin===value&&u.protocol==='https:'&&
  !['veyrost.com','www.veyrost.com','account.veyrost.com','studio.veyrost.com'].includes(u.hostname.replace(/\.$/,''))}
 catch{return false}
}
export function createPublicNativeGitService({enabled=false,isolated=false,origin,reader,admit}={}){
 const response=status=>new Response(null,{status,headers:gitPublicHeaders});
 if(enabled!==true)return async()=>response(503);
 if(isolated!==true||!publicGitOrigin(origin)||typeof reader?.lookup!=='function'||typeof admit!=='function')throw Error('Isolated anonymous Git origin and admission required');
 let busy=0,pending=0,accepting=true;
 async function admission(request){
  if(pending>=4)return false;pending++;
  let timer;const task=Promise.resolve().then(()=>admit(request));
  task.then(()=>{pending--},()=>{pending--});
  try{return await Promise.race([task,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),3500)})])===true}
  finally{clearTimeout(timer)}
 }
 const service=async request=>{
  if(!accepting)return response(503);
  const url=new URL(request.url),match=/^\/public\/([a-z][a-z0-9-]{1,30}[a-z0-9])\/([a-z][a-z0-9-]{1,46}[a-z0-9])\.git\/(info\/refs|git-upload-pack)$/.exec(url.pathname);
  if(url.origin!==origin||url.hash||request.url.length>1024||!match||request.headers.has('cookie')||
   request.headers.has('authorization')||request.headers.has('origin'))return response(404);
  const [,namespace,slug,path]=match,advertise=path==='info/refs';
  if(advertise?(request.method!=='GET'||url.search!=='?service=git-upload-pack'):
   (request.method!=='POST'||url.search||request.headers.get('content-type')!=='application/x-git-upload-pack-request'))return response(400);
  if(request.headers.has('content-encoding'))return response(400);
  if(busy>=2)return response(503);
  busy++;const deadline=performance.now()+45000,alive=()=>accepting&&!request.signal.aborted&&performance.now()<deadline;
  try{
   if(!await admission(request)||!alive())return response(429);
   const snapshot=await reader.lookup(namespace,slug,alive);if(!snapshot)return response(404);
   const input=advertise?undefined:await readNativeGitBody(request,128*1024,5000);
   if(!alive())return response(503);
   const output=await nativeGitRead(snapshot,advertise,input);
   if(output.length>8*1024*1024||!alive())return response(503);
   const latest=await reader.lookup(namespace,slug,alive);
   if(!same(snapshot,latest)||!alive())return response(409);
   const bytes=advertise?Buffer.concat([packetLine('# service=git-upload-pack\n'),Buffer.from('0000'),output]):output;
   return new Response(bytes,{headers:{...gitPublicHeaders,'Content-Type':'application/x-git-upload-pack-'+(advertise?'advertisement':'result')}});
  }catch(error){return response(publicGitErrorCode(error)==='CAPACITY'?429:503)}
  finally{busy--}
 };
 service.stop=()=>{accepting=false};
 Object.defineProperties(service,{activeRequests:{get:()=>busy},pendingHostWork:{get:()=>pending}});
 return service;
}
