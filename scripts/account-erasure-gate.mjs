// Pure operator-side cross-product release gate. No network, no user data mutations.
// The trusted operator supplies verified adapter receipts. This module is not an
// authentication service or proof that an external processor really erased data.
import {validatePrivacyManifest} from "./product-privacy-contract.mjs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(s);
export function assessAccountErasure({subject,requestId,expectedProductIds,manifests,receipts,review,now}={}){
 const errors=[];
 if(!uuid.test(subject||"")||!uuid.test(requestId||""))errors.push("invalid_request_binding");
 if(!Number.isSafeInteger(now)||now<0)errors.push("invalid_trusted_time");
 if(review?.subject!==subject||review?.requestId!==requestId||review?.identityVerified!==true||review?.holdsResolved!==true||review?.allStoresInventoried!==true||review?.writesFrozen!==true||review?.grantsRevoked!==true||review?.sessionsRevoked!==true||review?.unknownDependencies!==0)errors.push("review_or_revocation_pending");
 if(!Array.isArray(expectedProductIds)||!expectedProductIds.length||!expectedProductIds.every(validId)||new Set(expectedProductIds).size!==expectedProductIds.length)return {complete:false,authDeletionAllowed:false,errors:[...errors,"invalid_product_inventory"]};
 if(!Array.isArray(manifests)||!Array.isArray(receipts))return {complete:false,authDeletionAllowed:false,errors:[...errors,"missing_manifests_or_receipts"]};
 const expected=new Set(expectedProductIds),products=new Map(),resources=new Map();
 for(const m of manifests){
  if(!m||!expected.has(m.productId)||products.has(m.productId)){errors.push("unexpected_or_duplicate_product");continue;}
  products.set(m.productId,m);
  if(validatePrivacyManifest(m).length){errors.push(m.productId+":invalid_manifest");continue;}
  for(const res of m.resources){
   if(!validId(res.id)){errors.push(m.productId+":invalid_resource_id");continue;}
   resources.set(m.productId+"/"+res.id,res);
  }
 }
 for(const id of expected)if(!products.has(id))errors.push(id+":manifest_missing");
 const seen=new Set();
 for(const receipt of receipts){
  const key=receipt?.productId+"/"+receipt?.resourceId;
  if(!resources.has(key)||seen.has(key)){errors.push("unexpected_or_duplicate_receipt");continue;}
  seen.add(key);
  const res=resources.get(key);
  if(receipt.subject!==subject||receipt.requestId!==requestId||receipt.verified!==true||receipt.backupVerified!==true||receipt.backupAction!==res.backupAction||!Number.isSafeInteger(receipt.verifiedAt)||receipt.verifiedAt<0||receipt.verifiedAt>now)errors.push(key+":unverified_receipt");
  if(res.erasureAction==="retain_until"){
   if(receipt.status!=="retained_under_approved_policy"||receipt.retentionApproval!==res.retentionApproval||!Number.isSafeInteger(receipt.retainUntil)||receipt.retainUntil<=now||receipt.retainUntil-receipt.verifiedAt>res.retentionDays*86400000||receipt.accessRestricted!==true||receipt.expiryScheduled!==true)errors.push(key+":retention_unverified");
  }else if(receipt.status!=="verified_erased"||receipt.action!==res.erasureAction)errors.push(key+":erasure_unverified");
 }
 for(const key of resources.keys())if(!seen.has(key))errors.push(key+":receipt_missing");
 // This is only the precondition for a separate reviewed Auth admin operation.
 // Completion also requires independent post-deletion proof; never infer it here.
 return {complete:false,authDeletionAllowed:errors.length===0,errors};
}
