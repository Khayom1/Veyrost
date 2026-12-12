import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm,symlink,link} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {inspectArtifact} from "../scripts/portal-artifact-integrity.mjs";
import {verifyUploadDirectory,workerModules,uploadConfig} from "../scripts/cloudflare-upload-verify.mjs";

const commit="a".repeat(40),paths=["index.html"];
async function fixture(t){
 const directory=await mkdtemp(join(tmpdir(),"veyrost-upload-test-"));
 t.after(()=>rm(directory,{recursive:true,force:true}));
 await mkdir(join(directory,"site"));
 await writeFile(join(directory,"site","index.html"),"<h1>Fixture</h1>");
 await writeFile(join(directory,"source.sha"),commit+"\n");
 await writeFile(join(directory,"wrangler.json"),uploadConfig());
 const source=new Map(workerModules.map(name=>[name,Buffer.from("// isolated "+name+"\n")]));
 for(const [name,bytes] of source)await writeFile(join(directory,name),bytes);
 const evidence={commit,origin:"https://veyrost.com",...await inspectArtifact(join(directory,"site"),paths)};
 return {directory,commit,evidence,paths,readSource:name=>source.get(name)};
}
test("upload accepts only independently checked bytes and inactive-version configuration",async t=>{
 const args=await fixture(t),actual=await verifyUploadDirectory(args),config=JSON.parse(uploadConfig());
 assert.equal(actual.artifactSha256,args.evidence.artifactSha256);
 assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);
 assert.equal(config.assets.directory,"./site");assert.equal(config.assets.run_worker_first,true);
 assert.equal(Object.hasOwn(config,"routes"),false);
});
test("upload rejects tampered asset, source, configuration and commit marker",async t=>{
 const args=await fixture(t);
 for(const [file,bytes] of [["site/index.html","altered"],["portal-worker.mjs","altered"],["wrangler.json",uploadConfig().replace('"preview_urls":false','"preview_urls":true')],["source.sha","b".repeat(40)+"\n"]]){
  const path=join(args.directory,file),original=await readFile(path);
  await writeFile(path,bytes);await assert.rejects(verifyUploadDirectory(args),/mismatch/i);
  await writeFile(path,original);
 }
 await assert.rejects(verifyUploadDirectory({...args,commit:"b".repeat(40)}),/source evidence/);
 assert.equal((await verifyUploadDirectory(args)).artifactSha256,args.evidence.artifactSha256);
});
test("upload rejects unexpected files, symlinks and shared module files",async t=>{
 const args=await fixture(t),extra=join(args.directory,"extra");
 await writeFile(extra,"fixture");await assert.rejects(verifyUploadDirectory(args),/Unexpected/);await rm(extra);
 const module=join(args.directory,"portal-worker.mjs"),original=await readFile(module);
 await rm(module);await symlink(join(args.directory,"portal-assets.mjs"),module);
 await assert.rejects(verifyUploadDirectory(args),/Unexpected/);await rm(module);await writeFile(module,original);
 const outside=await mkdtemp(join(tmpdir(),"veyrost-upload-link-"));t.after(()=>rm(outside,{recursive:true,force:true}));
 await link(module,join(outside,"alias"));await assert.rejects(verifyUploadDirectory(args),/Invalid upload package file/);
});
