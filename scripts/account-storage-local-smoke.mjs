// Disposable local Supabase Storage integration. No hosted project accepted.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {execFileSync} from "node:child_process";
import {exportOwnedStorage,eraseOwnedStorage} from "./account-storage-privacy.mjs";
assert.equal(process.env.GITHUB_ACTIONS,"true","CI only");
assert.equal(process.argv.length,3);
const cfg=JSON.parse(await readFile(process.argv[2],"utf8"));
const api=new URL(cfg.API_URL),db=new URL(cfg.DB_URL);
assert.ok(api.protocol==="http:"&&["localhost","127.0.0.1"].includes(api.hostname)&&api.port==="54321");
assert.ok(db.protocol==="postgresql:"&&["localhost","127.0.0.1"].includes(db.hostname)&&db.port==="54322");
const pub=cfg.PUBLISHABLE_KEY||cfg.ANON_KEY,admin=cfg.SERVICE_ROLE_KEY;
assert.ok(typeof pub==="string"&&pub.length>0&&typeof admin==="string"&&admin.length>0);
const sql=(statement,vars={})=>execFileSync("psql",[db.href,"-X","-qAt","-v","ON_ERROR_STOP=1",...Object.entries(vars).flatMap(([k,v])=>["-v",k+"="+v])],{input:statement,encoding:"utf8",stdio:["pipe","pipe","ignore"],maxBuffer:1024*1024}).trim();
async function req(path,{method="GET",token=admin,body,contentType="application/json"}={}){
 const headers={apikey:token===admin?admin:pub,Authorization:"Bearer "+token};
 if(body!==undefined)headers["Content-Type"]=contentType;
 return fetch(new URL(path,api),{method,headers,body:body===undefined?undefined:contentType==="application/json"?JSON.stringify(body):body,redirect:"error",signal:AbortSignal.timeout(15000)});
}
const must=async(promise,label)=>{const res=await promise;assert.ok(res.ok,label+" status="+res.status);return res;};
async function identity(){
 const credentials={email:"storage-"+randomUUID()+"@example.com",password:"Fixture-"+randomUUID()};
 const created=await (await must(req("/auth/v1/admin/users",{method:"POST",body:{...credentials,email_confirm:true}}),"create fixture")).json();
 const signed=await (await must(req("/auth/v1/token?grant_type=password",{method:"POST",token:pub,body:credentials}),"sign in fixture")).json();
 assert.ok(/^[a-f0-9-]{36}$/.test(created.id)&&signed.user?.id===created.id&&typeof signed.access_token==="string");
 return {id:created.id,token:signed.access_token};
}
const a=await identity(),b=await identity();
const bucket="privacy-fixture-"+randomUUID();
await must(req("/storage/v1/bucket",{method:"POST",body:{id:bucket,name:bucket,public:false}}),"create private bucket");
sql("CREATE POLICY fixture_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id=:'bucket' AND owner_id=(SELECT auth.uid())::text); CREATE POLICY fixture_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id=:'bucket' AND owner_id=(SELECT auth.uid())::text); CREATE POLICY fixture_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id=:'bucket' AND owner_id=(SELECT auth.uid())::text) WITH CHECK (bucket_id=:'bucket' AND owner_id=(SELECT auth.uid())::text); CREATE POLICY fixture_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id=:'bucket' AND owner_id=(SELECT auth.uid())::text);",{bucket});
const aPath="a/fixture.txt",bPath="b/fixture.txt";
const objectPath=(name,read=false)=>"/storage/v1/object/"+(read?"authenticated/":"")+bucket+"/"+name.split("/").map(encodeURIComponent).join("/");
const upload=(token,name,body)=>req(objectPath(name),{method:"POST",token,body,contentType:"text/plain"});
const download=(token,name)=>req(objectPath(name,true),{token});
await must(upload(a.token,aPath,"abc"),"upload A");
await must(upload(b.token,bPath,"foreign"),"upload B");
assert.equal(await (await must(download(a.token,aPath),"A reads own file")).text(),"abc");
assert.ok(!(await download(a.token,bPath)).ok,"A must not read B");
assert.ok(!(await download(b.token,aPath)).ok,"B must not read A");
const readInventory=async subject=>JSON.parse(sql("SELECT coalesce(jsonb_agg(jsonb_build_object('bucket',bucket_id,'name',name,'objectId',id,'updatedAt',updated_at,'size',(metadata->>'size')::bigint,'ownerId',owner_id,'legacyOwner',owner)),'[]'::jsonb) FROM storage.objects WHERE owner_id=:'subject' OR owner::text=:'subject';",{subject}));
const objects=await readInventory(a.id);
assert.equal(objects.length,1);
assert.equal(objects[0].name,aPath);
const storage={from(name){
 assert.equal(name,bucket);
 return {download:async path=>{const response=await download(admin,path);return response.ok?{data:await response.blob(),error:null}:{data:null,error:true};},remove:async paths=>{const response=await req("/storage/v1/object/"+bucket,{method:"DELETE",body:{prefixes:paths}});return {error:!response.ok};}};
}};
const requestId=randomUUID();
const input={subject:a.id,requestId,identityVerified:true,inventoryVerified:true,objects,readInventory,storage};
const exported=await exportOwnedStorage(input);
assert.equal(exported.totalBytes,3);
assert.equal(exported.files[0].sha256,"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
// Restrictive policies in this disposable fixture block writes by A even if
// A already holds an access token. Service-role and signed URLs are separate.
sql("CREATE POLICY fixture_freeze_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid())<>:'subject'::uuid); CREATE POLICY fixture_freeze_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING ((SELECT auth.uid())<>:'subject'::uuid) WITH CHECK ((SELECT auth.uid())<>:'subject'::uuid); CREATE POLICY fixture_freeze_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING ((SELECT auth.uid())<>:'subject'::uuid);",{subject:a.id});
assert.ok(!(await upload(a.token,"a/new.txt","blocked")).ok,"frozen owner cannot create file");
const blockedUpdate=await req(objectPath(aPath),{method:"PUT",token:a.token,body:"blocked",contentType:"text/plain"});
assert.ok(!blockedUpdate.ok,"frozen owner cannot replace file");
await req("/storage/v1/object/"+bucket,{method:"DELETE",token:a.token,body:{prefixes:[aPath]}});
assert.equal(await (await must(download(admin,aPath),"frozen delete preserved object")).text(),"abc");
const receipt=await eraseOwnedStorage({...input,retentionApproved:true,holdsResolved:true,writesFrozen:true,exportReviewed:true,verifyFreeze:async(subject,id)=>subject===a.id&&id===requestId&&sql("SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname IN ('fixture_freeze_insert','fixture_freeze_update','fixture_freeze_delete') AND permissive='RESTRICTIVE';")==="3",verifyObjectAbsent:async row=>{
 const res=await download(admin,row.name);
 if(res.ok)return false;
 const error=await res.json().catch(()=>null);
 return [400,404].includes(res.status)&&["404","NoSuchKey","not_found","notFound"].includes(String(error?.statusCode??error?.code??error?.error??""));
}});
assert.equal(receipt.removed,1);
assert.equal(receipt.backupVerified,false);
assert.equal((await readInventory(a.id)).length,0);
assert.equal((await readInventory(b.id)).length,1);
assert.equal(await (await must(download(b.token,bPath),"B survives erasure")).text(),"foreign");
assert.ok(!(await upload(a.token,"a/after.txt","blocked")).ok);
console.log("PASS real disposable Storage API: A/B owner isolation, checksum export, stale-session write freeze, verified removal and unrelated object preserved");
