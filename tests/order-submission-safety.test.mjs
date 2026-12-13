import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateOrderFields,createCustomerSessionGate} from "../assets/order-submission-safety.mjs";
const today="2026-12-10";
const draft={service:"website",currency:"TJS",min:"",max:"",method:"email",contact:" test@example.invalid ",title:" Example site ",details:" A clear project description of at least thirty characters. ",deadline:""};
test("valid requests are normalized to the existing server payload",()=>{
 const v=validateOrderFields(draft,today);assert.equal(v.ok,true);
 assert.deepEqual(v.payload,{preferred_contact:"email",contact_value:"test@example.invalid",service_type:"website",project_title:"Example site",description:draft.details.trim(),budget_min:null,budget_max:null,budget_currency:"TJS",deadline:null});
 for(const service of ["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit","other"])assert.equal(validateOrderFields({...draft,service},today).ok,true);
});
test("budget is bounded and checked exactly in cents",()=>{
 for(const min of ["-1","1e2","NaN","Infinity","1.001","10000000000","9999999999.999"," ","1,00"])assert.equal(validateOrderFields({...draft,min},today).reason,"budget",min);
 assert.equal(validateOrderFields({...draft,min:"0.20",max:"0.19"},today).reason,"budget");
 assert.equal(validateOrderFields({...draft,min:".5",max:"9999999999.99"},today).payload.budget_max,9999999999.99);
 assert.equal(validateOrderFields({...draft,min:"0",max:"0"},today).payload.budget_min,0);
});
test("rejects invalid service, currency, contact and text without sending them",()=>{
 for(const change of [{service:"admin"},{currency:"EUR"}])assert.equal(validateOrderFields({...draft,...change},today).reason,"service");
 for(const change of [{method:"other",contact:"+123456789"},{contact:"bad email"},{method:"phone",contact:"123"},{method:"telegram",contact:"@bad!"},{contact:"a".repeat(181)+"@example.invalid"}])assert.equal(validateOrderFields({...draft,...change},today).reason,"contact");
 for(const change of [{title:"  "},{title:"a".repeat(141)},{details:"short"},{details:"a".repeat(5001)}])assert.equal(validateOrderFields({...draft,...change},today).reason,"project");
 assert.equal(validateOrderFields({...draft,method:"telegram",contact:"@example_123"},today).ok,true);
 assert.equal(validateOrderFields({...draft,method:"phone",contact:"+992 900 000 000"},today).ok,true);
});
test("target dates must be real calendar dates and not in the past",()=>{
 for(const deadline of ["2026-12-09","2027-02-29","2026-13-01","2026-12-32","12/10/2026","2026-1-1"])assert.equal(validateOrderFields({...draft,deadline},today).reason,"date",deadline);
 for(const deadline of ["2026-12-10","2028-02-29","2027-01-01"])assert.equal(validateOrderFields({...draft,deadline},today).ok,true);
});
test("single-flight submission and generation guards invalidate stale callbacks",()=>{
 const gate=createCustomerSessionGate();assert.equal(gate.beginOrder(),null);
 gate.changeOwner("A");const first=gate.beginOrder();assert.ok(first);assert.equal(gate.beginOrder(),null);assert.equal(gate.pending(),true);
 assert.equal(gate.changeOwner("A"),false);assert.ok(gate.current(first));
 gate.changeOwner("B");assert.equal(gate.current(first),false);const second=gate.beginOrder();
 assert.equal(gate.finishOrder(first),false);assert.ok(gate.pending());
 gate.changeOwner("A");const third=gate.beginOrder();assert.equal(gate.current(first),false);assert.equal(gate.finishOrder(second),false);
 assert.equal(gate.finishOrder(third),true);assert.equal(gate.pending(),false);
});
test("portal gates asynchronous writes and local controls without changing server privileges",()=>{
 const html=readFileSync(new URL("../orders.html",import.meta.url),"utf8");
 const manifest=readFileSync(new URL("../hosting/portal-assets.mjs",import.meta.url),"utf8");
 assert.match(html,/const token=customerSession.beginOrder\(\)/);
 const safety=readFileSync(new URL("../assets/order-submission-safety.mjs",import.meta.url),"utf8");
 assert.match(html,/const current=\(\)=>customerSession.current\(token\);const submitted=await submitCustomerOrder\(\{owner,payload,current,/);
 assert.match(html,/if\(!submitted\)return;if\(!customerSession.current\(token\)\)return;/);
 const reconcile=safety.slice(safety.indexOf("export async function submitCustomerOrder"));
 assert.match(reconcile,/if\(!current\(\)\)return false;\s*const prior=await runBoundedQuery\(budget,lookup\);\s*if\(!current\(\)\)return false;/);
 assert.match(reconcile,/row.customer_id!==owner\|\|row.idempotency_key!==payload.idempotency_key/);
 assert.match(html,/if\(customerSession.finishOrder\(token\)\)syncOrderBusy\(\)/);
 assert.match(html,/if\(authEvents!==observed\)return/);
 assert.match(manifest,/"assets\/order-submission-safety.mjs"/);
});

import {submitCustomerOrder} from "../assets/order-submission-safety.mjs";
test("ambiguous insert recovers only the identical owned order and never writes twice",async()=>{
 const payload={...validateOrderFields(draft,today).payload,idempotency_key:"fixture",customer_name:"Example"};
 const row={...payload,id:"1",customer_id:"A"};
 let writes=0;
 const submit=patch=>submitCustomerOrder({owner:"A",payload,current:()=>true,
  insert:async()=>{writes++;throw Error("transport");},lookup:async()=>({data:{...row,...patch}})});
 assert.equal(await submit({}),true);
 for(const patch of [{customer_id:"B"},{idempotency_key:"other"},{description:"other"},{contact_value:"other"}])
  await assert.rejects(submit(patch),/transport/);
 assert.equal(writes,5);
});
test("expired order aborts transport and account switch prevents reconciliation",async()=>{
 let signal,active=true,reads=0;
 const options={owner:"A",payload:{idempotency_key:"fixture"},current:()=>active,lookup:()=>{reads++;}};
 await assert.rejects(submitCustomerOrder({...options,timeoutMs:10,insert:()=>({abortSignal(s){signal=s;return new Promise(()=>{});}})}));
 assert.ok(signal.aborted);
 assert.equal(await submitCustomerOrder({...options,insert:async()=>{active=false;throw Error();}}),false);
 assert.equal(reads,0);
});
