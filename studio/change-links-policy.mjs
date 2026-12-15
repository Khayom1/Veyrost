import {GitStoreError,gitUuid} from './native-git-store.mjs';
import {gitOid,gitBranch} from './native-git-pack.mjs';

export const changeLinksLimits=Object.freeze({activePerIssue:16,lifetimePerIssue:32,lifetimePerRepository:256,
 lifetimeGlobal:1024,page:16,requestBytes:4096,responseBytes:65536});
const fail=()=>{throw new GitStoreError('INVALID_ARGUMENTS')};
const integer=(v,max,min=1)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const exact=(v,required,optional=[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
 required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const scope=['orgId','projectId','issueId','projectRevision','issueRevision'];
const scoped=v=>scope.slice(0,3).every(k=>gitUuid(v[k]))&&integer(v.projectRevision,4096)&&integer(v.issueRevision,4096);
const repository=v=>gitUuid(v.repositoryId)&&integer(v.repositoryRevision,128);
const cursor=(v,k)=>!Object.hasOwn(v,k)||v[k]===null||gitUuid(v[k]);
export function validateChangeLinksAction(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||typeof v.action!=='string')fail();
 const shape=(keys=[],optional=[])=>exact(v,['action',...keys],optional);
 let valid=false;
 switch(v.action){
  case 'capability':valid=shape();break;
  case 'issueLinks':valid=shape(scope,['cursor'])&&scoped(v)&&cursor(v,'cursor');break;
  case 'repositories':valid=shape(scope,['after'])&&scoped(v)&&cursor(v,'after');break;
  case 'targetLinks':
   valid=['commit','pull'].includes(v.kind)&&shape(['repositoryId','repositoryRevision','kind',v.kind==='commit'?'oid':'pullId'],['cursor'])&&
    repository(v)&&cursor(v,'cursor')&&(v.kind==='commit'?gitOid(v.oid):gitUuid(v.pullId));break;
  case 'candidates':
   valid=scoped(v)&&repository(v)&&(v.kind==='commit'?
    shape([...scope,'kind','repositoryId','repositoryRevision','ref','tipOid','offset'])&&gitBranch(v.ref)&&gitOid(v.tipOid)&&integer(v.offset,2048,0):
    v.kind==='pull'&&shape([...scope,'kind','repositoryId','repositoryRevision']));break;
  case 'attachCommit':
   valid=shape([...scope,'repositoryId','repositoryRevision','ref','oid','operationId'])&&scoped(v)&&repository(v)&&
    gitBranch(v.ref)&&gitOid(v.oid)&&gitUuid(v.operationId);break;
  case 'attachPull':
   valid=shape([...scope,'repositoryId','repositoryRevision','pullId','reviewEpoch','sourceOid','targetOid','operationId'])&&
    scoped(v)&&repository(v)&&gitUuid(v.pullId)&&integer(v.reviewEpoch,128)&&gitOid(v.sourceOid)&&gitOid(v.targetOid)&&gitUuid(v.operationId);break;
  case 'remove':valid=shape(['linkId','revision','operationId'])&&gitUuid(v.linkId)&&integer(v.revision,2)&&gitUuid(v.operationId);break;
  case 'outcome':valid=shape(['operationId'])&&gitUuid(v.operationId);break;
  case 'resolve':valid=shape(['linkId'])&&gitUuid(v.linkId);break;
 }
 if(!valid)fail();
 try{if(Buffer.byteLength(JSON.stringify(v))>changeLinksLimits.requestBytes)fail();}catch{fail()}
 return v;
}

export function decodeChangeLinksRequest(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength===0)fail();
 if(bytes.byteLength>changeLinksLimits.requestBytes)throw new GitStoreError('CAPACITY');
 let source,value;
 try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);value=JSON.parse(source);}catch{fail()}
 // All permitted requests are flat objects. Scan actual JSON string tokens so
 // duplicate property names cannot be silently replaced by JSON.parse.
 const seen=new Set();
 for(let i=0;i<source.length;i++){
  if(source[i]!=='"')continue;
  const start=i;let escaped=false;
  for(i++;i<source.length;i++){
   const c=source[i];
   if(escaped){escaped=false;continue}
   if(c==='\\'){escaped=true;continue}
   if(c==='"')break;
  }
  let next=i+1;while(/\s/.test(source[next]||'')&&next<source.length)next++;
  if(source[next]===':'){
   let key;try{key=JSON.parse(source.slice(start,i+1));}catch{fail()}
   if(seen.has(key))fail();seen.add(key);
  }
 }
 return validateChangeLinksAction(value);
}
