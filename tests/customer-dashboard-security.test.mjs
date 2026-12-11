import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DASHBOARD_ORDER_COLUMNS,DASHBOARD_EVENT_COLUMNS,fetchCustomerDashboard,eventMarker,readSeen,markSeen,countUnread} from "../assets/dashboard-core.mjs";
const orders=[{id:"order-a",customer_id:"A",project_title:"Example",status:"reviewing",created_at:"2026-12-10T00:00:00Z"}];
const updates=[{order_id:"order-a",created_at:"2026-12-10T00:01:00Z",event_type:"status_changed",status_to:"reviewing"}];
function fake({user={id:"A",email_confirmed_at:"now"},assurance={currentLevel:"aal1",nextLevel:"aal1"},orderRows=orders,eventRows=updates,onCall=()=>{}}={}){
 const calls=[];
 const client={auth:{getUser:async()=>{onCall("user");return {data:{user}};},mfa:{getAuthenticatorAssuranceLevel:async()=>{onCall("mfa");return {data:assurance};}}},from(table){
  calls.push(["from",table]);onCall(table);
  const chain={select(fields){calls.push(["select",fields]);return chain;},eq(key,value){calls.push(["eq",key,value]);return chain;},in(key,values){calls.push(["in",key,values]);return chain;},order(){return chain;},async limit(limit){calls.push(["limit",limit]);return {data:table==="orders"?orderRows:eventRows};}};
  return chain;
 }};
 return {client,calls};
}
test("dashboard selects only explicitly granted customer columns",async()=>{
 const migration=readFileSync(new URL("../supabase/migrations/20261206041129_customer_portal_server_only_updates.sql",import.meta.url),"utf8");
 for(const [table,columns] of [["orders",DASHBOARD_ORDER_COLUMNS],["order_events",DASHBOARD_EVENT_COLUMNS]]){
  const allowed=migration.match(new RegExp("grant select \\(([^)]+)\\) on public\\."+table+" to authenticated","i"))?.[1];
  assert.ok(allowed,table);for(const column of columns.split(","))assert.ok(allowed.split(",").map(x=>x.trim()).includes(column),column);
 }
 const {client,calls}=fake();const result=await fetchCustomerDashboard(client,()=>true,"A");
 assert.equal(result.kind,"ready");assert.equal(result.owner,"A");assert.deepEqual(result.events,updates);
 assert.ok(calls.some(x=>x[0]==="eq"&&x[1]==="customer_id"&&x[2]==="A"));
 assert.deepEqual(calls.filter(x=>x[0]==="select").map(x=>x[1]),[DASHBOARD_ORDER_COLUMNS,DASHBOARD_EVENT_COLUMNS]);
});
test("unconfirmed, mismatched and MFA-incomplete sessions never fetch orders",async()=>{
 for(const config of [{user:null},{user:{id:"B",email_confirmed_at:"now"}},{assurance:{currentLevel:"aal1",nextLevel:"aal2"}},{assurance:null},{assurance:{}},{assurance:{currentLevel:"aal2",nextLevel:"aal1"}}]){
  const {client,calls}=fake(config);const result=await fetchCustomerDashboard(client,()=>true,"A");
  assert.notEqual(result.kind,"ready");assert.equal(calls.length,0);
 }
});
test("stale async stages stop before subsequent reads or display",async()=>{
 for(const stage of ["user","mfa","orders","order_events"]){
  let active=true;const {client,calls}=fake({onCall:name=>{if(name===stage)active=false;}});
  const result=await fetchCustomerDashboard(client,()=>active,"A");assert.equal(result.kind,"stale");
  if(stage==="user"||stage==="mfa")assert.equal(calls.length,0);
  if(stage==="orders")assert.ok(!calls.some(x=>x[0]==="from"&&x[1]==="order_events"));
 }
});
test("no orders skips event query; unrelated event data is never displayed",async()=>{
 const no=fake({orderRows:[]});assert.deepEqual((await fetchCustomerDashboard(no.client,()=>true,"A")).events,[]);
 assert.ok(!no.calls.some(x=>x[0]==="from"&&x[1]==="order_events"));
 const other=fake({eventRows:[...updates,{...updates[0],order_id:"order-b"}]});
 assert.deepEqual((await fetchCustomerDashboard(other.client,()=>true,"A")).events,updates);
});
test("read markers are per account, bounded, resilient to corrupt storage, and contain no message or title",()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 assert.equal(countUnread(updates,readSeen(storage,"A")),1);
 assert.equal(markSeen(storage,"A",updates),true);assert.equal(countUnread(updates,readSeen(storage,"A")),0);
 assert.equal(countUnread(updates,readSeen(storage,"B")),1);
 assert.ok(!eventMarker({...updates[0],message:"private message",project_title:"private title"}).includes("private"));
 const many=Array.from({length:600},(_,i)=>({...updates[0],order_id:"order-"+i}));
 assert.ok(markSeen(storage,"A",many));assert.equal(readSeen(storage,"A").size,500);
 data.set("veyrost-dashboard-seen:v2:A","{}");assert.equal(readSeen(storage,"A").size,0);
 assert.equal(markSeen({getItem(){throw Error()},setItem(){throw Error()}},"A",updates),false);
});

test("dashboard does not return private data when the verified owner changes during loading",async()=>{
 const {client}=fake();
 let reads=0;
 client.auth.getUser=async()=>({data:{user:{id:++reads===1?"A":"B",email_confirmed_at:"now"}}});
 const result=await fetchCustomerDashboard(client,()=>true,"A");
 assert.notEqual(result.kind,"ready");
 assert.equal(Object.hasOwn(result,"orders"),false);
 assert.equal(Object.hasOwn(result,"events"),false);
});

test("dashboard rejects unrelated, duplicate and oversized order snapshots before event reads",async()=>{
 for(const orderRows of [[{...orders[0],customer_id:"B"}],[orders[0],orders[0]],[null],Array.from({length:101},(_,i)=>({...orders[0],id:"order-"+i}))]){
  const {client,calls}=fake({orderRows});
  await assert.rejects(()=>fetchCustomerDashboard(client,()=>true,"A"),/dashboard_order_(association|limit)/);
  assert.equal(calls.some(x=>x[0]==="from"&&x[1]==="order_events"),false);
 }
});
test("dashboard rejects oversized event snapshots and assurance loss during loading",async()=>{
 const tooMany=fake({eventRows:Array.from({length:101},()=>updates[0])});
 await assert.rejects(()=>fetchCustomerDashboard(tooMany.client,()=>true,"A"),/dashboard_event_limit/);
 const {client}=fake();let count=0;
 client.auth.mfa.getAuthenticatorAssuranceLevel=async()=>({data:{currentLevel:"aal1",nextLevel:++count===1?"aal1":"aal2"}});
 const result=await fetchCustomerDashboard(client,()=>true,"A");
 assert.deepEqual(result,{kind:"auth"});
});
