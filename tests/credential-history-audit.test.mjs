import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {auditHistory,isReviewedHistoricalParser} from "../scripts/credential-history-audit.mjs";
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

test("new content with identical PEM delimiters, even in parser syntax, is not a reviewed historical object",()=>withRepo((root,git,commit)=>{
 const start="-----BEGIN "+"PRIVATE KEY-----",end="-----END "+"PRIVATE KEY-----";
 writeFileSync(join(root,"parser.mjs"),'const parse = input => input.replace(/'+start+'|'+end+'/g,"");');
 commit("new parser-like fixture");
 const audit=auditHistory(root);
 assert.equal(audit.status,"FINDINGS");
 assert.equal(audit.labels.PRIVATE_KEY,1);
 assert.equal(audit.reviewedParserObjects,0);
 writeFileSync(join(root,"key.txt"),start+"\n"+"A".repeat(64)+"\n"+end+"\n");
 commit("synthetic key-shaped fixture");
 const withKey=auditHistory(root);
 assert.equal(withKey.status,"FINDINGS");
 assert.equal(withKey.labels.PRIVATE_KEY,2);
 assert.equal(withKey.reviewedParserObjects,0);
 assert.doesNotMatch(JSON.stringify(withKey),/parser\.mjs|key\.txt/);
}));

test("review applies only to exact historical bytes, blob type and sole marker label",t=>{
 const object="a66e042465d3b55c9cb239b06c0766bb28d26214";
 let reviewed;
 try{reviewed=execFileSync("git",["cat-file","blob",object],{stdio:["ignore","pipe","ignore"]});}
 catch{t.skip("Full historical object is required");return;}
 assert.equal(isReviewedHistoricalParser("blob",reviewed,["PRIVATE_KEY"]),true);
 assert.equal(isReviewedHistoricalParser("commit",reviewed,["PRIVATE_KEY"]),false);
 assert.equal(isReviewedHistoricalParser("blob",reviewed,["PRIVATE_KEY","GITHUB_TOKEN"]),false);
 assert.equal(isReviewedHistoricalParser("blob",Buffer.concat([reviewed,Buffer.from("\n")]),["PRIVATE_KEY"]),false);
});
