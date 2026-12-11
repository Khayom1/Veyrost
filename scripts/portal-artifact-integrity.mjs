import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {cp,lstat,mkdtemp,readFile,readdir,rm,writeFile,open} from "node:fs/promises";
import {constants} from "node:fs";
import {tmpdir} from "node:os";
import {join,relative,resolve,sep} from "node:path";
import {pathToFileURL} from "node:url";
import {portalAssets} from "../hosting/portal-assets.mjs";

const MAX_BYTES=24*1024*1024;
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
// Bind the bytes to the checked regular file and reject shared links.
async function readArtifactFile(target,max){
 const before=await lstat(target);
 if(!before.isFile()||before.nlink!==1)throw Error("Invalid artifact entry: not a regular single-link file");
 if(before.size>max)throw Error("Artifact exceeds byte limit");
 const fd=await open(target,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const current=await fd.stat();
  if(!current.isFile()||current.nlink!==1||current.dev!==before.dev||current.ino!==before.ino||current.size!==before.size)throw Error("Artifact entry changed while opening");
  const content=Buffer.alloc(current.size+1);let length=0;
  while(length<content.length){const {bytesRead}=await fd.read(content,length,content.length-length,null);if(!bytesRead)break;length+=bytesRead;}
  const after=await fd.stat();
  if(length!==before.size||after.size!==before.size||after.mtimeMs!==current.mtimeMs||after.ctimeMs!==current.ctimeMs||after.nlink!==1)throw Error("Artifact changed while reading");
  return content.subarray(0,length);
 }finally{await fd.close();}
}
export async function inspectArtifact(root,paths=portalAssets){
 const absolute=resolve(root),rootStat=await lstat(absolute);
 if(!rootStat.isDirectory()||rootStat.isSymbolicLink())throw Error("Artifact root must be a real directory");
 if(!paths.length||new Set(paths).size!==paths.length||paths.some(p=>!/^([a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+$/.test(p)||p.split("/").some(s=>s==="."||s==="..")))throw Error("Invalid expected artifact inventory");
 const expected=new Set(paths),actual=new Set(),directories=new Set(paths.flatMap(p=>{const parts=p.split("/");return parts.slice(0,-1).map((_,i)=>parts.slice(0,i+1).join("/"));}));
 async function walk(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
   const target=join(dir,entry.name),path=relative(absolute,target).split(sep).join("/");
   if(entry.isSymbolicLink())throw Error("Unexpected artifact symlink: "+path);
   if(entry.isDirectory()){
    if(!directories.has(path))throw Error("Unexpected artifact directory: "+path);
    await walk(target);
   }else if(entry.isFile()){
    if(!expected.has(path))throw Error("Unexpected artifact file: "+path);
    actual.add(path);
   }else throw Error("Non-regular artifact entry: "+path);
  }
 }
 await walk(absolute);
 const manifest=[];let bytes=0;
 for(const path of paths){
  if(!actual.has(path))throw Error("Missing artifact file: "+path);
  const target=join(absolute,path);
  const content=await readArtifactFile(target,MAX_BYTES-bytes);bytes+=content.length;
  manifest.push({path,bytes:content.length,sha256:hash(content)});
 }
 return {files:manifest.length,bytes,artifactSha256:hash(JSON.stringify(manifest))};
}
export async function verifyArtifact(root,evidence,paths=portalAssets){
 if(!evidence||!Number.isInteger(evidence.files)||!Number.isInteger(evidence.bytes)||!(/^[a-f0-9]{64}$/).test(evidence.artifactSha256??""))throw Error("Invalid artifact evidence");
 const actual=await inspectArtifact(root,paths);
 for(const key of ["files","bytes","artifactSha256"])if(actual[key]!==evidence[key])throw Error("Artifact evidence mismatch: "+key);
 return actual;
}
// Local restore rehearsal only: never modifies the input artifact, production, or customer data.
export async function rehearseRestore(source,evidence,paths=portalAssets){
 if(!paths.includes("index.html"))throw Error("Expected index.html in rehearsal inventory");
 const baseline=await verifyArtifact(source,evidence,paths);
 const workspace=await mkdtemp(join(tmpdir(),"veyrost-restore-"));
 try{
  const backup=join(workspace,"backup"),staging=join(workspace,"staging");
  await cp(source,backup,{recursive:true,errorOnExist:true,force:false});
  await verifyArtifact(backup,evidence,paths);
  await cp(backup,staging,{recursive:true,errorOnExist:true,force:false});
  await verifyArtifact(staging,evidence,paths);
  const fixture=join(staging,"index.html");
  await writeFile(fixture,Buffer.concat([await readFile(fixture),Buffer.from("\n<!-- isolated corruption fixture -->")]));
  await assert.rejects(verifyArtifact(staging,evidence,paths),/Artifact evidence mismatch/);
  await rm(staging,{recursive:true,force:true});
  await cp(backup,staging,{recursive:true,errorOnExist:true,force:false});
  const restored=await verifyArtifact(staging,evidence,paths);
  await verifyArtifact(source,evidence,paths);
  assert.deepEqual(restored,baseline);
  return {scope:"isolated static artifact backup and restore only",corruptionDetected:true,restored:true,...restored,productionRollback:"NOT_EXECUTED",databaseRestore:"NOT_EXECUTED"};
 }finally{await rm(workspace,{recursive:true,force:true})}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [source,manifest]=process.argv.slice(2);if(!source||!manifest)throw Error("Usage: node scripts/portal-artifact-integrity.mjs <artifact-dir> <release-json>");
 const evidence=JSON.parse(await readFile(manifest,"utf8"));
 if(!/^[a-f0-9]{40}$/.test(evidence.commit??"")||evidence.origin!=="https://veyrost.com")throw Error("Invalid release metadata");
 console.log("ARTIFACT_REHEARSAL",JSON.stringify({commit:evidence.commit,...await rehearseRestore(source,evidence)}));
}
