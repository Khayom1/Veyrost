// Operator-side Storage adapter, not a public endpoint. Inject a trusted
// server-only Storage SDK client and a complete database metadata inventory.
// Caller must enforce a durable freeze across all writers before erasure.
import {createHash} from "node:crypto";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validBucket=v=>typeof v==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(v);
const validPath=v=>typeof v==="string"&&v.length>0&&v.length<=1024&&!/[\\%\u0000-\u001f\u007f]/.test(v)&&v.split("/").every(p=>p&&p!=="."&&p!=="..");
const key=r=>JSON.stringify([r.bucket,r.name]);
function inventory(rows,subject){
 if(!Array.isArray(rows)||rows.length>10000)throw Error("invalid_storage_inventory");
 const result=new Map();
 for(const r of rows){
  if(!r||!validBucket(r.bucket)||!validPath(r.name)||!uuid.test(r.objectId||"")||typeof r.updatedAt!=="string"||!Number.isFinite(Date.parse(r.updatedAt))||!Number.isSafeInteger(r.size)||r.size<0||r.ownerId!==subject||(r.legacyOwner!=null&&r.legacyOwner!==subject))throw Error("unverified_storage_ownership");
  if(result.has(key(r)))throw Error("duplicate_storage_object");
  result.set(key(r),{bucket:r.bucket,name:r.name,objectId:r.objectId,updatedAt:r.updatedAt,size:r.size,ownerId:r.ownerId});
 }
 return result;
}
function same(a,b){return a.size===b.size&&[...a].every(([k,v])=>JSON.stringify(v)===JSON.stringify(b.get(k)));}
function bind(input){
 if(input?.identityVerified!==true||input?.inventoryVerified!==true||!uuid.test(input?.subject||"")||!uuid.test(input?.requestId||"")||typeof input?.readInventory!=="function"||typeof input?.storage?.from!=="function")throw Error("verified_storage_request_required");
 return inventory(input.objects,input.subject);
}
async function current(input){return inventory(await input.readInventory(input.subject),input.subject);}
export async function exportOwnedStorage(input){
 const approved=bind(input);
 const maxBytes=input.maxBytes??16*1024*1024;
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024*1024)throw Error("invalid_storage_budget");
 if([...approved.values()].reduce((n,r)=>n+r.size,0)>maxBytes)throw Error("storage_budget_exceeded");
 if(!same(approved,await current(input)))throw Error("storage_inventory_changed");
 const files=[];let bytes=0;
 for(const r of approved.values()){
  const {data,error}=await input.storage.from(r.bucket).download(r.name);
  if(error||!data||typeof data.arrayBuffer!=="function"||data.size!==r.size)throw Error("storage_download_unverified");
  const body=new Uint8Array(await data.arrayBuffer());
  bytes+=body.byteLength;
  if(body.byteLength!==r.size||bytes>maxBytes)throw Error("storage_budget_exceeded");
  files.push({bucket:r.bucket,name:r.name,objectId:r.objectId,sha256:createHash("sha256").update(body).digest("hex"),bytes:body});
 }
 if(!same(approved,await current(input)))throw Error("storage_inventory_changed");
 return {status:"operator_review_required",files,totalBytes:bytes,fullExportComplete:false};
}
export async function eraseOwnedStorage(input){
 const approved=bind(input);
 if(input.retentionApproved!==true||input.holdsResolved!==true||input.writesFrozen!==true||input.exportReviewed!==true||typeof input.verifyFreeze!=="function"||typeof input.verifyObjectAbsent!=="function")throw Error("storage_erasure_approval_required");
 const frozen=async()=>{if(await input.verifyFreeze(input.subject,input.requestId)!==true)throw Error("storage_freeze_unverified");};
 await frozen();
 if(!same(approved,await current(input)))throw Error("storage_inventory_changed");
 const remaining=new Map(approved);
 for(const r of approved.values()){
  await frozen();
  if(!same(remaining,await current(input)))throw Error("storage_inventory_changed");
  const {error}=await input.storage.from(r.bucket).remove([r.name]);
  if(error)throw Error("storage_remove_failed");
  // An independent read of the underlying object is required, not just a 2xx.
  if(await input.verifyObjectAbsent(r)!==true)throw Error("storage_removal_unverified");
  remaining.delete(key(r));
 }
 await frozen();
 if((await current(input)).size!==0)throw Error("storage_inventory_changed");
 return {status:"verified_storage_rows_and_objects_absent",subject:input.subject,requestId:input.requestId,removed:approved.size,backupVerified:false,accountErased:false};
}
