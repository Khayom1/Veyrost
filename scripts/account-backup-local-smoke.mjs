// Synthetic-only encrypted logical backup/restore drill. No remote DB, no production
// secrets, no persistent artifacts. The PostgreSQL container is disposable and networkless.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from "node:crypto";
import {assessRestore} from "./account-restore-gate.mjs";
assert.equal(process.env.GITHUB_ACTIONS,"true");
const container="veyrost-privacy-fixture";
const inspect=execFileSync("docker",["inspect","--format","{{.HostConfig.NetworkMode}}|{{index .Config.Labels \"veyrost.fixture\"}}",container],{encoding:"utf8"}).trim();
assert.equal(inspect,"none|account-privacy");
const run=(args,input)=>execFileSync("docker",["exec","-i",container,...args],{input,maxBuffer:16*1024*1024,stdio:["pipe","pipe","ignore"]});
const src="backup_source_fixture",dst="backup_restore_fixture";
const sql=(db,statement)=>run(["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d",db],statement).toString().trim();
run(["createdb","-U","postgres",src]);run(["createdb","-U","postgres",dst]);
const schema=readFileSync(new URL("../tests/account-privacy-candidate.sql",import.meta.url),"utf8").split("INSERT INTO auth.users")[0].split("\n").filter(x=>!x.startsWith("CREATE ROLE")).join("\n");
assert.ok(schema.includes("CREATE TABLE public.studio_projects"));
sql(src,schema);
sql(src,"CREATE TABLE auth.fixture_grants(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE);");
sql(src,readFileSync(new URL("../supabase/ACCOUNT-PRIVACY-CANDIDATE.sql",import.meta.url),"utf8"));
const a="00000000-0000-4000-8000-000000000011",b="00000000-0000-4000-8000-000000000012",requestId=randomUUID(),id=randomUUID();
sql(src,"INSERT INTO auth.users(id,email) VALUES ('"+a+"','synthetic-a@example.test'),('"+b+"','synthetic-b@example.test'); INSERT INTO public.studio_projects(owner_id,name,workspace) VALUES ('"+a+"','A','{}'),('"+b+"','B','{}'); INSERT INTO public.add_cars_listings(id,seller_id,make) VALUES (1,'"+a+"','A'),(2,'"+b+"','B'); INSERT INTO auth.fixture_grants VALUES ('"+a+"'),('"+b+"');");
const createdAt=Date.now();
const dump=run(["pg_dump","-U","postgres","-Fc","--no-owner","-d",src]);
assert.ok(dump.length>0&&dump.length<16*1024*1024);
const key=randomBytes(32),iv=randomBytes(12),aad=Buffer.from("VEYROST-SYNTHETIC-BACKUP-v1:"+id);
const cipher=createCipheriv("aes-256-gcm",key,iv);cipher.setAAD(aad);
const encrypted=Buffer.concat([cipher.update(dump),cipher.final()]),tag=cipher.getAuthTag();
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const checksum=hash(Buffer.concat([iv,tag,encrypted]));
function decrypt(bytes){const d=createDecipheriv("aes-256-gcm",key,iv);d.setAAD(aad);d.setAuthTag(tag);return Buffer.concat([d.update(bytes),d.final()]);}
const tampered=Buffer.from(encrypted);tampered[0]^=1;assert.throws(()=>decrypt(tampered));
const restored=decrypt(encrypted);assert.equal(hash(restored),hash(dump));
const count=(db,table,column,subject)=>Number(sql(db,"SELECT count(*) FROM "+table+" WHERE "+column+"='"+subject+"';"));
function suppress(db){const result=JSON.parse(sql(db,"BEGIN ISOLATION LEVEL SERIALIZABLE; SELECT veyrost_privacy.erase_owned_product_rows('"+a+"',veyrost_privacy.erasure_preflight('"+a+"')->'counts',true); DELETE FROM auth.users WHERE id='"+a+"'; COMMIT;"));assert.equal(result.studio,1);assert.equal(result.listings,1);}
function check(db){return {aIdentity:count(db,"auth.users","id",a),aStudio:count(db,"public.studio_projects","owner_id",a),aListings:count(db,"public.add_cars_listings","seller_id",a),bIdentity:count(db,"auth.users","id",b),bStudio:count(db,"public.studio_projects","owner_id",b),bListings:count(db,"public.add_cars_listings","seller_id",b),aGrants:count(db,"auth.fixture_grants","user_id",a),bGrants:count(db,"auth.fixture_grants","user_id",b)};}
suppress(src);const completedAt=Date.now();
run(["pg_restore","-U","postgres","--no-owner","--exit-on-error","-d",dst],restored);
assert.equal(check(dst).aIdentity,1,"old backup contains erased synthetic identity");
const now=Date.now();
const backup={id,sha256:checksum,verifiedSha256:hash(Buffer.concat([iv,tag,encrypted])),authenticatedEncryptionVerified:true,createdAt};
const inventory={backupId:id,from:createdAt,through:now,independentlyVerified:true,complete:true,cases:[{requestId,subject:a,completedAt,resources:["auth","studio","listings"]}]};
const environment={isolated:true,publicTrafficDisabled:true,outboundDisabled:true,jobsDisabled:true,targetVerified:true,schemaVerified:true,unrelatedOwnersVerified:true,backupCoverageVerified:true,currentHoldsVerified:true};
assert.equal(assessRestore({backup,inventory,receipts:[],environment,now}).readyForOwnerReview,false);
suppress(dst);
const proof=check(dst);
assert.deepEqual(proof,{aIdentity:0,aStudio:0,aListings:0,bIdentity:1,bStudio:1,bListings:1,aGrants:0,bGrants:1});
assert.deepEqual(proof,check(src));
const receipt={requestId,subject:a,backupId:id,independentlyVerified:true,identityDenied:true,grantsDenied:proof.aGrants===0,otherOwnersPreserved:proof.bGrants===1,evidenceSha256:hash(Buffer.from(JSON.stringify(proof))),resources:inventory.cases[0].resources.map(id=>({id,suppressionVerified:true}))};
// Synthetic grant rows are checked; no live gateway is configured. This
// verifies offline row suppression, not live login or token revocation.
const result=assessRestore({backup,inventory,receipts:[receipt],environment,now});
assert.equal(result.readyForOwnerReview,true);assert.equal(result.productionAuthorized,false);
key.fill(0);dump.fill(0);restored.fill(0);
console.log("PASS encrypted synthetic PostgreSQL dump/restore, tamper rejection, deleted-row suppression and unrelated owner preservation; no production authorization");
