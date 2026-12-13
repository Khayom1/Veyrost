import assert from "node:assert/strict";
import {randomBytes,randomUUID,createHmac} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
// Standalone GoTrue fixture only. No hosted URLs or project keys accepted.
const base="http://127.0.0.1:19997";
const fresh=()=>randomBytes(32).toString("base64url")+"!Aa9";
const knownFixture="passwordpassword"; // Public test value, never a user credential.
const email=()=>randomUUID()+"@example.com";
async function request(path,method,body,token){
 const response=await fetch(base+path,{method,headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error",signal:AbortSignal.timeout(20000)});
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

 // Integration against the same disposable GoTrue and database, no live stores.
 const secret=process.env.VEYROST_FIXTURE_JWT;
 assert.ok(process.env.GITHUB_ACTIONS==="true"&&/^[a-f0-9]{96}$/.test(secret||""),"isolated CI fixture required");
 const marker=execFileSync("docker",["inspect","--format",'{{index .Config.Labels "veyrost.fixture"}}',"veyrost-hibp-db"],{encoding:"utf8"}).trim();
 assert.equal(marker,"account-native-hibp");
 const sql=statement=>execFileSync("docker",["exec","-i","veyrost-hibp-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],{input:statement,encoding:"utf8",maxBuffer:8*1024*1024,stdio:["pipe","pipe","pipe"]}).trim();
 const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
 const first=await request("/token?grant_type=password","POST",{email:address,password:replacement});
 assert.equal(first.status,200);
 const otherAddress=email(),otherPassword=fresh();
 assert.equal((await request("/signup","POST",{email:otherAddress,password:otherPassword})).status,200);
 const second=await request("/token?grant_type=password","POST",{email:otherAddress,password:otherPassword});
 assert.equal(second.status,200);
 const subject=first.body.user?.id,other=second.body.user?.id;
 assert.ok(idPattern.test(subject)&&idPattern.test(other)&&subject!==other);
 const fixtureSchema=readFileSync(new URL("../tests/account-privacy-candidate.sql",import.meta.url),"utf8").split("INSERT INTO auth.users")[0].split("\n").filter(line=>/^CREATE (SCHEMA (storage|veyrost_vrc);|TABLE (public|storage|veyrost_vrc)\.)/.test(line)).join("\n");
 assert.ok(fixtureSchema.includes("CREATE TABLE public.studio_projects")&&fixtureSchema.includes("CREATE TABLE storage.objects"));
 sql(fixtureSchema);
 sql(readFileSync(new URL("../supabase/ACCOUNT-PRIVACY-CANDIDATE.sql",import.meta.url),"utf8"));
 sql("INSERT INTO public.add_cars_listings(id,seller_id,make) VALUES (1,'"+subject+"','fixture-first'),(2,'"+other+"','fixture-other'); INSERT INTO public.studio_projects(owner_id,name,workspace) VALUES ('"+subject+"','fixture-first','{}'),('"+other+"','fixture-other','{}');");
 const snapshot=JSON.parse(sql("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT veyrost_privacy.collect_structured_snapshot('"+subject+"'); COMMIT;"));
 assert.equal(snapshot.subject,subject);
 assert.equal(snapshot.data.profile[0].id,subject);
 assert.equal(snapshot.data.listings.length,1);
 assert.equal(snapshot.data.studio.length,1);
 assert.equal(snapshot.full_export_complete,false);
 assert.ok(!JSON.stringify(snapshot).includes("fixture-other"));
 // Only these two approved fixture tables are covered; real providers are not simulated.
 const erased=JSON.parse(sql("BEGIN ISOLATION LEVEL SERIALIZABLE; SELECT veyrost_privacy.erase_owned_product_rows('"+subject+"',veyrost_privacy.erasure_preflight('"+subject+"')->'counts',true); COMMIT;"));
 assert.equal(erased.listings,1);
 assert.equal(erased.studio,1);
 assert.equal(erased.account_erased,false);
 const count=(table,field,id)=>Number(sql("SELECT count(*) FROM "+table+" WHERE "+field+"='"+id+"';"));
 assert.equal(count("public.add_cars_listings","seller_id",other),1);
 assert.equal(count("public.studio_projects","owner_id",other),1);
 const logout=await fetch(base+"/logout?scope=global",{method:"POST",headers:{authorization:"Bearer "+first.body.access_token},redirect:"error",signal:AbortSignal.timeout(20000)});
 assert.ok(logout.ok,"fixture global logout failed");
 const refresh=await request("/token?grant_type=refresh_token","POST",{refresh_token:first.body.refresh_token});
 assert.ok(refresh.status>=400&&refresh.status<500,"revoked refresh token still valid");
 const encode=obj=>Buffer.from(JSON.stringify(obj)).toString("base64url");
 const now=Math.floor(Date.now()/1000);
 const unsigned=encode({alg:"HS256",typ:"JWT"})+"."+encode({role:"service_role",aud:"authenticated",iat:now,exp:now+120});
 const admin=unsigned+"."+createHmac("sha256",secret).update(unsigned).digest("base64url");
 const deleted=await fetch(base+"/admin/users/"+subject,{method:"DELETE",headers:{authorization:"Bearer "+admin},redirect:"error",signal:AbortSignal.timeout(20000)});
 assert.ok(deleted.ok,"fixture admin deletion failed");
 assert.equal(count("auth.users","id",subject),0);
 assert.equal(count("auth.users","id",other),1);
 const oldLogin=await request("/token?grant_type=password","POST",{email:address,password:replacement});
 assert.ok(oldLogin.status>=400&&oldLogin.status<500);
 const oldSession=await request("/user","GET",undefined,first.body.access_token);
 assert.ok(oldSession.status>=400&&oldSession.status<500);
 assert.equal((await request("/user","GET",undefined,second.body.access_token)).status,200);
 assert.equal(count("public.add_cars_listings","seller_id",other),1);
 assert.equal(count("public.studio_projects","owner_id",other),1);
 console.log("PASS disposable Auth + structured snapshot + scoped product deletion + global revocation + admin deletion + unrelated identity isolation");
