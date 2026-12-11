// High-confidence credential scan of Git index blobs. Never print matched contents.
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const MAX_BLOB_BYTES=32*1024*1024;
const rules=[
 ['GITHUB_TOKEN',/\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})\b/],
 ['SUPABASE_SECRET',/\bsb_secret_[A-Za-z0-9_-]{25,}\b/],
 ['GOOGLE_CLIENT_SECRET',/\bGOCSPX-[A-Za-z0-9_-]{25,}\b/],
 ['BREVO_KEY',/\bxkeysib-[a-f0-9]{64}-[A-Za-z0-9_-]{12,}\b/i],
 ['OPENAI_KEY',/\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/],
 ['NPM_TOKEN',/\bnpm_[A-Za-z0-9]{36,}\b/],
 ['SUPABASE_ACCESS_TOKEN',/\bsbp_[a-f0-9]{40}\b/i],
 ['PRIVATE_KEY',/-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/]
];
function containsServiceRoleJwt(value){
 let header,payload;
 for(const part of value.matchAll(/[A-Za-z0-9_-]+/g)){
  if(header&&payload&&header.index+header[0].length+1===payload.index&&payload.index+payload[0].length+1===part.index&&value[payload.index-1]==='.'&&value[part.index-1]==='.'&&payload[0].startsWith('eyJ')&&payload[0].length>=13&&part[0].length>=20){
   const start=header[0].indexOf('eyJ');
   if(start!==-1&&header[0].length-start>=13){
    try{const p=JSON.parse(Buffer.from(payload[0],'base64url').toString('utf8'));if(p?.role==='service_role')return true}catch{}
   }
  }
  header=payload;payload=part;
 }
 return false;
}
export function credentialLabels(value){
 const labels=new Set();
 for(const [label,re] of rules)if(re.test(value))labels.add(label);
 if(containsServiceRoleJwt(value))labels.add('SERVICE_ROLE_JWT');
 return [...labels];
}
export function scanCredentialBytes(bytes){
 const labels=new Set(credentialLabels(bytes.toString('latin1')));
 // UTF-16 source is not an exemption; inspect both byte orders for NUL-separated text.
 if(bytes.includes(0)){
  for(const offset of [0,1])for(const encoding of ['utf-16le','utf-16be']){
   const decoded=new TextDecoder(encoding).decode(bytes.subarray(offset));
   for(const label of credentialLabels(decoded))labels.add(label);
  }
 }
 return [...labels];
}
function git(root,args,maxBuffer=4*1024*1024){
 return execFileSync('git',args,{cwd:root,maxBuffer,stdio:['ignore','pipe','ignore'],timeout:30000});
}
const safePath=path=>credentialLabels(path).length?'[redacted path]':path.replace(/[\x00-\x1f\x7f]/g,'?');
export function auditIndex(root=process.cwd()){
 const entries=git(root,['ls-files','--stage','-z']).toString('utf8').split('\0').filter(Boolean);
 const findings=[],issues=[],seen=new Map();let checked=0;
 for(const entry of entries){
  const match=/^(\d{6}) ([a-f0-9]{40}|[a-f0-9]{64}) ([0-3])\t([\s\S]+)$/.exec(entry);
  if(!match){issues.push({path:'[unreadable index entry]',label:'INVALID_INDEX_ENTRY'});continue}
  const [,mode,oid,stage,path]=match,display=safePath(path);
  for(const label of credentialLabels(path))findings.push({path:display,label});
  if(stage!=='0'||!['100644','100755','120000'].includes(mode)){issues.push({path:display,label:'UNSUPPORTED_INDEX_ENTRY'});continue}
  let result=seen.get(oid);
  if(!result){
   try{
    const size=Number(git(root,['cat-file','-s',oid],1024).toString('ascii').trim());
    if(!Number.isSafeInteger(size)||size<0||size>MAX_BLOB_BYTES)result={issue:'BLOB_SIZE_UNVERIFIED'};
    else{
     const bytes=git(root,['cat-file','blob',oid],MAX_BLOB_BYTES+1024);
     result=bytes.length===size?{labels:scanCredentialBytes(bytes)}:{issue:'BLOB_SIZE_MISMATCH'};
    }
   }catch{result={issue:'BLOB_UNREADABLE'}}
   seen.set(oid,result);
  }
  if(result.issue){issues.push({path:display,label:result.issue});continue}
  checked++;
  for(const label of result.labels)findings.push({path:display,label});
 }
 return {checked,uniqueBlobs:seen.size,findings,issues,status:findings.length?'FINDINGS':issues.length||!checked?'UNVERIFIED':'PASS'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const result=auditIndex();
  for(const f of [...result.findings,...result.issues])console.error(JSON.stringify(f));
  console.log(JSON.stringify({status:result.status,checked:result.checked,uniqueBlobs:result.uniqueBlobs,scope:'tracked Git index blobs; not historical, remote or encrypted data'}));
  if(result.status!=='PASS')process.exitCode=result.status==='FINDINGS'?1:2;
 }catch{console.error('Credential audit could not verify the Git index');process.exitCode=2}
}
