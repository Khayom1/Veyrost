// Dedicated Node process, never loaded by the Studio or Account Worker.
// Only Git upload-pack. No checkout, hooks, user commands, or receive-pack.
import {execFile} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {cloudIdentity} from './cloud-repository-store.mjs';

const limit=128*1024;
async function packet(request){
 const chunks=[];
 let size=0;
 const reader=request.body?.getReader();
 if(!reader)throw Error();
 let timerExpired=false;
 const timer=setTimeout(()=>{timerExpired=true;void reader.cancel().catch(()=>{})},5000);
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.length;
   if(size>limit){void reader.cancel().catch(()=>{});throw Error()}
   chunks.push(value);
  }
  if(!size||timerExpired||request.signal.aborted)throw Error();
  return Buffer.concat(chunks,size);
 }finally{clearTimeout(timer);reader.releaseLock()}
}

function git(dir,args,input){
 return new Promise((resolve,reject)=>{
  const child=execFile('git',['-c','core.hooksPath=/dev/null','-c','pack.threads=1',
   '-c','pack.windowMemory=8m','-c','pack.deltaCacheSize=8m',...args],{
    cwd:dir,encoding:'buffer',maxBuffer:8*1024*1024,timeout:8000,killSignal:'SIGKILL',
    env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:dir,GIT_CONFIG_NOSYSTEM:'1',
     GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:''}
   },(error,bytes)=>error?reject(Error('Git unavailable')):resolve(bytes));
  child.stdin.on('error',()=>reject(Error('Git input failed')));
  child.stdin.end(input);
 });
}

export function createGitReader({origin,store,authorize,admit,isolated=false}){
 if(isolated!==true||new URL(origin).origin!==origin||!origin.startsWith('https://')||
    [authorize,admit,store?.execute].some(f=>typeof f!=='function'))throw Error('Isolated Git service required');
 let busy=0;
 return async request=>{
  const url=new URL(request.url);
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"};
  const deny=status=>new Response(null,{status,headers:status===401?{...headers,'WWW-Authenticate':'Basic realm="VEYROST Studio"'}:headers});
  const match=/^\/git\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.git\/(info\/refs|git-upload-pack)$/.exec(url.pathname);
  if(!match||url.origin!==origin||request.headers.has('cookie'))return deny(404);
  const [,repositoryId,path]=match,advertise=path==='info/refs';
  if(advertise?request.method!=='GET'||url.search!=='?service=git-upload-pack':
   request.method!=='POST'||url.search||request.headers.get('content-type')!=='application/x-git-upload-pack-request'||
   request.headers.has('content-encoding')||Number(request.headers.get('content-length'))>limit)return deny(400);
  if(busy>=2)return deny(503);
  busy++;
  let dir;
  try{
   if(await admit(request,repositoryId)!==true)return deny(429);
   const auth=request.headers.get('authorization')||'';
   if(!/^Basic [A-Za-z0-9+/]{4,256}={0,2}$/.test(auth))return deny(401);
   const credentials=/^studio:([a-zA-Z0-9_-]{43})$/.exec(atob(auth.slice(6)));
   if(!credentials)return deny(401);
   const verify=async()=>{
    const grant=await authorize(credentials[1]);
    const now=Date.now();
    if(grant?.repositoryId!==repositoryId||grant.scope!=='git:read'||grant.revoked!==false||
       !Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=now||grant.expiresAt>now+300000)return null;
    return cloudIdentity(grant.identity,now);
   };
   const session=await verify();
   if(!session)return deny(401);
   const input=advertise?null:await packet(request);
   const repo=await store.execute(session,{action:'get',repositoryId});
   if(!repo.ok)return deny(404);
   const snapshot=await store.execute(session,{action:'export_repository',repositoryId,expectedRevision:repo.revision});
   if(!snapshot.ok)return deny(409);
   dir=await mkdtemp(join(tmpdir(),'studio-git-'));
   await git(dir,['init','--bare','--template=','--initial-branch=main','.']);
   await git(dir,['fast-import','--quiet'],snapshot.stream);
   await git(dir,['fsck','--strict','--no-progress']);
   const data=await git(dir,['upload-pack','--stateless-rpc',...(advertise?['--advertise-refs']:[]),'.'],input);
   // Packing can outlast a session or a grant. Recheck the live Account
   // binding through the store before releasing any bytes.
   if(request.signal.aborted)return deny(400);
   const current=await store.execute(session,{action:'get',repositoryId});
   if(!current.ok)return deny(401);
   if(current.revision!==repo.revision)return deny(409);
   const stillLive=await verify();
   if(!stillLive||stillLive.ownerId!==session.ownerId||stillLive.sessionId!==session.sessionId)return deny(401);
   headers['Content-Type']='application/x-git-upload-pack-'+(advertise?'advertisement':'result');
   return new Response(advertise?Buffer.concat([Buffer.from('001e# service=git-upload-pack\n0000'),data]):data,{headers});
  }catch{return deny(503)}
  finally{
   try{if(dir)await rm(dir,{recursive:true,force:true})}finally{busy--}
  }
 };
}
