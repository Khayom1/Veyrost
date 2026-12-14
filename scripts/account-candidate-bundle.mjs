// Package public files and private Worker sources separately. No deploy step.
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdir,realpath,writeFile} from "node:fs/promises";
import {resolve,dirname,join,relative,sep} from "node:path";
import {buildAccountPilot} from "./account-pilot-release.mjs";
const [destination,commit]=process.argv.slice(2);
if(!destination||!/^[a-f0-9]{40}$/.test(commit))throw Error("Provide a new external directory and full candidate SHA");
const out=resolve(destination),root=await realpath(process.cwd());
if(await realpath(dirname(out))!==dirname(out)||!relative(root,out).startsWith(".."+sep))throw Error("Use a real external directory");
const recoveryRollback="70aad0155ef739036074991e84093da465d73e0a";
const fallback="cd14f93b468774de0cfac96f55564d92e17bfb52";
const rollback="2b4e2af4447b96b632c616c3b95d2c117db64ca1";
const git=(...args)=>execFileSync("git",args);
// #173 was squash-merged. Anchor both historical Workers to the reviewed
// source only when its exact tree is part of the candidate's main history.
const source="a51927b1f12a4f6a4d13cbc9797e83bc74a22fef";
const squash="1cdd46869cec8e87e088ae720808f3ea4dea5fa0";
git("merge-base","--is-ancestor",squash,commit);
if(!git("rev-parse",source+"^{tree}").equals(git("rev-parse",squash+"^{tree}")))
 throw Error("Account source and squash trees differ");
for(const pin of [rollback,fallback])git("merge-base","--is-ancestor",pin,source);
await mkdir(out,{mode:0o700});
git("merge-base","--is-ancestor",recoveryRollback,commit);
for(const [name,sha] of Object.entries({candidate:commit,fallback,rollback,"rollback-workerd":rollback,"recovery-rollback":recoveryRollback})){
 const dir=join(out,name),worker=join(dir,"source","hosting");
 await mkdir(worker,{recursive:true});
 const manifest=await buildAccountPilot({root,destination:join(dir,"veyrost-account-pilot-release"),commit:sha});
 manifest.worker=[];
 for(const path of ["account-center-worker.mjs","account-server-session.mjs","portal-security.mjs","account-center-wrangler.example.jsonc",...(name==="candidate"?["account-privacy-requests.mjs","account-recovery-requests.mjs"]:name==="recovery-rollback"?["account-privacy-requests.mjs"]:[])]){
  let bytes=git("cat-file","blob",sha+":hosting/"+path);
  if(name==="rollback-workerd"&&path==="account-server-session.mjs"){
   // Keep the original predecessor byte-for-byte under rollback/. This extra
   // variant only adapts its unsupported fetch redirect mode for workerd.
   const original=bytes.toString();
   if(createHash("sha256").update(bytes).digest("hex")!=="39e3c547185b7582dd9c93328f7aa184b27f5d85b537339736a9d87c03076a9a")throw Error("Unexpected rollback source");
   bytes=Buffer.from(original.replace("return fetch(env.ACCOUNT_TEST_AUTH_ORIGIN","const response=await fetch(env.ACCOUNT_TEST_AUTH_ORIGIN")
    .replace('redirect:"error",signal:AbortSignal.timeout(8000)});','redirect:"manual",signal:AbortSignal.timeout(8000)}); if(response.status>=300&&response.status<400)throw Error("redirect rejected"); return response;'));
   manifest.compatibility="Workerd manual redirect rejection only";
  }
  await writeFile(join(worker,path),bytes,{flag:"wx"});
  manifest.worker.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
 }
 await writeFile(join(dir,"manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
}
await writeFile(join(out,"ACCOUNT-RELEASE.md"),git("cat-file","blob",commit+":hosting/ACCOUNT-RELEASE.md"),{flag:"wx"});

const toolkit=join(out,"foundation");
await mkdir(toolkit);
for(const path of ["hosting/account-product-client.mjs","supabase/ACCOUNT-PRODUCT-BOUNDARY.sql","docs/PRODUCT-FOUNDATION.md","scripts/product-registration.mjs","scripts/product-privacy-contract.mjs"]){
 await writeFile(join(toolkit,path.split("/").at(-1)),git("cat-file","blob",commit+":"+path),{flag:"wx"});
}
