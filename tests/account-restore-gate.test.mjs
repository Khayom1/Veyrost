import test from "node:test";
import assert from "node:assert/strict";
import {assessRestore} from "../scripts/account-restore-gate.mjs";
const subject="00000000-0000-4000-8000-000000000001",requestId="00000000-0000-4000-8000-000000000002",id="00000000-0000-4000-8000-000000000003",sha256="a".repeat(64);
const backup={id,sha256,verifiedSha256:sha256,authenticatedEncryptionVerified:true,createdAt:1000};
const inventory={backupId:id,from:1000,through:3000,independentlyVerified:true,complete:true,cases:[{subject,requestId,completedAt:2000,resources:["auth","studio"]}]};
const receipt={subject,requestId,backupId:id,independentlyVerified:true,identityDenied:true,grantsDenied:true,otherOwnersPreserved:true,evidenceSha256:sha256,resources:[{id:"auth",suppressionVerified:true},{id:"studio",suppressionVerified:true}]};
const environment={isolated:true,publicTrafficDisabled:true,outboundDisabled:true,jobsDisabled:true,targetVerified:true,schemaVerified:true,unrelatedOwnersVerified:true,backupCoverageVerified:true,currentHoldsVerified:true};
const input={backup,inventory,receipts:[receipt],environment,now:3000};
test("complete verified restore permits owner review only",()=>assert.deepEqual(assessRestore(input),{readyForOwnerReview:true,productionAuthorized:false,errors:[]}));
test("corrupt backup, stale inventory, missing cases and unsafe restore environment block",()=>{for(const patch of [{backup:{...backup,verifiedSha256:"b".repeat(64)}},{inventory:{...inventory,through:2999}},{receipts:[]},{environment:{...environment,outboundDisabled:false}},{environment:{...environment,currentHoldsVerified:false}}])assert.equal(assessRestore({...input,...patch}).readyForOwnerReview,false);});
test("wrong identity, missing resource, duplicate resource or surviving grant blocks",()=>{for(const patch of [{subject:id},{resources:[receipt.resources[0]]},{resources:[receipt.resources[0],receipt.resources[0]]},{grantsDenied:false},{otherOwnersPreserved:false}])assert.equal(assessRestore({...input,receipts:[{...receipt,...patch}]}).readyForOwnerReview,false);});
test("zero cases requires complete and independently verified inventory",()=>{assert.equal(assessRestore({...input,inventory:{...inventory,cases:[]},receipts:[]}).readyForOwnerReview,true);assert.equal(assessRestore({...input,inventory:{...inventory,cases:[],complete:false},receipts:[]}).readyForOwnerReview,false);});

const requestA="aaaaaaaa-0000-4000-8000-000000000001";
const requestB="bbbbbbbb-0000-4000-8000-000000000002";
const ownerA="aaaaaaaa-0000-4000-8000-000000000003";
const ownerB="bbbbbbbb-0000-4000-8000-000000000004";
const backupId="cccccccc-0000-4000-8000-000000000005";
const caseA={...inventory.cases[0],requestId:requestA,subject:ownerA};
const caseB={...inventory.cases[0],requestId:requestB,subject:ownerB};
const receiptA={...receipt,requestId:requestA,subject:ownerA,backupId};
const receiptB={...receipt,requestId:requestB,subject:ownerB,backupId};
const multiOwner={...input,backup:{...backup,id:backupId},inventory:{...inventory,backupId,cases:[caseA,caseB]},receipts:[receiptA,receiptB]};

test("two distinct synthetic identities pass, but swapped receipts fail",()=>{
 assert.equal(assessRestore(multiOwner).readyForOwnerReview,true);
 assert.equal(assessRestore({...multiOwner,receipts:[{...receiptA,subject:ownerB},{...receiptB,subject:ownerA}]}).readyForOwnerReview,false);
});
test("UUID spelling aliases match the same logical backup, request and subject",()=>{
 const result=assessRestore({...multiOwner,inventory:{...multiOwner.inventory,backupId:backupId.toUpperCase()},receipts:[{...receiptA,requestId:requestA.toUpperCase(),subject:ownerA.toUpperCase(),backupId:backupId.toUpperCase()},receiptB]});
 assert.deepEqual(result,{readyForOwnerReview:true,productionAuthorized:false,errors:[]});
});
test("case-variant duplicates cannot count as independent suppression cases",()=>{
 const result=assessRestore({...multiOwner,inventory:{...multiOwner.inventory,cases:[caseA,{...caseB,requestId:requestA.toUpperCase()}]},receipts:[receiptA,{...receiptB,requestId:requestA.toUpperCase()}]});
 assert.equal(result.readyForOwnerReview,false);
 assert.ok(result.errors.includes("invalid_suppression_case"));
 assert.equal(result.productionAuthorized,false);
});
test("case-variant duplicate receipt is rejected even when all cases are covered",()=>{
 const result=assessRestore({...multiOwner,receipts:[receiptA,{...receiptA,requestId:requestA.toUpperCase()},receiptB]});
 assert.equal(result.readyForOwnerReview,false);
 assert.ok(result.errors.includes("unexpected_or_duplicate_restore_receipt"));
});
test("UUID arrays and objects cannot be coerced into identity evidence",()=>{
 for(const invalid of [[ownerA],{toString:()=>ownerA}]){
  const result=assessRestore({...multiOwner,inventory:{...multiOwner.inventory,cases:[{...caseA,subject:invalid},caseB]},receipts:[{...receiptA,subject:invalid},receiptB]});
  assert.equal(result.readyForOwnerReview,false);
  assert.ok(result.errors.includes("invalid_suppression_case"));
 }
 for(const invalid of [[requestA],{toString:()=>requestA}]){
  const result=assessRestore({...multiOwner,inventory:{...multiOwner.inventory,cases:[{...caseA,requestId:invalid},caseB]},receipts:[{...receiptA,requestId:invalid},receiptB]});
  assert.equal(result.readyForOwnerReview,false);
 }
 const invalidBackup=[backupId];
 assert.equal(assessRestore({...multiOwner,backup:{...backup,id:invalidBackup},inventory:{...multiOwner.inventory,backupId:invalidBackup},receipts:[{...receiptA,backupId:invalidBackup},{...receiptB,backupId:invalidBackup}]}).readyForOwnerReview,false);
});
