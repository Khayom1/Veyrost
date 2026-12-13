// Release contract for independently registered products. No live mutations.
const actions = new Set(["delete","anonymize","retain_until"]);
const backupActions = new Set(["expire","restore_suppression"]);
const nonempty = value => typeof value === "string" && value.trim().length > 0;
export function validatePrivacyManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") return ["manifest_required"];
  for (const field of ["productId","owner","subjectMapping","revocationContract","requestAuthorization"]) {
    if (!nonempty(manifest[field])) errors.push(field + "_required");
  }
  if (!Array.isArray(manifest.resources) || !manifest.resources.length) return [...errors,"resources_required"];
  const seen = new Set();
  for (const resource of manifest.resources) {
    if (!resource || typeof resource !== "object" || !nonempty(resource.id) || seen.has(resource.id)) {
      errors.push("invalid_or_duplicate_resource"); continue;
    }
    const id = resource.id; seen.add(id);
    for (const field of ["store","ownerPredicate","exportAdapter","erasureAdapter","retentionApproval","processor"]) {
      if (!nonempty(resource[field])) errors.push(id+":"+field+"_required");
    }
    if (!Array.isArray(resource.exportFields) || !resource.exportFields.length || !resource.exportFields.every(nonempty) || resource.exportFields.includes("*")) errors.push(id+":explicit_export_fields_required");
    if (!Array.isArray(resource.excludedFields) || !resource.excludedFields.length || !resource.excludedFields.every(nonempty)) errors.push(id+":exclusions_required");
    if (Array.isArray(resource.exportFields) && Array.isArray(resource.excludedFields) && resource.exportFields.some(x=>resource.excludedFields.includes(x))) errors.push(id+":excluded_field_exported");
    if (!actions.has(resource.erasureAction)) errors.push(id+":invalid_erasure_action");
    if (!backupActions.has(resource.backupAction)) errors.push(id+":invalid_backup_action");
    if (resource.erasureAction==="retain_until" && (!Number.isSafeInteger(resource.retentionDays)||resource.retentionDays<1||!nonempty(resource.retentionBasis))) errors.push(id+":bounded_retention_required");
    if (resource.isolationTest !== "passed") errors.push(id+":isolation_not_verified");
  }
  return errors;
}
// The trusted coordinator supplies receipts after independent verification.
// This is a completion decision only, not an authorization or deletion endpoint.
export function erasureCompletion(manifest, receipts, {identityVerified=false, holdsResolved=false, externalReviewComplete=false, grantsRevoked=false, unknownDependencies=1}={}) {
  const errors=validatePrivacyManifest(manifest);
  if (identityVerified!==true || holdsResolved!==true || externalReviewComplete!==true || grantsRevoked!==true || unknownDependencies!==0) errors.push("review_or_revocation_pending");
  if (!Array.isArray(receipts)) return {complete:false,errors:[...errors,"receipts_required"]};
  const resources=Array.isArray(manifest?.resources)?manifest.resources:[];
  const known=new Set(resources.filter(x=>x&&typeof x==="object").map(x=>x.id));
  const found=new Map();
  for (const receipt of receipts) {
    if (!receipt||!known.has(receipt.resourceId)||found.has(receipt.resourceId)){errors.push("invalid_or_duplicate_receipt");continue;}
    found.set(receipt.resourceId,receipt);
  }
  for (const resource of resources) {
    if (!resource||typeof resource!=="object") continue;
    const receipt=found.get(resource.id);
    const expected=resource.erasureAction==="retain_until"?"retained_under_approved_policy":"verified_erased";
    if (receipt?.status!==expected || receipt?.backupVerified!==true) errors.push(resource.id+":completion_unverified");
  }
  return {complete:errors.length===0,errors};
}
