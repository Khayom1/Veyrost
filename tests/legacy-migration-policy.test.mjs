import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {pageFiles,routes} from "../hosting/portal-routes.mjs";
import {checkSubdomainRelease,releaseHostname} from "../hosting/release-policy.mjs";

test("every legacy page navigates to its fixed canonical route without forwarding credentials",()=>{
 for(const path of pageFiles){
  const html=readFileSync(new URL("../"+path,import.meta.url),"utf8");
  const script=html.match(/<script id="(?:veyrost-legacy-migration|addcars-domain-migration)">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script,path);
  const calls=[];
  const run=(hostname,search,hash)=>{calls.length=0;new vm.Script(script).runInNewContext({URL,URLSearchParams,location:{hostname,search,hash,replace:url=>calls.push(url)}});return [...calls];};
  const target="https://veyrost.com"+routes.get("/"+path);
  assert.deepEqual(run("veyrost.is-a.dev","?lang=tg",""),[target+"?lang=tg"],path);
  assert.deepEqual(run("veyrost.com","?lang=tg",""),[],path);
  assert.deepEqual(run("veyrost.is-a.dev","?code=fixture&next=https://example.invalid","#access_token=fixture"),path==="account.html"?[]:[target],path);
  if(path==="account.html")assert.deepEqual(run("veyrost.is-a.dev","?recovery=1",""),[],path);
 }
});
const now=Date.now();
const evidence={slug:"addcars",stage:"approved",ownerApproved:true,customerApproved:true,version:1,approvedVersion:1,commit:"a".repeat(40),artifactSha256:"b".repeat(64),approvedArtifactSha256:"b".repeat(64),provider:"cloudflare-pages",project:"veyrost-p-0123456789abcdef",providerUrl:"https://veyrost-p-0123456789abcdef.pages.dev/",isolated:true,deploymentId:"example-id",production:true,syntheticDemo:false,testsPassed:true,authPassed:true,securityPassed:true,rollbackVerified:true,backendIsolated:true,quotaVerified:true,verifiedAt:now,hostnameAvailable:true};
test("custom project domain is fail closed until all evidence exists",()=>{
 assert.equal(releaseHostname("addcars"),"addcars.veyrost.com");
 for(const slug of ["www","notify","api","a.b","evil.com","-x","UPPER"])assert.throws(()=>releaseHostname(slug));
 assert.equal(checkSubdomainRelease({},now).allowed,false);
 assert.deepEqual(checkSubdomainRelease(evidence,now),{allowed:true,hostname:"addcars.veyrost.com",reasons:[]});
 for(const [key,value] of Object.entries({stage:"preview",ownerApproved:false,customerApproved:false,approvedVersion:2,approvedArtifactSha256:"c".repeat(64),project:"veyrost-portal-preview",production:false,syntheticDemo:true,authPassed:false,backendIsolated:false,rollbackVerified:false,verifiedAt:now-86400001,hostnameAvailable:false}))assert.equal(checkSubdomainRelease({...evidence,[key]:value},now).allowed,false,key);
});
