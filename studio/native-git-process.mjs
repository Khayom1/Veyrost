// Linux-only isolated Node backend. Never import this module into a Worker.
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gitLimits,gitRefs,inspectGitBundle,receiveCommand,gitBranch} from './native-git-pack.mjs';

import {validateGitWorkspaceRead,gitWorkspacePath} from './native-git-workspace-policy.mjs';
import {validDraftChanges,draftText,draftMessage,draftChangeInput,draftLimits} from './native-git-draft-policy.mjs';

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

const workspaceError=code=>Object.assign(Error('Git workspace request rejected'),{code});
const workspaceText=bytes=>{
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch{throw workspaceError('INVALID_ARGUMENTS')}
};
async function workspaceTree(dir,oid){
 const bytes=await run(dir,['ls-tree','-r','-t','-z','-l',oid],undefined,{maxBuffer:512*1024});
 const records=workspaceText(bytes).split('\0');if(records.pop()!=='')throw workspaceError('INTEGRITY');
 if(records.length>2048)throw workspaceError('CAPACITY');
 const entries=records.map(record=>{
  const row=/^([0-7]{6}) (blob|tree|commit) ([0-9a-f]{40}) +(-|[0-9]+)\t([\s\S]+)$/.exec(record);
  if(!row||!gitWorkspacePath(row[5]))throw workspaceError('INVALID_ARGUMENTS');
  const size=row[4]==='-'?null:Number(row[4]);
  if(size!==null&&(!Number.isSafeInteger(size)||size>gitLimits.object))throw workspaceError('CAPACITY');
  return {path:row[5],name:row[5].split('/').at(-1),mode:row[1],type:row[2],oid:row[3],size,
   kind:row[1]==='040000'?'directory':['100644','100755'].includes(row[1])?'file':
    row[1]==='120000'?'symlink':row[1]==='160000'?'submodule':'unsupported'};
 });
 if(new Set(entries.map(row=>row.path)).size!==entries.length)throw workspaceError('INTEGRITY');
 return entries;
}
async function workspaceCommit(dir,oid){
 const raw=workspaceText(await run(dir,['cat-file','commit',oid],undefined,{maxBuffer:gitLimits.object}));
 const split=raw.indexOf('\n\n');if(split<0)throw workspaceError('INTEGRITY');
 const header=raw.slice(0,split).split('\n'),message=raw.slice(split+2);
 const tree=header.find(line=>line.startsWith('tree '))?.slice(5);
 const parents=header.filter(line=>line.startsWith('parent ')).map(line=>line.slice(7));
 const person=prefix=>{
  const value=header.find(line=>line.startsWith(prefix+' '))?.slice(prefix.length+1);
  const match=/^(.*) <[^>]*> (-?[0-9]+) ([+-][0-9]{4})$/.exec(value||'');
  if(!match||match[1].length>512||!Number.isSafeInteger(Number(match[2])))throw workspaceError('INVALID_ARGUMENTS');
  // Git bytes are preserved in the repository; summary UI does not extract email.
  return {name:match[1],time:Number(match[2]),zone:match[3]};
 };
 if(!/^[0-9a-f]{40}$/.test(tree)||parents.some(p=>!/^[0-9a-f]{40}$/.test(p)))throw workspaceError('INTEGRITY');
 if(parents.length>32||Buffer.byteLength(message)>16384)throw workspaceError('CAPACITY');
 return {oid,tree,parents,author:person('author'),committer:person('committer'),message};
}
async function workspaceDiff(dir,oid,base){
 const common=['--no-ext-diff','--no-textconv','--no-renames','--no-color','--unified=3'];
 const args=base?['diff',...common,base,oid,'--']:
  ['diff-tree','--root','-r','--no-commit-id','-p',...common,oid,'--'];
 return workspaceText(await run(dir,args,undefined,{maxBuffer:128*1024}));
}
export function nativeGitWorkspaceRead(snapshot,data){
 validateGitWorkspaceRead(data);
 const tip=snapshot?.refs?.[data.ref];
 if(!/^[0-9a-f]{40}$/.test(tip))throw workspaceError('INVALID_ARGUMENTS');
 return withRepository(snapshot,async dir=>{
  // Never feed user rev expressions into Git or read an unreachable object.
  await run(dir,['merge-base','--is-ancestor',data.oid,tip],undefined,{conflict:true});
  if(data.operation==='history'){
   const ids=workspaceText(await run(dir,['--literal-pathspecs','log','--format=%H','--full-history',
    '--no-renames','--max-count=26','--skip='+data.offset,data.oid,'--',...(data.path?[data.path]:[])],undefined,{maxBuffer:2048}))
    .trim().split('\n').filter(Boolean);
   if(ids.some(id=>!/^[0-9a-f]{40}$/.test(id)))throw workspaceError('INTEGRITY');
   const commits=[];
   for(const id of ids.slice(0,25))commits.push(await workspaceCommit(dir,id));
   return {commits,nextOffset:ids.length>25?data.offset+25:null};
  }
  if(data.operation==='commit'){
   const commit=await workspaceCommit(dir,data.oid);
   return {commit,diff:await workspaceDiff(dir,data.oid,commit.parents[0])};
  }
  if(data.operation==='compare'){
   await run(dir,['merge-base','--is-ancestor',data.baseOid,data.oid],undefined,{conflict:true});
   return {baseOid:data.baseOid,diff:await workspaceDiff(dir,data.oid,data.baseOid)};
  }
  const entries=await workspaceTree(dir,data.oid);
  if(data.operation==='tree'){
   if(data.path&&!entries.some(row=>row.path===data.path&&row.kind==='directory'))throw workspaceError('INVALID_ARGUMENTS');
   const prefix=data.path?data.path+'/':'';
   const children=entries.filter(row=>row.path.startsWith(prefix)&&!row.path.slice(prefix.length).includes('/'));
   const page=children.slice(data.offset,data.offset+128);
   return {path:data.path,entries:page,nextOffset:children.length>data.offset+128?data.offset+128:null,
    total:children.length};
  }
  if(data.operation==='search'){
   // Fixed-string object-store search never checks out files or invokes
   // external filters. A NUL path list avoids ambiguous line/colon parsing.
   let bytes;
   try{
    bytes=await run(dir,['grep','--no-textconv','--threads=1','--no-color','-I','-l','-z','-F','-e',data.query,data.oid,'--'],undefined,{maxBuffer:512*1024,conflict:true});
   }catch(error){if(error.code==='CONFLICT')return {matches:[]};throw error}
   const names=workspaceText(bytes).split('\0');if(names.pop()!=='')throw workspaceError('INTEGRITY');
   if(names.length>200)throw workspaceError('CAPACITY');
   const matches=[];
   for(const name of names){
    const prefix=data.oid+':';
    if(!name.startsWith(prefix))throw workspaceError('INTEGRITY');
    const path=name.slice(prefix.length),entry=entries.find(row=>row.path===path);
    if(!entry)throw workspaceError('INTEGRITY');
    if(entry.kind!=='file')continue;
    const content=workspaceText(await run(dir,['cat-file','blob',entry.oid],undefined,{maxBuffer:gitLimits.object}));
    let line=0;
    for(const text of content.split('\n')){
     line++;
     if(!text.includes(data.query))continue;
     if(matches.length>=200||Buffer.byteLength(text)>8192)throw workspaceError('CAPACITY');
     matches.push({path,oid:entry.oid,line,text});
    }
   }
   return {matches};
  }
  const entry=entries.find(row=>row.path===data.path);
  if(!entry||entry.kind!=='file')throw workspaceError('INVALID_ARGUMENTS');
  const bytes=await run(dir,['cat-file','blob',entry.oid],undefined,{maxBuffer:gitLimits.object});
  if(bytes.length!==entry.size)throw workspaceError('INTEGRITY');
  if(data.operation==='raw')return {oid:entry.oid,bytes};
  let text=null,binary=bytes.includes(0);
  if(!binary)try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{binary=true}
  const renderable=!binary&&bytes.length<=256*1024;
  return {entry,binary,renderable,text:renderable?text:null};
 });
}


// Fixed publication inventory operation. No caller-selected command or callback
// is exported. Scan every unpacked object, including any unreachable object;
// inspecting only current files would miss credentials retained in Git history.
export function nativeGitPublicationObjects(snapshot){
 return withRepository(snapshot,async dir=>{
  const bytes=await run(dir,['cat-file','--batch-all-objects','--batch'],undefined,
   {maxBuffer:gitLimits.expanded+gitLimits.objects*160});
  const objects=[];let offset=0,expanded=0;
  while(offset<bytes.length){
   const newline=bytes.indexOf(10,offset);
   if(newline<offset||newline-offset>120)throw workspaceError('INTEGRITY');
   const header=/^([0-9a-f]{40}) (blob|tree|commit|tag) ([0-9]+)$/.exec(bytes.subarray(offset,newline).toString('ascii'));
   const size=header&&Number(header[3]);offset=newline+1;
   if(!header||!Number.isSafeInteger(size)||size<0||size>gitLimits.object||
    objects.length>=gitLimits.objects||(expanded+=size)>gitLimits.expanded)throw workspaceError('CAPACITY');
   if(offset+size>=bytes.length||bytes[offset+size]!==10)throw workspaceError('INTEGRITY');
   objects.push({oid:header[1],type:header[2],bytes:bytes.subarray(offset,offset+size)});
   offset+=size+1;
  }
  if(!objects.length)throw workspaceError('INTEGRITY');
  return {objects,expandedBytes:expanded};
 });
}


// Fixed canonical draft plumbing. The draft adapter supplies validated intent;
// this operation never checks out files, executes hooks, follows a submodule,
// applies attributes/filters, or accepts a caller-selected command.
export function nativeGitDraft(snapshot,{ref,oid,changes,stagedOnly=false,message=null}){
 const normalized=Array.isArray(changes)&&changes.every(c=>Object.hasOwn(c||{},'mode'));
 if(!gitBranch(ref)||ref==='refs/heads/main'||!/^[0-9a-f]{40}$/.test(oid)||
  snapshot?.refs?.[ref]!==oid||!validDraftChanges(changes,normalized)||
  typeof stagedOnly!=='boolean'||(message!==null&&!draftMessage(message)))throw workspaceError('INVALID_ARGUMENTS');
 return withRepository(snapshot,async dir=>{
  const entries=await workspaceTree(dir,oid);
  async function normalize(input,baseEntries,expectMetadata){
   const byPath=new Map(baseEntries.map(e=>[e.path,e])),result=[];
   for(const change of input){
    const entry=byPath.get(change.path);
    if(change.kind==='create'?Boolean(entry):entry?.kind!=='file')throw workspaceError('INVALID_ARGUMENTS');
    const mode=entry?.mode||'100644',baseOid=entry?.oid||null;
    if(expectMetadata&&(change.mode!==mode||change.baseOid!==baseOid))throw workspaceError('CONFLICT');
    if(entry&&change.content!==null){
     if(entry.size>draftLimits.fileBytes)throw workspaceError('CAPACITY');
     const original=await run(dir,['cat-file','blob',entry.oid],undefined,{maxBuffer:draftLimits.fileBytes});
     if(original.length!==entry.size||!draftText(workspaceText(original)))throw workspaceError('INVALID_ARGUMENTS');
    }
    result.push({...draftChangeInput(change),mode,baseOid,staged:expectMetadata?change.staged:false});
   }
   const removed=new Set(result.filter(c=>c.kind!=='create').map(c=>c.path));
   const paths=baseEntries.filter(e=>e.kind!=='directory'&&!removed.has(e.path)).map(e=>e.path);
   for(const c of result)if(c.kind!=='remove')paths.push(c.kind==='rename'?c.target:c.path);
   const leaves=new Set(paths);
   if(leaves.size!==paths.length||paths.some(p=>{const parts=p.split('/');return parts.some((_,i)=>i>0&&leaves.has(parts.slice(0,i).join('/')));}))throw workspaceError('CONFLICT');
   const allPaths=new Set();
   for(const path of paths){const parts=path.split('/');for(let i=1;i<=parts.length;i++)allPaths.add(parts.slice(0,i).join('/'));}
   if(allPaths.size>2048||!validDraftChanges(result,true))throw workspaceError('CAPACITY');
   return result;
  }
  const all=await normalize(changes,entries,normalized);
  const selected=message!==null||stagedOnly?all.filter(c=>c.staged):all;
  if(message!==null&&!selected.length)throw workspaceError('INVALID_ARGUMENTS');
  // Validate the staged subset independently: an unstaged removal cannot make
  // a staged rename safe. A rename itself is one indivisible staging unit.
  await normalize(selected,entries,true);
  await run(dir,['read-tree','--no-recurse-submodules',oid]);
  const index=[];
  for(const c of selected)if(c.kind!=='create')index.push('0 '+'0'.repeat(40)+'\t'+c.path+'\0');
  for(const c of selected){
   if(c.kind==='remove')continue;
   let object=c.baseOid;
   if(c.content!==null)object=(await run(dir,['hash-object','-w','--stdin','--no-filters'],Buffer.from(c.content,'utf8'),{maxBuffer:128})).toString('ascii').trim();
   if(!/^[0-9a-f]{40}$/.test(object||''))throw workspaceError('INTEGRITY');
   index.push(c.mode+' '+object+'\t'+(c.kind==='rename'?c.target:c.path)+'\0');
  }
  if(index.length)await run(dir,['update-index','-z','--index-info'],index.join(''),{maxBuffer:1024});
  const tree=(await run(dir,['write-tree'],undefined,{maxBuffer:128})).toString('ascii').trim();
  if(!/^[0-9a-f]{40}$/.test(tree))throw workspaceError('INTEGRITY');
  const diff=workspaceText(await run(dir,['diff','--cached','--no-ext-diff','--no-textconv','--no-renames',
   '--no-color','--unified=3',oid,'--'],undefined,{maxBuffer:draftLimits.diffBytes}));
  if(message===null)return {changes:all,diff};
  if(!diff)throw workspaceError('INVALID_ARGUMENTS');
  const next=(await run(dir,['commit-tree',tree,'-p',oid],message.trim()+'\n',{maxBuffer:128})).toString('ascii').trim();
  if(!/^[0-9a-f]{40}$/.test(next))throw workspaceError('INTEGRITY');
  await run(dir,['update-ref',ref,next,oid]);
  const remainingChanges=await normalize(all.filter(c=>!c.staged),await workspaceTree(dir,next),true);
  const value=await bundleAt(dir);
  if(value.refs[ref]!==next||Object.keys(value.refs).length!==Object.keys(snapshot.refs).length||
   Object.entries(snapshot.refs).some(([name,id])=>name!==ref&&value.refs[name]!==id))throw workspaceError('INTEGRITY');
  return {...value,command:{ref,old:oid,next},remainingChanges};
 });
}


// Explicit create-only branch operation, pinned to an existing canonical tip.
// No history is synthesized and no existing/protected branch can be replaced.
export function nativeGitDraftBranch(snapshot,{ref,baseRef,baseOid}){
 if(!gitBranch(ref)||ref==='refs/heads/main'||!gitBranch(baseRef)||!/^[0-9a-f]{40}$/.test(baseOid)||
  snapshot?.refs?.[baseRef]!==baseOid)throw workspaceError('INVALID_ARGUMENTS');
 if(Object.hasOwn(snapshot.refs,ref))throw workspaceError('CONFLICT');
 const expected={...snapshot.refs,[ref]:baseOid};
 if(Object.keys(expected).length>gitLimits.refs)throw workspaceError('CAPACITY');
 if(!gitRefs(expected))throw workspaceError('INVALID_ARGUMENTS');
 return withRepository(snapshot,async dir=>{
  await run(dir,['update-ref',ref,baseOid,'0'.repeat(40)]);
  const value=await bundleAt(dir);
  if(Object.keys(value.refs).length!==Object.keys(expected).length||
   Object.entries(expected).some(([name,oid])=>value.refs[name]!==oid))throw workspaceError('INTEGRITY');
  return {...value,command:{ref,old:'0'.repeat(40),next:baseOid}};
 });
}


// Ref lifecycle changes are prepared only in this isolated temporary object
// store. Public canonical atomicity is provided by the later SQL publication.
// Receive-pack continues to reject ref deletion and protected-branch writes.
export function nativeGitBranchLifecycle(snapshot,intent){
 const {kind,ref,oid,newRef,mainOid}=intent||{};
 const id=v=>typeof v==='string'&&/^[0-9a-f]{40}$/.test(v);
 if(!['rename','delete','restore'].includes(kind)||!gitBranch(ref)||!id(oid)||!id(mainOid)||
  !gitRefs(snapshot?.refs)||snapshot.refs['refs/heads/main']!==mainOid||
  !Array.isArray(snapshot.protectedRefs)||typeof snapshot.archived!=='boolean'||
  (kind==='rename'?(!gitBranch(newRef)||newRef===ref):newRef!==null))throw workspaceError('INVALID_ARGUMENTS');
 if(snapshot.archived)throw workspaceError('ARCHIVED');
 if(ref==='refs/heads/main'||snapshot.protectedRefs.includes(ref)||
  kind==='rename'&&(newRef==='refs/heads/main'||snapshot.protectedRefs.includes(newRef)))throw workspaceError('BRANCH_PROTECTED');
 if(kind!=='restore'&&snapshot.refs[ref]!==oid)throw workspaceError('CONFLICT');
 const destination=kind==='rename'?newRef:kind==='restore'?ref:null;
 if(destination&&Object.keys(snapshot.refs).some(name=>name===destination||
  name.startsWith(destination+'/')||destination.startsWith(name+'/')))throw workspaceError('BRANCH_NAME_TAKEN');
 const expected={...snapshot.refs};
 if(kind==='restore')expected[ref]=oid;
 else{
  delete expected[ref];
  if(kind==='rename')expected[newRef]=oid;
 }
 if(Object.keys(expected).length>gitLimits.refs)throw workspaceError('CAPACITY');
 if(!gitRefs(expected))throw workspaceError('INVALID_ARGUMENTS');
 return withRepository(snapshot,async dir=>{
  if(kind!=='rename'){
   try{await run(dir,['merge-base','--is-ancestor',oid,mainOid],undefined,{conflict:true,maxBuffer:1024});}
   catch(error){
    if(error.code==='CONFLICT')throw workspaceError(kind==='delete'?'BRANCH_UNMERGED':'BRANCH_RECEIPT_INVALID');
    throw error;
   }
  }
  const commands=['start','verify refs/heads/main '+mainOid];
  if(kind==='rename')commands.push('create '+newRef+' '+oid,'delete '+ref+' '+oid);
  else if(kind==='delete')commands.push('delete '+ref+' '+oid);
  else commands.push('create '+ref+' '+oid);
  commands.push('prepare','commit');
  await run(dir,['update-ref','--no-deref','--stdin'],commands.join('\n')+'\n',{maxBuffer:2048,conflict:true});
  const value=await bundleAt(dir);
  if(Object.keys(value.refs).length!==Object.keys(expected).length||
   Object.entries(expected).some(([name,valueOid])=>value.refs[name]!==valueOid))throw workspaceError('INTEGRITY');
  return {...value,intent:{kind,ref,oid,newRef,mainOid}};
 });
}

// Trusted change-link reads use only exact stored OIDs/current refs. They never
// export source bytes or mutate Git, and stay inside the existing native bounds.
export async function nativeGitChangeLinkRead(snapshot,request){
 const validOid=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value);
 if(!snapshot||!gitRefs(snapshot.refs)||!request||typeof request!=='object'||Array.isArray(request))
  throw workspaceError('INVALID_ARGUMENTS');
 if(request.kind==='history'){
  if(!gitBranch(request.ref)||!validOid(request.tipOid)||snapshot.refs[request.ref]!==request.tipOid||
   !Number.isSafeInteger(request.offset)||request.offset<0||request.offset>2048)
   throw workspaceError('INVALID_ARGUMENTS');
  const value=await nativeGitWorkspaceRead(snapshot,{action:'workspaceRead',repositoryId:snapshot.repositoryId,
   revision:snapshot.revision,ref:request.ref,oid:request.tipOid,operation:'history',path:'',offset:request.offset});
  const subject=message=>{
   const first=message.split(/[\r\n]/,1)[0].replace(/[\x00-\x1f\x7f-\x9f]/g,' ');let result='',size=0;
   for(const point of first){const bytes=Buffer.byteLength(point);if(size+bytes>256)break;result+=point;size+=bytes;}
   return result;
  };
  return {commits:value.commits.map(commit=>({oid:commit.oid,subject:subject(commit.message)})),nextOffset:value.nextOffset};
 }
 if(!['attach','resolve'].includes(request.kind)||!validOid(request.oid)||
  request.kind==='attach'&&(!gitBranch(request.ref)||!validOid(snapshot.refs[request.ref])))
  throw workspaceError('INVALID_ARGUMENTS');
 return withRepository(snapshot,async dir=>{
  // Batch-check distinguishes a missing object from a process failure. Success
  // still requires the actual exact object's cat-file -t result to be commit.
  const entry=(await run(dir,['cat-file','--batch-check=%(objectname) %(objecttype)'],
   Buffer.from(request.oid+'\n'),{maxBuffer:256})).toString('ascii').trim();
  if(entry===request.oid+' missing'||entry!==request.oid+' commit'){
   if(entry!==request.oid+' missing'&&!new RegExp('^'+request.oid+' (blob|tree|tag)$').test(entry))throw workspaceError('INTEGRITY');
   if(request.kind==='attach')throw workspaceError('CONFLICT');
   return null;
  }
  if((await run(dir,['cat-file','-t',request.oid],undefined,{maxBuffer:64})).toString('ascii').trim()!=='commit')
   throw workspaceError('INTEGRITY');
  const refs=request.kind==='attach'?[request.ref]:
   ['refs/heads/main',...Object.keys(snapshot.refs).filter(ref=>ref!=='refs/heads/main').sort()];
  for(const ref of refs){
   try{await run(dir,['merge-base','--is-ancestor',request.oid,snapshot.refs[ref]],undefined,{conflict:true,maxBuffer:1024});}
   catch(error){if(error?.code==='CONFLICT')continue;throw error;}
   return {oid:request.oid,ref,tipOid:snapshot.refs[ref]};
  }
  if(request.kind==='attach')throw workspaceError('CONFLICT');
  return null;
 });
}
