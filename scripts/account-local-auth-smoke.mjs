// Integration against the CLI's disposable Auth service, never a hosted project.
// This checks actual upstream settings and the unconfirmed-account boundary.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
const config=JSON.parse(await readFile(process.argv[2],"utf8"));
const base=new URL(config.API_URL);
assert.ok(["127.0.0.1","localhost"].includes(base.hostname)&&base.protocol==="http:"&&base.port==="54321","Refusing non-local Auth service");
const key=config.PUBLISHABLE_KEY||config.ANON_KEY;
assert.equal(typeof key,"string");
assert.ok(key.length>0);
async function request(path,method="GET",data){
 const url=new URL("/auth/v1"+path,base);
 const response=await fetch(url,{method,headers:{apikey:key,"Content-Type":"application/json"},body:data===undefined?undefined:JSON.stringify(data),redirect:"error",signal:AbortSignal.timeout(10000)});
 let result;try{result=await response.json();}catch{result=null;}
 return {status:response.status,result};
}
const settings=await request("/settings");
assert.equal(settings.status,200,"local Auth settings");
assert.equal(settings.result.external.email,true,"local email provider is enabled");
assert.equal(settings.result.external.google??false,false);
assert.equal(settings.result.external.github??false,false);
const sample={email:"account-test-"+randomUUID()+"@example.invalid",password:"Fixture-"+randomUUID()};
const created=await request("/signup","POST",sample);
assert.ok(created.status>=200&&created.status<300,"local signup succeeded");
assert.ok(created.result?.id||created.result?.user?.id,"local Auth returned an identity");
assert.equal(Boolean(created.result?.access_token),false,"email confirmation required before session");
const blocked=await request("/token?grant_type=password","POST",sample);
assert.ok(blocked.status>=400&&blocked.status<500,"unconfirmed account may not sign in");
assert.equal(Boolean(blocked.result?.access_token),false,"no session before email confirmation");
console.log("PASS disposable Supabase Auth: settings, synthetic signup, email confirmation boundary; no hosted service or real email used");
