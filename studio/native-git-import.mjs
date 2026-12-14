import {createHash} from 'node:crypto';
import {GitStoreError,gitUuid,nativeGitIdentity} from './native-git-store.mjs';
import {gitLimits,gitRefs,inspectGitBundle} from './native-git-pack.mjs';
import {nativeGitPublicationObjects} from './native-git-process.mjs';
const fail=code=>{throw new GitStoreError(code)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const importLimits=Object.freeze({bundle:gitLimits.bundle,metadata:2048,request:gitLimits.bundle+2052,response:65536});
export const importName=v=>typeof v==='string'&&v.isWellFormed()&&v.length>=1&&v.length<=60&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v);
export function validNativeImport(v){
 if(!v||typeof v!=='object')return false;
 if(['check','list','inspect'].includes(v.action))return exact(v,['action']);
 return v.action==='create'&&exact(v,['action','requestId','expectedSubject','name','digest','confirmation'])&&gitUuid(v.requestId)&&gitUuid(v.expectedSubject)&&importName(v.name)&&
  typeof v.digest==='string'&&/^[a-f0-9]{64}$/.test(v.digest)&&v.confirmation==='IMPORT PRIVATE '+v.name;
}
export function decodeNativeImport(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<5||bytes.length>importLimits.request)fail('INVALID_ARGUMENTS');
 const size=bytes.readUInt32BE(0);if(size<2||size>importLimits.metadata||size+4>bytes.length)fail('INVALID_ARGUMENTS');
 let data;
 try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(4,4+size)));}
 catch{fail('INVALID_ARGUMENTS')}
 if(!validNativeImport(data)||data.action==='check')fail('INVALID_ARGUMENTS');
 const bundle=bytes.subarray(4+size);
 if(data.action==='list'?bundle.length!==0:bundle.length<32||bundle.length>importLimits.bundle)fail('INVALID_ARGUMENTS');
 return {data,bundle};
}
export function importBundleRefs(bundle){
 if(!Buffer.isBuffer(bundle)||bundle.length<32||bundle.length>importLimits.bundle)fail('INVALID_BUNDLE');
 const end=bundle.indexOf('\n\n');if(end<0||end>4096)fail('INVALID_BUNDLE');
 let lines;try{lines=new TextDecoder('utf-8',{fatal:true}).decode(bundle.subarray(0,end)).split('\n')}catch{fail('INVALID_BUNDLE')}
 if(lines.shift()!=='# v2 git bundle')fail('UNSUPPORTED_BUNDLE');
 const refs=Object.create(null);let head;
 for(const line of lines){
  const match=/^([0-9a-f]{40}) (HEAD|refs\/heads\/[a-z0-9._/-]+)$/.exec(line);
  if(!match)fail('UNSUPPORTED_BUNDLE');
  const [_,oid,ref]=match;
  if(ref==='HEAD'){if(head!==undefined)fail('INVALID_BUNDLE');head=oid;}
  else {if(Object.hasOwn(refs,ref))fail('INVALID_BUNDLE');refs[ref]=oid;}
 }
 if(!gitRefs(refs))fail('UNSUPPORTED_BUNDLE');
 if(head!==undefined&&head!==refs['refs/heads/main'])fail('UNSUPPORTED_BUNDLE');
 try{inspectGitBundle(bundle,refs)}catch{fail('INVALID_BUNDLE')}
 return {...refs};
}
export async function inspectNativeImport(bundle){
 const refs=importBundleRefs(bundle);
 let inventory;
 try{inventory=await nativeGitPublicationObjects({bundle,refs});}
 catch(error){if(error?.code==='BUSY')fail('BUSY');if(error?.code==='CAPACITY')fail('CAPACITY');fail('INVALID_BUNDLE')}
 const objects=inventory.objects.length,expandedBytes=inventory.expandedBytes;
 // Neither file contents nor paths are included in the response or receipt.
 return {digest:createHash('sha256').update(bundle).digest('hex'),bundleBytes:bundle.length,objects,expandedBytes,refs};
}
export async function nativeGitImportAction({store,session,data,bundle,stillAllowed}){
 if(!validNativeImport(data)||typeof stillAllowed!=='function')fail('INVALID_ARGUMENTS');
 const alive=()=>stillAllowed()===true&&!!nativeGitIdentity(session);
 if(!alive())fail('ACCESS_DENIED');
 if(data.action==='create'&&data.expectedSubject!==session.ownerId)fail('ACCOUNT_CHANGED');
 if(data.action==='check'||data.action==='list')return store.run(session,data,null,null,alive);
 await store.run(session,{action:'check'},null,null,alive);
 const candidate=await inspectNativeImport(bundle);
 if(!alive())fail('ACCESS_DENIED');
 if(data.action==='inspect'){
  await store.run(session,{action:'check'},null,null,alive);
  return {candidate:{...candidate,subjectId:session.ownerId}};
 }
 if(candidate.digest!==data.digest)fail('CONFLICT');
 return store.run(session,data,bundle,candidate,alive);
}
