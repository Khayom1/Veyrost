// Read-only scan of reachable Git objects in the local checkout. Output is aggregate only.
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {scanCredentialBytes} from "./credential-audit.mjs";

const MAX_OBJECTS=120000,MAX_OBJECT_BYTES=32*1024*1024,MAX_TOTAL_BYTES=1024*1024*1024;
const ID=/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
// These two exact historical blobs were reviewed as source, not key material.
// Each contains one PRIVATE_KEY marker, in the same regex that strips literal
// PEM delimiters from an environment binding. Neither stores the binding value.
// Full-content SHA-256 pins the review to immutable bytes: any edit, another
// blob with the same path or a finding of any other kind still blocks release.
const REVIEWED_PEM_PARSER_BLOBS=new Set([
 "bcee2a23455595073604757a18ff8c3dfc37efe92d1bd7b505222b6663b990a5",
 "f0c0cff94f3a67ea2f600f01d7821f747337cfa5b737f5b517d45a652ea2a2c7"
]);
export function isReviewedHistoricalParser(type,bytes,labels){
 return type==="blob"&&labels.length===1&&labels[0]==="PRIVATE_KEY"
   &&REVIEWED_PEM_PARSER_BLOBS.has(createHash("sha256").update(bytes).digest("hex"));
}

// The exact 2,265-byte literal-signature scanner introduced in a8906a1a was
// reviewed in full: it stores marker strings and length thresholds, no key
// value. Future source splits these delimiters. This immutable old blob alone
// may classify its sole PRIVATE_KEY finding as reviewed scanner source.
// No path, prefix, edited source or additional finding receives an exemption.
const REVIEWED_LITERAL_SCANNER_SHA256="14c6e0e8a1284fec73f485609d710af9be7d6022bab44872ef68ea9f015cecc3";
export function isReviewedHistoricalScanner(type,bytes,labels){
 return type==="blob"&&labels.length===1&&labels[0]==="PRIVATE_KEY"
  &&createHash("sha256").update(bytes).digest("hex")===REVIEWED_LITERAL_SCANNER_SHA256;
}

function git(root,args,options={}){
 return execFileSync("git",args,{cwd:root,env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1",GIT_NO_LAZY_FETCH:"1"},stdio:["pipe","pipe","ignore"],timeout:60000,maxBuffer:8*1024*1024,...options});
}
export function auditHistory(root=process.cwd(),{maxObjects=MAX_OBJECTS,maxBytes=MAX_TOTAL_BYTES}={}){
 if(!Number.isSafeInteger(maxObjects)||maxObjects<1||maxObjects>MAX_OBJECTS||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_TOTAL_BYTES)throw Error("Invalid audit budget");
 const result={scope:"reachable objects from locally fetched refs; excludes unreachable and unfetched objects",checked:0,bytes:0,findings:0,reviewedParserObjects:0,reviewedScannerObjects:0,labels:{},issues:0,status:"UNVERIFIED"};
 const issue=()=>{result.issues++};
 try{
  if(git(root,["rev-parse","--is-shallow-repository"]).toString("ascii").trim()!=="false")issue();
  const refs=git(root,["for-each-ref","--format=%(refname)"]);
  for(const label of scanCredentialBytes(refs)){result.labels[label]=(result.labels[label]??0)+1;result.findings++;}
  const raw=git(root,["rev-list","--objects","--all","--no-object-names"],{maxBuffer:MAX_OBJECTS*65+1024}).toString("ascii").trim();
  const ids=[...new Set(raw?raw.split("\n"):[])];
  if(!ids.length||ids.length>maxObjects||ids.some(id=>!ID.test(id))){issue();return result;}
  const meta=git(root,["cat-file","--batch-check=%(objectname) %(objecttype) %(objectsize)"],{input:ids.join("\n")+"\n",maxBuffer:MAX_OBJECTS*100+1024}).toString("ascii").trim().split("\n");
  if(meta.length!==ids.length){issue();return result;}
  let batch=[],batchBytes=0;
  const flush=()=>{
   if(!batch.length)return;
   try{
    const data=git(root,["cat-file","--batch"],{input:batch.map(x=>x.id).join("\n")+"\n",maxBuffer:batchBytes+batch.length*110+1024});
    let offset=0;
    for(const item of batch){
     const nl=data.indexOf(10,offset);
     if(nl<0)throw Error("Invalid object header");
     const header=data.subarray(offset,nl).toString("ascii");
     if(header!==item.id+" "+item.type+" "+item.size)throw Error("Object metadata mismatch");
     const start=nl+1,end=start+item.size;
     if(end>=data.length||data[end]!==10)throw Error("Incomplete object");
     const bytes=data.subarray(start,end);
     const labels=scanCredentialBytes(bytes);
     if(isReviewedHistoricalParser(item.type,bytes,labels))result.reviewedParserObjects++;
     else if(isReviewedHistoricalScanner(item.type,bytes,labels))result.reviewedScannerObjects++;
     else{
      for(const label of labels)result.labels[label]=(result.labels[label]??0)+1;
      if(labels.length)result.findings++;
     }
     result.checked++;result.bytes+=item.size;offset=end+1;
    }
    if(offset!==data.length)throw Error("Unexpected object data");
   }catch{issue();}
   batch=[];batchBytes=0;
  };
  let admitted=0;
  for(let i=0;i<meta.length;i++){
   const m=/^([a-f0-9]{40}(?:[a-f0-9]{24})?) (blob|tree|commit|tag) (\d+)$/.exec(meta[i]);
   if(!m||m[1]!==ids[i]){issue();continue;}
   const size=Number(m[3]);
   if(!Number.isSafeInteger(size)||size>MAX_OBJECT_BYTES||admitted+size>maxBytes){issue();continue;}
   if(batch.length>=128||batchBytes+size>16*1024*1024)flush();
   batch.push({id:m[1],type:m[2],size});batchBytes+=size;admitted+=size;
  }
  flush();
 }catch{issue();}
 result.status=result.findings?"FINDINGS":result.issues||!result.checked?"UNVERIFIED":"PASS";
 return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const result=auditHistory();
  console.log(JSON.stringify(result));
  if(result.status!=="PASS")process.exitCode=result.status==="FINDINGS"?1:2;
 }catch{console.error("Historical credential audit unavailable");process.exitCode=2;}
}
