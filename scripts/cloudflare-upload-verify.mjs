import { execFileSync } from "node:child_process";
import { lstat, mkdtemp, readFile, readdir, rm, open } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildPortalRelease } from "./portal-release.mjs";
import { verifyArtifact } from "./portal-artifact-integrity.mjs";

export const workerModules = Object.freeze(["portal-worker.mjs","portal-assets.mjs","portal-routes.mjs","portal-security.mjs"]);
export const uploadConfig = () => JSON.stringify({
 name:"veyrost-production",main:"portal-worker.mjs",compatibility_date:"2026-12-06",
 workers_dev:false,preview_urls:false,vars:{PORTAL_LAUNCH_MODE:"live"},
 assets:{directory:"./site",binding:"ASSETS",run_worker_first:true,html_handling:"none",not_found_handling:"404-page"}
})+"\n";

const exactSha = value => typeof value==="string" && /^[a-f0-9]{40}$/.test(value);
async function readChecked(path,max){
 const before=await lstat(path);
 if(!before.isFile()||before.nlink!==1||before.size>max)throw Error("Invalid upload package file");
 const fd=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const opened=await fd.stat();
  if(!opened.isFile()||opened.nlink!==1||opened.dev!==before.dev||opened.ino!==before.ino||opened.size!==before.size)throw Error("Upload file changed while opening");
  const data=Buffer.alloc(opened.size+1);let length=0;
  while(length<data.length){
   const {bytesRead}=await fd.read(data,length,data.length-length,null);
   if(!bytesRead)break;
   length+=bytesRead;
  }
  const after=await fd.stat();
  if(length!==opened.size||after.size!==opened.size||after.mtimeMs!==opened.mtimeMs||after.ctimeMs!==opened.ctimeMs||after.nlink!==1)throw Error("Upload file changed while reading");
  return data.subarray(0,length);
 }finally{await fd.close();}
}

// Verification is deliberately independent of any manifest stored beside the candidate.
export async function verifyUploadDirectory({directory,commit,evidence,readSource,paths}){
 if(!exactSha(commit)||evidence?.commit!==commit||evidence?.origin!=="https://veyrost.com"||typeof readSource!=="function")throw Error("Invalid upload source evidence");
 const root=resolve(directory),stat=await lstat(root);
 if(!stat.isDirectory()||stat.isSymbolicLink())throw Error("Invalid upload package directory");
 const expected=new Set(["source.sha","wrangler.json","site",...workerModules]);
 for(const entry of await readdir(root,{withFileTypes:true})){
  if(!expected.delete(entry.name)||entry.isSymbolicLink()||(entry.name==="site"?!entry.isDirectory():!entry.isFile()))throw Error("Unexpected upload package entry");
 }
 if(expected.size)throw Error("Incomplete upload package");
 if(!(await readChecked(join(root,"source.sha"),41)).equals(Buffer.from(commit+"\n")))throw Error("Upload commit mismatch");
 if(!(await readChecked(join(root,"wrangler.json"),4096)).equals(Buffer.from(uploadConfig())))throw Error("Upload configuration mismatch");
 for(const name of workerModules){
  const expectedSource=await readSource(name);
  if(!Buffer.isBuffer(expectedSource)||!(await readChecked(join(root,name),1024*1024)).equals(expectedSource))throw Error("Upload Worker source mismatch: "+name);
 }
 return verifyArtifact(join(root,"site"),evidence,paths);
}

export async function verifyCloudflareUpload({root,directory,commit}){
 if(!exactSha(commit))throw Error("Use an exact source commit");
 const cwd=resolve(root),git=(...args)=>execFileSync("git",args,{cwd,maxBuffer:1024*1024,env:{...process.env,GIT_NO_REPLACE_OBJECTS:"1"}});
 if(git("rev-parse","--verify","HEAD").toString("utf8").trim()!==commit)throw Error("Checked-out commit mismatch");
 const fresh=await mkdtemp(join(tmpdir(),"veyrost-upload-verify-"));
 try{
  const evidence=await buildPortalRelease({root:cwd,destination:join(fresh,"site"),commit});
  const verified=await verifyUploadDirectory({directory,commit,evidence,readSource:name=>git("cat-file","blob",commit+":hosting/"+name)});
  return {commit,...verified,uploadVerified:true,deployed:false};
 }finally{await rm(fresh,{recursive:true,force:true});}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const [mode,directory,commit]=process.argv.slice(2);
 if(mode==="config"&&!directory&&!commit)process.stdout.write(uploadConfig());
 else if(mode==="verify"&&directory&&commit)console.log(JSON.stringify(await verifyCloudflareUpload({root:process.cwd(),directory,commit})));
 else throw Error("Expected config or verify <package-directory> <commit>");
}
