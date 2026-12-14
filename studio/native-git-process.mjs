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
let activeOperations=0;
function run(dir,args,input,{maxBuffer=8*1024*1024,conflict=false}={}){
 return new Promise((resolve,reject)=>{
  const remaining=Math.floor((deadlines.get(dir)||0)-performance.now());
  if(remaining<1){reject(Error('Git operation deadline'));return}
  // The pack scanner caps expanded objects; prlimit also bounds native parser
  // memory, CPU and individual files. The operator must isolate the process.
  let child,watchdog;
  const killGroup=()=>{if(child?.pid)try{process.kill(-child.pid,'SIGKILL')}catch{}};
  child=execFile('/usr/bin/prlimit',['--as=536870912','--cpu=8','--fsize=33554432','--nofile=64','--',
   'git',...flags,...args],{cwd:dir,encoding:'buffer',maxBuffer,detached:true,
    timeout:Math.min(10000,remaining),killSignal:'SIGKILL',env:{PATH:'/usr/local/bin:/usr/bin:/bin',HOME:dir,
     GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
     GIT_ALLOW_PROTOCOL:'',GIT_ATTR_NOSYSTEM:'1',LC_ALL:'C',
     GIT_AUTHOR_NAME:'VEYROST Studio',GIT_AUTHOR_EMAIL:'review@studio.veyrost.invalid',
     GIT_COMMITTER_NAME:'VEYROST Studio',GIT_COMMITTER_EMAIL:'review@studio.veyrost.invalid'}},
   (error,stdout)=>{
    clearTimeout(watchdog);killGroup();
    error?reject(Object.assign(Error('Git operation rejected'),
     error.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?{code:'CAPACITY'}:conflict&&error.code===1?{code:'CONFLICT'}:{})):resolve(stdout);
   });
  // Git can spawn pack-objects/index-pack. Terminate the whole private process
  // group so a timed-out parent cannot leave resource-consuming descendants.
  watchdog=setTimeout(killGroup,Math.min(10000,remaining));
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
 if(activeOperations>=2)throw Object.assign(Error('Native Git busy'),{code:'BUSY'});
 activeOperations++;
 let dir;
 try{
  dir=await mkdtemp(join(tmpdir(),'studio-native-git-'));
  deadlines.set(dir,performance.now()+30000);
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
 }finally{
  try{if(dir){deadlines.delete(dir);await rm(dir,{recursive:true,force:true})}}
  finally{activeOperations--}
 }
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

function reviewHeads(snapshot,pull){
 const {sourceRef,sourceOid,targetOid}=pull||{};
 if(typeof sourceRef!=='string'||sourceRef==='refs/heads/main'||
   !/^[0-9a-f]{40}$/.test(sourceOid)||!/^[0-9a-f]{40}$/.test(targetOid)||
   snapshot.refs[sourceRef]!==sourceOid||snapshot.refs['refs/heads/main']!==targetOid||sourceOid===targetOid)
  throw Object.assign(Error('Review changed'),{code:'CONFLICT'});
 return {sourceOid,targetOid};
}
export function nativeGitCompare(snapshot,pull){
 const {sourceOid,targetOid}=reviewHeads(snapshot,pull);
 return withRepository(snapshot,async dir=>{
  const commits=Number((await run(dir,['rev-list','--count',targetOid+'..'+sourceOid])).toString('ascii').trim());
  if(!Number.isSafeInteger(commits)||commits<1||commits>gitLimits.objects)throw Object.assign(Error('No review changes'),{code:'CONFLICT'});
  const common=(await run(dir,['merge-base',targetOid,sourceOid])).toString('ascii').trim();
  let result=sourceOid;
  if(common!==targetOid){
   result=(await run(dir,['merge-tree','--write-tree',targetOid,sourceOid],undefined,{conflict:true,maxBuffer:128*1024})).toString('ascii').split('\n')[0];
   if(!/^[0-9a-f]{40}$/.test(result))throw Error('Invalid merge tree');
  }
  // Compare the actual clean merge result against current main, including for
  // divergent branches. A tip-to-tip diff would misrepresent retained files.
  const bytes=await run(dir,['diff','--no-ext-diff','--no-textconv','--no-renames','--no-color','--unified=3',targetOid,result,'--'],undefined,{maxBuffer:128*1024});
  // Never silently replace invalid source bytes or truncate a review. Such
  // changes need a smaller or text-safe review before browser approval.
  let diff;
  try{diff=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{throw Object.assign(Error('Review requires valid UTF-8'),{code:'INVALID_ARGUMENTS'})}
  return {sourceOid,targetOid,commits,diff};
 });
}
export function nativeGitMerge(snapshot,pull){
 const {sourceOid,targetOid}=reviewHeads(snapshot,pull);
 if(!Number.isSafeInteger(pull.number)||pull.number<1||typeof pull.title!=='string'||pull.title.length>120||/[\x00-\x1f\x7f]/.test(pull.title))throw Error('Invalid review');
 return withRepository(snapshot,async dir=>{
  const common=(await run(dir,['merge-base',targetOid,sourceOid])).toString('ascii').trim();
  if(common===sourceOid)throw Object.assign(Error('Already merged'),{code:'CONFLICT'});
  let mergedOid=sourceOid;
  if(common!==targetOid){
   const result=await run(dir,['merge-tree','--write-tree',targetOid,sourceOid],undefined,{conflict:true,maxBuffer:128*1024});
   const tree=result.toString('ascii').split('\n')[0];
   if(!/^[0-9a-f]{40}$/.test(tree))throw Error('Invalid merge tree');
   mergedOid=(await run(dir,['commit-tree',tree,'-p',targetOid,'-p',sourceOid],
    'Merge pull request #'+pull.number+': '+pull.title+'\n')).toString('ascii').trim();
   if(!/^[0-9a-f]{40}$/.test(mergedOid))throw Error('Invalid merge commit');
  }
  await run(dir,['merge-base','--is-ancestor',targetOid,mergedOid]);
  await run(dir,['merge-base','--is-ancestor',sourceOid,mergedOid]);
  await run(dir,['update-ref','refs/heads/main',mergedOid,targetOid]);
  const value=await bundleAt(dir);
  if(Object.entries(snapshot.refs).some(([ref,id])=>ref!=='refs/heads/main'&&value.refs[ref]!==id)||
   Object.keys(value.refs).length!==Object.keys(snapshot.refs).length)throw Error('Merge ref boundary');
  return value;
 });
}
