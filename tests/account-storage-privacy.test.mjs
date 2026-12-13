import test from "node:test";
import assert from "node:assert/strict";
import {exportOwnedStorage,eraseOwnedStorage} from "../scripts/account-storage-privacy.mjs";
const subject="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002",requestId="00000000-0000-4000-8000-000000000003";
const row={bucket:"private-fixture",name:"owned/a.txt",objectId:"00000000-0000-4000-8000-000000000004",updatedAt:"2026-01-01T00:00:00Z",size:3,ownerId:subject};
function setup(){
 let rows=[row];const calls=[];
 const data=new Map([[row.name,new Blob(["abc"])],["other.txt",new Blob(["foreign"])]]);
 const input={subject,requestId,identityVerified:true,inventoryVerified:true,objects:[row],readInventory:async id=>{assert.equal(id,subject);return rows;},storage:{from:bucket=>{assert.equal(bucket,row.bucket);return {download:async name=>({data:data.get(name),error:null}),remove:async names=>{calls.push(...names);for(const n of names){data.delete(n);rows=rows.filter(r=>r.name!==n);}return {error:null};}};}},retentionApproved:true,holdsResolved:true,writesFrozen:true,exportReviewed:true,verifyFreeze:async()=>true,verifyObjectAbsent:async r=>!data.has(r.name)};
 return {input,data,calls,setRows:r=>{rows=r;}};
}
test("storage export returns verified bytes with checksum but never claims full export",async()=>{const {input}=setup();const result=await exportOwnedStorage(input);assert.equal(result.totalBytes,3);assert.equal(result.files[0].sha256,"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");assert.equal(result.fullExportComplete,false);});
test("foreign owner, conflicting legacy owner, traversal and stale inventory fail closed",async()=>{for(const patch of [{ownerId:other},{legacyOwner:other},{name:"../other.txt"},{name:"a%2Fb"},{updatedAt:"bad"}]){const {input,calls}=setup();await assert.rejects(eraseOwnedStorage({...input,objects:[{...row,...patch}]}));assert.deepEqual(calls,[]);}const {input,setRows}=setup();setRows([{...row,size:4}]);await assert.rejects(exportOwnedStorage(input),/inventory_changed/);});
test("bounded bytes and missing file fail without a complete receipt",async()=>{const {input,data}=setup();await assert.rejects(exportOwnedStorage({...input,maxBytes:2}),/budget/);data.delete(row.name);await assert.rejects(exportOwnedStorage(input),/download_unverified/);});
test("deletes only approved storage object and retains unrelated data, requires backup review",async()=>{const {input,data,calls}=setup();const result=await eraseOwnedStorage(input);assert.deepEqual(calls,[row.name]);assert.ok(data.has("other.txt"));assert.equal(result.removed,1);assert.equal(result.backupVerified,false);assert.equal(result.accountErased,false);});
test("missing hold review, write freeze, export review or independent absence proof blocks completion",async()=>{for(const patch of [{holdsResolved:false},{writesFrozen:false},{exportReviewed:false},{verifyFreeze:async()=>false},{verifyObjectAbsent:async()=>false}]){const {input}=setup();await assert.rejects(eraseOwnedStorage({...input,...patch}));}});
test("a newly discovered object blocks a stale erasure plan before mutations",async()=>{const {input,calls,setRows}=setup();setRows([row,{...row,name:"new.txt",objectId:other}]);await assert.rejects(eraseOwnedStorage(input),/inventory_changed/);assert.deepEqual(calls,[]);});
