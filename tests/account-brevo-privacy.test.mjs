import test from "node:test";
import assert from "node:assert/strict";
import {exportBrevoCase,eraseBrevoCase} from "../scripts/account-brevo-privacy.mjs";
const subject="00000000-0000-4000-8000-000000000001",requestId="00000000-0000-4000-8000-000000000002",email="fixture@example.test";
function setup(){
 let contact={id:7,email,attributes:{OTP:"private"},createdAt:"2026-01-01T00:00:00Z"},events=[{email,date:"2026-01-02T12:00:00Z",event:"delivered",messageId:"<fixture@example.test>",reason:"private"}];const calls=[];
 const input={subject,requestId,email,identityVerified:true,recipientHistoryVerified:true,apiKey:"fixture-key",startDate:"2026-01-01",endDate:"2026-01-02",retentionApproved:true,holdsResolved:true,writesFrozen:true,exportReviewed:true,suppressionReviewComplete:true,approvedRecipientExclusive:true,approvedContactId:7,approvedMessageIds:["<fixture@example.test>"],verifyFreeze:async()=>true,fetchImpl:async(url,options)=>{assert.equal(url.origin,"https://api.brevo.com");assert.equal(options.redirect,"error");assert.equal(options.headers["api-key"],"fixture-key");calls.push([options.method,url.pathname]);if(options.method==="DELETE"){if(url.pathname==="/v3/contacts/7"){contact=null;return new Response(null,{status:204});}if(url.pathname.startsWith("/v3/smtp/log/")){assert.equal(url.searchParams.get("from_date"),input.startDate);assert.equal(url.searchParams.get("to_date"),input.endDate);events=[];return new Response(null,{status:204});}}if(url.pathname.startsWith("/v3/contacts/"))return contact?Response.json(contact):new Response(null,{status:404});if(url.pathname==="/v3/smtp/statistics/events"){assert.equal(url.searchParams.get("email"),email);return Response.json({events});}throw Error("unexpected route");}};
 return {input,calls,changeEvents:v=>{events=v;},changeContact:v=>{contact=v;}};
}
test("exports only reviewed recipient fields and bounded delivery metadata",async()=>{const {input}=setup();const r=await exportBrevoCase(input);assert.equal(r.contact.id,7);assert.equal(r.events.length,1);assert.equal(r.fullExportComplete,false);assert.ok(!JSON.stringify(r).includes("private"));});
test("refuses foreign recipient, malformed window and unauthorised case",async()=>{const {input,changeEvents}=setup();changeEvents([{email:"other@example.test",date:"2026-01-02T12:00:00Z",messageId:"foreign"}]);await assert.rejects(exportBrevoCase(input),/scope_mismatch/);await assert.rejects(exportBrevoCase({...input,startDate:"2026-02-30"}),/invalid_date_window/);await assert.rejects(exportBrevoCase({...input,recipientHistoryVerified:false}),/verified_brevo_case/);});
test("deletes approved contact and scoped logs and verifies both absent, never claims backups erased",async()=>{const {input,calls}=setup();const approved=await exportBrevoCase(input);const r=await eraseBrevoCase({...input,approvedInventorySha256:approved.inventorySha256});assert.equal(r.status,"verified_contact_and_window_events_absent");assert.equal(r.accountErased,false);assert.equal(r.backupVerified,false);assert.equal(calls.filter(x=>x[0]==="DELETE").length,2);});
test("rejects changes, shared recipient, holds or suppression concerns before mutation",async()=>{for(const patch of [{approvedContactId:8},{approvedMessageIds:[]},{approvedRecipientExclusive:false},{holdsResolved:false},{suppressionReviewComplete:false},{verifyFreeze:async()=>false}]){const {input,calls}=setup();const approved=await exportBrevoCase(input);await assert.rejects(eraseBrevoCase({...input,approvedInventorySha256:approved.inventorySha256,...patch}));assert.ok(!calls.some(x=>x[0]==="DELETE"));}});
test("provider failure or ambiguous missing events is never completion",async()=>{for(const status of [403,429,500,404]){const {input}=setup();await assert.rejects(exportBrevoCase({...input,fetchImpl:async(url)=>url.pathname.includes("/contacts/")?Response.json({id:7,email}):new Response(null,{status})}));}});

test("approval binds full event and contact snapshot rather than message IDs alone",async()=>{const {input,changeEvents,calls}=setup();const approved=await exportBrevoCase(input);changeEvents([{email,date:"2026-01-02T12:00:00Z",event:"opened",messageId:"<fixture@example.test>"}]);await assert.rejects(eraseBrevoCase({...input,approvedInventorySha256:approved.inventorySha256}),/inventory_changed/);assert.ok(!calls.some(x=>x[0]==="DELETE"));});

test("only HTTP 404 can establish that a contact is absent",async()=>{
 const {input}=setup();
 for(const body of [{absent:true},null,[],{absent:true,id:7,email:"other@example.test"}]){
  let eventReads=0;
  await assert.rejects(exportBrevoCase({...input,fetchImpl:async url=>{
   if(url.pathname.startsWith("/v3/contacts/"))return Response.json(body);
   eventReads++;return Response.json({events:[]});
  }}),/brevo_contact_mismatch/);
  assert.equal(eventReads,0);
 }
 const absent=await exportBrevoCase({...input,fetchImpl:async url=>url.pathname.startsWith("/v3/contacts/")?new Response(null,{status:404}):Response.json({events:[]})});
 assert.equal(absent.contact,null);
});

test("malformed successful contact readback cannot certify erasure",async()=>{
 const {input}=setup();const approved=await exportBrevoCase(input);
 let acceptedDeletion=false;
 const mock=input.fetchImpl;
 await assert.rejects(eraseBrevoCase({...input,approvedInventorySha256:approved.inventorySha256,fetchImpl:async(url,options)=>{
  if(options.method==="DELETE"&&url.pathname==="/v3/contacts/7")acceptedDeletion=true;
  if(acceptedDeletion&&options.method==="GET"&&url.pathname.startsWith("/v3/contacts/"))return Response.json({absent:true});
  return mock(url,options);
 }}),/brevo_contact_mismatch/);
 assert.equal(acceptedDeletion,true);
});

test("reviewed inventory cannot authorize a different synthetic subject",async()=>{
 const {input,calls}=setup(); const approval=await exportBrevoCase(input);
 const foreign={...input,subject:"00000000-0000-4000-8000-000000000003"};
 await assert.rejects(eraseBrevoCase({...foreign,approvedInventorySha256:approval.inventorySha256}),/brevo_inventory_changed/);
 assert.ok(!calls.some(x=>x[0]==="DELETE"));
});
test("reviewed inventory cannot authorize a different synthetic request",async()=>{
 const {input,calls}=setup(); const approval=await exportBrevoCase(input);
 await assert.rejects(eraseBrevoCase({...input,requestId:"00000000-0000-4000-8000-000000000004",approvedInventorySha256:approval.inventorySha256}),/brevo_inventory_changed/);
 assert.ok(!calls.some(x=>x[0]==="DELETE"));
});
test("non-string identity evidence fails before any provider access",async()=>{
 for(const patch of [{subject:[subject]},{requestId:[requestId]}]){
  const {input,calls}=setup(); await assert.rejects(exportBrevoCase({...input,...patch}),/verified_brevo_case_required/);
  assert.equal(calls.length,0);
 }
});
