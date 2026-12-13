import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
// Standalone GoTrue fixture only. No hosted URLs or project keys accepted.
const base="http://127.0.0.1:19997";
const fresh=()=>randomBytes(32).toString("base64url")+"!Aa9";
const knownFixture="passwordpassword"; // Public test value, never a user credential.
const email=()=>randomUUID()+"@example.com";
async function request(path,method,body,token){
 const response=await fetch(base+path,{method,headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(20000)});
 return {status:response.status,body:await response.json()};
}
function pwned(result){
 assert.ok(result.status>=400&&result.status<500,"expected native password policy rejection, not transport failure");
 assert.ok(result.body?.weak_password?.reasons?.includes("pwned"),"expected explicit pwned reason");
}
const rejected=await request("/signup","POST",{email:email(),password:knownFixture});
pwned(rejected);
const address=email(),password=fresh();
const signup=await request("/signup","POST",{email:address,password});
assert.ok(signup.status>=200&&signup.status<300,"random fixture signup must succeed; status="+signup.status+" code="+String(signup.body?.error_code??signup.body?.code??"unknown").slice(0,80));
const login=await request("/token?grant_type=password","POST",{email:address,password});
assert.equal(login.status,200,"initial sign in must succeed");
assert.ok(typeof login.body.access_token==="string"&&login.body.access_token.length>0);
const rejectedUpdate=await request("/user","PUT",{password:knownFixture},login.body.access_token);
pwned(rejectedUpdate);
const unchanged=await request("/token?grant_type=password","POST",{email:address,password});
assert.equal(unchanged.status,200,"failed update must preserve previous credential");
const replacement=fresh();
const changed=await request("/user","PUT",{password:replacement},unchanged.body.access_token);
assert.ok(changed.status>=200&&changed.status<300,"valid replacement must succeed");
assert.equal((await request("/token?grant_type=password","POST",{email:address,password:replacement})).status,200);
console.log("PASS native self-hosted HIBP: direct signup and direct password update; valid random credentials still work");
