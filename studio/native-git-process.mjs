// Linux-only isolated Node backend. Never import this module into a Worker.
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gitLimits,gitRefs,inspectGitBundle,receiveCommand} from './native-git-pack.mjs';

const flags=['-c','core.hooksPath=/dev/null','-c','core.logAllRefUpdates=false',
 '-c','gc.auto=0','-c','maintenance.auto=false','-c','pack.threads=1',
 '-c','pack.windowMemory=8m','-c','pack.deltaCacheSize=8m','-c','pack.window=0',
 '-c','receive.fsckObjects=true','-c','transfer.fsckObjects=true',
 '-c','receive.maxInputSize='+gitLimits.bundle,'-c','receive.denyNonFastForwards=true',
 '-c','receive.denyDeletes=true','-c','receive.advertisePushOptions=false',
 '-c','uploadpack.allowAnySHA1InWant=false','-c','uploadpack.allowReachableSHA1InWant=false',
 '-c','uploadpack.allowTipSHA1InWant=false','-c','protocol.version=0'];
const deadlines=new Map();
function run(dir,args,input){
 return new Promise((resolve,reject)=>{
  const remaining=Math.floor((deadlines.get(dir)||0)-performance.now());
  if(remaining<1){reject(Error('Git operation deadline'));return}
  // The pack scanner caps expanded objects; prlimit also bounds native parser
  // memory, CPU and individual files. The operator must isolate the process.
  const child=execFile('/usr/bin/prlimit',['--as=536870912','--cpu=8','--fsize=33554432','--nofile=64','--',
   'git',...flags,...args],{cwd:dir,encoding:'buffer',maxBuffer:8*1024*1024,
    timeout:Math.min(10000,remaining),killSignal:'SIGKILL',env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:dir,
     GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
     GIT_ALLOW_PROTOCOL:'',GIT_ATTR_NOSYSTEM:'1',LC_ALL:'C'}},
   (error,stdout)=>error?reject(Error('Git operation rejected')):resolve(stdout));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
async function refsAt(dir){
 const data=(await run(dir,['for-each-ref','--format=%(refname) %(objectname)'])).toString('utf8').trim();
 const refs={};
 for(const line of data.split('\n')){
  const [name,id,...extra]=line.split(' ');
  if(extra.length||Object.hasOwn(refs,name))throw Error('Invalid Git refs');
  refs[name]=id;
 }
 if(!gitRefs(refs))throw Error('Invalid Git refs');
 return refs;
}
async function verifyObjects(dir){
 await run(dir,['fsck','--strict','--no-reflogs','--no-progress']);
 const data=(await run(dir,['cat-file','--batch-all-objects','--batch-check=%(objectname) %(objecttype) %(objectsize)'])).toString('utf8').trim().split('\n');
 let bytes=0;
 if(data.length>gitLimits.objects)throw Error('Git object quota');
 for(const row of data){
  const match=/^[0-9a-f]{40} (blob|tree|commit|tag) ([0-9]+)$/.exec(row);
  const size=match&&Number(match[2]);
  if(!match||!Number.isSafeInteger(size)||size>gitLimits.object)throw Error('Git object quota');
  bytes+=size;
  if(bytes>gitLimits.expanded)throw Error('Git expanded quota');
 }
}
async function bundleAt(dir){
 const refs=await refsAt(dir);
 await verifyObjects(dir);
 await run(dir,['bundle','create','--version=2','candidate.bundle','--all']);
 const bundle=await readFile(join(dir,'candidate.bundle'));
 inspectGitBundle(bundle,refs);
 return {bundle,refs};
}
async function withRepository(snapshot,fn){
 const dir=await mkdtemp(join(tmpdir(),'studio-native-git-'));
 deadlines.set(dir,performance.now()+30000);
 try{
  await run(dir,['init','--bare','--template=','--initial-branch=main','.']);
  if(snapshot){
   inspectGitBundle(snapshot.bundle,snapshot.refs);
   await writeFile(join(dir,'source.bundle'),snapshot.bundle,{mode:0o600});
   await run(dir,['bundle','verify','source.bundle']);
   await run(dir,['bundle','unbundle','source.bundle']);
   for(const [name,id] of Object.entries(snapshot.refs))await run(dir,['update-ref',name,id]);
   await verifyObjects(dir);
  }
  return await fn(dir);
 }finally{deadlines.delete(dir);await rm(dir,{recursive:true,force:true})}
}
export function initialGitRepository(){
 return withRepository(null,async dir=>{
  const text='# Git repository\n\nPrivate VEYROST Studio repository.\n';
  const stream='commit refs/heads/main\ncommitter VEYROST Studio <repository@studio.veyrost.invalid> 0 +0000\n'+
   'data 14\nInitial commit\nM 100644 inline README.md\ndata '+Buffer.byteLength(text)+'\n'+text+'\n\ndone\n';
  await run(dir,['fast-import','--quiet'],stream);
  return bundleAt(dir);
 });
}
export function nativeGitRead(snapshot,advertise,input){
 return withRepository(snapshot,dir=>run(dir,['upload-pack','--stateless-rpc',...(advertise?['--advertise-refs']:[]),'.'],input));
}
export function nativeGitAdvertise(snapshot){
 return withRepository(snapshot,dir=>run(dir,['receive-pack','--stateless-rpc','--advertise-refs','.']));
}
export function nativeGitReceive(snapshot,input){
 const command=receiveCommand(input);
 if(command.old!==(snapshot.refs[command.ref]||'0'.repeat(40)))throw Error('Stale Git ref');
 return withRepository(snapshot,async dir=>{
  const response=await run(dir,['receive-pack','--stateless-rpc','.'],input);
  const refs=await refsAt(dir);
  if(refs[command.ref]!==command.next||Object.entries(snapshot.refs).some(([name,id])=>name!==command.ref&&refs[name]!==id)||
     Object.keys(refs).some(name=>name!==command.ref&&!Object.hasOwn(snapshot.refs,name)))throw Error('Git update rejected');
  // Explicit ancestry check also protects branch creation based on repository
  // history. There can be no unrelated replacement history or orphan root.
  await run(dir,['merge-base','--is-ancestor',command.old==='0'.repeat(40)?snapshot.refs['refs/heads/main']:command.old,command.next]);
  const next=await bundleAt(dir);
  return {...next,response,command};
 });
}
