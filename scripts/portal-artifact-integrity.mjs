import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {cp,lstat,mkdtemp,readFile,readdir,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,relative,resolve,sep} from "node:path";
import {pathToFileURL} from "node:url";
import {portalAssets} from "../hosting/portal-assets.mjs";

const MAX_BYTES=24*1024*1024;
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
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
  const target=join(absolute,path),stat=await lstat(target);
  if(!stat.isFile()||stat.isSymbolicLink())throw Error("Invalid artifact entry: "+path);
  if(stat.size>MAX_BYTES||bytes+stat.size>MAX_BYTES)throw Error("Artifact exceeds byte limit");
  const content=await readFile(target);bytes+=content.length;
  if(content.length!==stat.size||bytes>MAX_BYTES)throw Error("Artifact size changed while reading");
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
