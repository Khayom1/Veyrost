// Offline restore acceptance gate. Trusted operator inputs only; never opens routes,
// runs SQL, or marks production approved. Receipt collection is independently verified.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// PostgreSQL UUID spelling is case-insensitive; never coerce non-string evidence.
const canonicalUuid=value=>typeof value==="string"&&uuid.test(value)?value.toLowerCase():null;
const digest=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const time=n=>Number.isSafeInteger(n)&&n>=0;
export function assessRestore({backup,inventory,receipts,environment,now}={}){
 const errors=[];
 const backupId=canonicalUuid(backup?.id);
 if(!time(now)||!backupId||!digest(backup?.sha256)||backup?.sha256!==backup?.verifiedSha256||backup?.authenticatedEncryptionVerified!==true||!time(backup?.createdAt)||backup.createdAt>now)errors.push("backup_integrity_unverified");
 if(environment?.isolated!==true||environment?.publicTrafficDisabled!==true||environment?.outboundDisabled!==true||environment?.jobsDisabled!==true||environment?.targetVerified!==true)errors.push("restore_not_isolated");
 if(inventory?.independentlyVerified!==true||inventory?.complete!==true||!backupId||canonicalUuid(inventory?.backupId)!==backupId||inventory?.from!==backup?.createdAt||!time(inventory?.through)||inventory.through!==now||!Array.isArray(inventory?.cases)||!Array.isArray(receipts))return {readyForOwnerReview:false,productionAuthorized:false,errors:[...errors,"suppression_inventory_incomplete"]};
 const pending=new Map(),seen=new Set();
 for(const c of inventory.cases){
  const requestId=canonicalUuid(c?.requestId),subject=canonicalUuid(c?.subject);
  if(!requestId||!subject||!time(c?.completedAt)||c.completedAt<inventory.from||c.completedAt>inventory.through||pending.has(requestId)||!Array.isArray(c.resources)||!c.resources.length||c.resources.some(x=>typeof x!=="string"||!/^[a-z0-9][a-z0-9._/-]{0,127}$/.test(x))||new Set(c.resources).size!==c.resources.length){errors.push("invalid_suppression_case");continue;}
  pending.set(requestId,{subject,resources:c.resources});
 }
 for(const receipt of receipts){
  const requestId=canonicalUuid(receipt?.requestId),c=pending.get(requestId);
  if(!c||seen.has(requestId)){errors.push("unexpected_or_duplicate_restore_receipt");continue;}
  seen.add(requestId);
  const resources=receipt.resources;
  if(canonicalUuid(receipt.subject)!==c.subject||canonicalUuid(receipt.backupId)!==backupId||receipt.independentlyVerified!==true||receipt.identityDenied!==true||receipt.grantsDenied!==true||receipt.otherOwnersPreserved!==true||!digest(receipt.evidenceSha256)||!Array.isArray(resources)||resources.length!==c.resources.length||new Set(resources.map(x=>x?.id)).size!==resources.length||resources.some(x=>!c.resources.includes(x?.id)||x?.suppressionVerified!==true))errors.push("suppression_unverified");
 }
 for(const k of pending.keys())if(!seen.has(k))errors.push("suppression_receipt_missing");
 if(environment?.schemaVerified!==true||environment?.unrelatedOwnersVerified!==true||environment?.backupCoverageVerified!==true||environment?.currentHoldsVerified!==true)errors.push("restore_integrity_review_pending");
 return {readyForOwnerReview:errors.length===0,productionAuthorized:false,errors};
}
