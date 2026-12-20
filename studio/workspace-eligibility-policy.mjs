// Account-owned, bounded workspace pilot. An invitation is not an enrollment decision.
import {createHash} from 'node:crypto';
import {constants as F} from 'node:fs';
import {lstat,open,realpath} from 'node:fs/promises';
import {basename,dirname,isAbsolute,resolve} from 'node:path';

const reviewName='workspace-pilot-review.json', byteCap=4096, maxAge=7*24*60*60*1000;
const mode='reviewed-workspace-pilot';
const keys=['version','mode','issuer','clientId','reviewedAt','expiresAt','revision','subjects'];
const guid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const digestFormat=/^[0-9a-f]{64}$/;
const uuid=v=>typeof v==='string'&&v!=='00000000-0000-0000-0000-000000000000'&&guid.test(v);
const int=(value,min=1)=>Number.isSafeInteger(value)&&value>=min;
const grammar=(v,re)=>typeof v==='string'&&re.test(v);
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.uid===b.uid&&a.mode===b.mode&&a.nlink===b.nlink;
const stable=(a,b)=>same(a,b)&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;
const ownerDir=(s,uid)=>s.isDirectory()&&s.uid===uid&&(s.mode&0o7777n)===0o700n;
const ownerFile=(s,uid)=>s.isFile()&&s.uid===uid&&s.nlink===1n&&(s.mode&0o7777n)===0o600n&&s.size>0n&&s.size<=BigInt(byteCap);
const statOpts={bigint:true};

function safeIssuer(input){
 if(typeof input!=='string'||input.length>512)return false;
 try{const url=new URL(input);return url.protocol==='https:'&&!url.username&&!url.password&&input===url.origin+'/auth/v1';}catch{return false;}
}
function custody(path){
 return typeof path==='string'&&path.length<4096&&isAbsolute(path)&&resolve(path)===path&&
  basename(path)===reviewName&&dirname(path)!=='/';
}

async function loadBytes(path,uid,signal){
 const parent=dirname(path);
 let dir,file;
 try{
  if(signal?.aborted||await realpath(parent)!==parent)return null;
  dir=await open(parent,F.O_RDONLY|F.O_DIRECTORY|F.O_NOFOLLOW);
  const initialDir=await dir.stat(statOpts);
  if(!ownerDir(initialDir,uid)||!same(initialDir,await lstat(parent,statOpts)))return null;
  const seen=await lstat(path,statOpts);
  if(!ownerFile(seen,uid)||signal?.aborted)return null;
  // Nonblocking protects against a non-regular object swapped between lstat and open.
  file=await open(path,F.O_RDONLY|F.O_NOFOLLOW|F.O_NONBLOCK);
  const before=await file.stat(statOpts);
  if(!ownerFile(before,uid)||!stable(seen,before))return null;
  const buffer=Buffer.alloc(byteCap+1);
  let length=0;
  while(length<buffer.length){
   if(signal?.aborted)return null;
   const {bytesRead}=await file.read(buffer,length,buffer.length-length,length);
   if(bytesRead===0)break;
   length+=bytesRead;
  }
  if(length>byteCap||BigInt(length)!==before.size||!stable(before,await file.stat(statOpts))||
     !stable(before,await lstat(path,statOpts))||!same(initialDir,await lstat(parent,statOpts))||
     await realpath(parent)!==parent||signal?.aborted)return null;
  return buffer.subarray(0,length);
 }catch{return null;}
 finally{await Promise.allSettled([file?.close(),dir?.close()]);}
}
function parseReview(bytes,issuer,clientId,cap){
 try{
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const body=JSON.parse(text);
  if(!body||Array.isArray(body)||typeof body!=='object'||Object.keys(body).length!==keys.length||
     !keys.every(key=>Object.hasOwn(body,key))||body.version!==1||body.mode!==mode||body.issuer!==issuer||
     body.clientId!==clientId||!int(body.reviewedAt)||!int(body.expiresAt)||body.expiresAt<=body.reviewedAt||
     body.expiresAt-body.reviewedAt>maxAge||!int(body.revision)||!Array.isArray(body.subjects)||
     body.subjects.length>cap||!body.subjects.every(uuid)||new Set(body.subjects).size!==body.subjects.length)return null;
  // Exactly one JSON reading: canonical serialization also rejects duplicate keys,
  // ambiguous encodings, escapes and extra data. A trailing LF is allowed.
  const normalized=text.endsWith('\n')?text.slice(0,-1):text;
  if(normalized!==JSON.stringify(body)&&normalized!==JSON.stringify(body,null,2))return null;
  return body;
 }catch{return null;}
}

export function createWorkspacePilotEligibility(options={}){
 const {enabled=false,issuer,clientId,manifestPath,cap=0,minimumRevision=1,minimumReviewSha256}=options??{};
 const uid=process.getuid?.();
 const supported=process.platform!=='win32'&&Number.isInteger(uid)&&uid>0&&process.geteuid?.()===uid&&
   [F.O_DIRECTORY,F.O_NOFOLLOW,F.O_NONBLOCK].every(f=>Number.isInteger(f)&&f>0);
 const valid=enabled===true&&supported&&safeIssuer(issuer)&&uuid(clientId)&&custody(manifestPath)&&
   int(cap)&&cap<=32&&int(minimumRevision)&&
   (minimumReviewSha256===undefined||grammar(minimumReviewSha256,digestFormat));
 const publicCap=int(cap)&&cap<=32?cap:0;
 const empty=reason=>Object.freeze({reason,approvedCount:0,cap:publicCap,revision:null,expiresAt:null,exactReviewPinned:false});
 let highest=0,fingerprint=null,anchored=minimumReviewSha256===undefined;
 async function current(signal){
  if(signal?.aborted)return {receipt:empty('unavailable')};
  if(!valid)return {receipt:empty(enabled===true?'invalid_configuration':'disabled')};
  const bytes=await loadBytes(manifestPath,BigInt(uid),signal);
  if(!bytes||signal?.aborted)return {receipt:empty('unavailable')};
  const review=parseReview(bytes,issuer,clientId,cap);
  if(!review)return {receipt:empty('invalid_review')};
  const now=Date.now();
  if(review.reviewedAt>now)return {receipt:empty('not_yet_valid')};
  if(review.expiresAt<=now)return {receipt:empty('expired')};
  const sha=createHash('sha256').update(bytes).digest('hex');
  const exactReviewPinned=review.revision===minimumRevision&&minimumReviewSha256!==undefined&&sha===minimumReviewSha256;
  if(review.revision<minimumRevision||review.revision<highest)return {receipt:empty('rollback')};
  if((review.revision===minimumRevision&&minimumReviewSha256!==undefined&&!exactReviewPinned)||
     (review.revision===highest&&fingerprint!==sha))return {receipt:empty('equivocation')};
  if(!anchored&&!exactReviewPinned)return {receipt:empty('unanchored')};
  if(exactReviewPinned)anchored=true;
  // No awaited work between comparing and updating the process-local review floor.
  highest=review.revision;fingerprint=sha;
  return {subjects:review.subjects,receipt:Object.freeze({reason:'ready',approvedCount:review.subjects.length,
    cap,revision:review.revision,expiresAt:review.expiresAt,exactReviewPinned})};
 }
 async function workspaceEligibility(context,{signal}={}){
  if(!valid||!context||context.issuer!==issuer||context.clientId!==clientId||!uuid(context.subject)||signal?.aborted)return false;
  const subject=context.subject;
  const result=await current(signal);
  return !signal?.aborted&&result.receipt.reason==='ready'&&result.receipt.expiresAt>Date.now()&&result.subjects.includes(subject);
 }
 return Object.freeze({workspaceEligibility,async receipt({signal}={}){return (await current(signal)).receipt;}});
}
