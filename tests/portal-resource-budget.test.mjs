import test from "node:test";
import assert from "node:assert/strict";
import {RESOURCE_BUDGET,auditArtifactBudget,auditLabResourceBudget} from "../scripts/portal-resource-budget.mjs";
test("release budgets accept observed baseline and boundary, reject missing or excessive inventory",()=>{
 assert.deepEqual(auditArtifactBudget({bytes:2334648,files:120}),[]);
 assert.deepEqual(auditArtifactBudget({bytes:RESOURCE_BUDGET.artifactBytes,files:RESOURCE_BUDGET.artifactFiles}),[]);
 assert.equal(auditArtifactBudget({bytes:RESOURCE_BUDGET.artifactBytes+1,files:201}).length,2);
 for(const x of [undefined,{}, {bytes:NaN,files:0},{bytes:"123",files:1.5}])assert.equal(auditArtifactBudget(x).length,2);
});
test("lab budget enforces both request and transfer ceilings and rejects incomplete or duplicated samples",()=>{
 const s={path:"/",width:320,transferBytes:582560,resourceCount:15};
 assert.deepEqual(auditLabResourceBudget([s]),[]);
 assert.equal(auditLabResourceBudget([{...s,transferBytes:819201,resourceCount:25}]).length,2);
 assert.equal(auditLabResourceBudget([{...s,transferBytes:null,resourceCount:undefined}]).length,2);
 assert.equal(auditLabResourceBudget([s,s])[0].reason,"duplicate-sample");
 assert.equal(auditLabResourceBudget([])[0].reason,"no-samples");
});