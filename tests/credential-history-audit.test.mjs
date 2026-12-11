import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {auditHistory} from "../scripts/credential-history-audit.mjs";
const marker="gh"+"p_"+"Z".repeat(36);
function withRepo(fn){
 const root=mkdtempSync(join(tmpdir(),"history-audit-"));
 const git=(...args)=>execFileSync("git",args,{cwd:root,stdio:"ignore"});
 const commit=message=>{git("add","--all");git("-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm",message);};
 try{git("init","-q");return fn(root,git,commit);}finally{rmSync(root,{recursive:true,force:true});}
}
test("historical scan finds deleted fixture in reachable history without printing values or object identifiers",()=>withRepo((root,git,commit)=>{
 const path=join(root,"old.txt");writeFileSync(path,marker);commit("old fixture");writeFileSync(path,"clean");commit("remove fixture");
 const result=auditHistory(root);
 assert.equal(result.status,"FINDINGS");assert.equal(result.labels.GITHUB_TOKEN,1);assert.equal(result.findings,1);assert.ok(result.checked>2);
 assert.doesNotMatch(JSON.stringify(result),new RegExp(marker));assert.doesNotMatch(JSON.stringify(result),/old\.txt/);
}));
test("clean full history passes and bounded incomplete history remains unverified",()=>withRepo((root,git,commit)=>{
 writeFileSync(join(root,"safe.txt"),"fixture");commit("safe");
 const clean=auditHistory(root);assert.equal(clean.status,"PASS");assert.ok(clean.checked>=3);
 assert.equal(auditHistory(root,{maxObjects:1}).status,"UNVERIFIED");
 assert.equal(auditHistory(root,{maxBytes:1}).status,"UNVERIFIED");
}));
test("no commits is unverified",()=>withRepo(root=>assert.equal(auditHistory(root).status,"UNVERIFIED")));
