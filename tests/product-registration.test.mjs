import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {checkRegistrations} from "../scripts/product-registration.mjs";

const fixture=(product,i)=>["development","production"].map((environment,n)=>({
 product,environment,client:"11111111-1111-4111-8111-"+String(i+n).padStart(12,"0"),
 redirect:"https://"+product+(n?"":"-dev")+".veyrost.com/auth/callback",
 data:"db_"+(i+n),deploy:"deploy_"+(i+n),scopes:"openid",rollback:"a".repeat(40)
}));
const records=[...fixture("alpha",1),...fixture("beta",3)];
test("separate registrations are mandatory per product and environment",()=>{
 assert.equal(checkRegistrations(records),2);
 for(const invalid of [[],records.slice(1),[...records,records[0]],null])assert.throws(()=>checkRegistrations(invalid));
 for(const key of ["client","redirect","data","deploy"]){
  for(const other of [1,2,3]){
   const copy=structuredClone(records);
   copy[0][key]=copy[other][key];
   assert.throws(()=>checkRegistrations(copy));
  }
 }
});
test("reject ambiguous callback routes, reserved hosts, excess permissions and missing rollback",()=>{
 for(const path of ["http://x.veyrost.com/cb","https://veyrost.com/cb","https://account.veyrost.com/cb","https://user@x.veyrost.com/cb","https://x.veyrost.com.evil.invalid/cb","https://*.veyrost.com/cb","https://x.veyrost.com:999/cb","https://x.veyrost.com/a/../cb","https://x.veyrost.com/cb?a","https://x.veyrost.com/cb#x","https://x.veyrost.com/%2Fcb"]){
  assert.throws(()=>checkRegistrations([{...records[0],redirect:path},records[1]]));
 }
 for(const extra of [{scopes:"openid admin"},{rollback:""},{environment:"production"},{secret:"fixture"}]){
  assert.throws(()=>checkRegistrations([{...records[0],...extra},records[1]]));
 }
 const result=spawnSync(process.execPath,["scripts/product-registration.mjs"],{input:"private-fixture",encoding:"utf8"});
 assert.equal(result.status,1);
 assert.doesNotMatch(result.stdout+result.stderr,/private-fixture/);
});
