import test from "node:test";
import assert from "node:assert/strict";
import {validateCustomerSnapshot,sendCustomerReply,validateReleaseDecision,createCustomerSessionGate} from "../assets/order-submission-safety.mjs";
import {collectAccountExport} from "../assets/account-export.mjs";
import {classifyAssurance,accountSecuritySnapshot,safeNextPath,getPendingDestination} from "../assets/veyrost-account-flow.mjs";

const user={id:"synthetic-A",email:"a@example.invalid",email_confirmed_at:"2026-12-01",user_metadata:{full_name:"Fixture A",secret:"excluded"},created_at:"2026-12-01"};
function exportClient(overrides={}){
 const calls=[];
 const base={orders:[{id:"o1",customer_id:user.id,project_title:"First",unexpected:"excluded"},{id:"o2",customer_id:user.id,project_title:"Second"}],order_events:[{order_id:"o1",message:"fixture",created_at:"2026-12-01"}],order_customer_replies:[{client_key:"r1",order_id:"o1",body:"fixture reply"}],order_questionnaires:[{order_id:"o2",questions:[]}],order_project_releases:[{order_id:"o1",version:1,stage:"preview"}]};
 const tables={...base,...overrides.tables};
 let reads=0;
 const client={auth:{getUser:async()=>({data:{user:overrides.users?.[reads++]??user}}),mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal1",nextLevel:"aal2"}})}},from(table){
  const q={table,columns:null,filter:null,orderKey:null,select(columns,options){this.columns=columns;assert.equal(options.count,"exact");return this},eq(k,v){this.filter=[k,[v]];return this},in(k,v){this.filter=[k,v];return this},order(k){this.orderKey=k;return this},async range(from,to){
   calls.push({table,from,to,filter:this.filter,order:this.orderKey});
   const records=tables[table]??[];
   const rows=overrides.ignoreFilter?records:records.filter(r=>this.filter[1].includes(r[this.filter[0]]));
   const sorted=[...rows].sort((a,b)=>String(a[this.orderKey]).localeCompare(String(b[this.orderKey])));
   const data=sorted.slice(from,to+1);
   if(overrides.onPage)overrides.onPage();
   return {data,count:overrides.count??rows.length};
  }};
  return q;
 }};
 return {client,calls};
}
test("export includes the bounded authorized subset with deterministic pagination and no unexpected fields",async()=>{
 const {client,calls}=exportClient();
 const out=JSON.parse(await collectAccountExport(client,{expectedOwner:user.id,pageSize:1,now:()=>new Date("2026-12-10T00:00:00Z")}));
 assert.equal(out.orders.length,2);assert.equal(out.events.length,1);assert.equal(out.replies.length,1);assert.equal(out.questionnaires.length,1);assert.equal(out.releases.length,1);
 assert.equal(out.orders[0].unexpected,undefined);assert.equal(out.profile.secret,undefined);assert.equal(out.events[0].id,undefined);assert.equal(out.replies[0].client_key,undefined);
 assert.match(out.scope,/not a full data archive/);assert.ok(calls.some(c=>c.table==="orders"&&c.from===1));
 assert.ok(calls.filter(c=>["order_questionnaires","order_project_releases"].includes(c.table)).every(c=>c.order==="order_id"));
});
test("export fails closed on unexpected owner, cross-customer records, duplicate rows, changed session and caps",async()=>{
 const denied=[
  [exportClient().client,{expectedOwner:"B"}],
  [exportClient({tables:{orders:[{id:"bad",customer_id:"B"}]},ignoreFilter:true}).client,{}],
  [exportClient({tables:{order_customer_replies:[{client_key:"wrong",order_id:"foreign",body:"private"}]},ignoreFilter:true}).client,{}],
  [exportClient({tables:{orders:[{id:"o1",customer_id:user.id},{id:"o1",customer_id:user.id}]}}).client,{}],
  [exportClient({users:[user,{...user,id:"B"}]}).client,{}],
  [exportClient({count:10}).client,{maxRows:2}],
  [exportClient().client,{maxBytes:10}]
 ];
 for(const [client,options] of denied)await assert.rejects(collectAccountExport(client,options),/export unavailable/);
 let active=true;
 await assert.rejects(collectAccountExport(exportClient({onPage:()=>{active=false}}).client,{current:()=>active}),/export unavailable/);
});
test("MFA rejects unavailable or inconsistent responses and security checkup verifies the same owner",async()=>{
 assert.equal(classifyAssurance({currentLevel:"aal1",nextLevel:"aal1"}),"verified");
 assert.equal(classifyAssurance({currentLevel:"aal1",nextLevel:"aal2"}),"challenge");
 assert.equal(classifyAssurance({currentLevel:"aal2",nextLevel:"aal2"}),"verified");
 for(const x of [null,{}, {currentLevel:"aal2",nextLevel:"aal1"},{currentLevel:"unknown",nextLevel:"aal2"}])assert.equal(classifyAssurance(x),"unavailable");
 assert.deepEqual(await accountSecuritySnapshot(exportClient().client,user.id),{emailVerified:true,mfaEnabled:true,mfaVerified:false,sessionVerified:true});
 await assert.rejects(accountSecuritySnapshot(exportClient({users:[user,{...user,id:"B"}]}).client,user.id),/unavailable/);
});
test("pending destinations remove auth credentials and preserve validated route fragments",()=>{
 assert.equal(safeNextPath("/orders.html?access_token=fixture&refresh_token=fixture#my-orders"),"/orders#my-orders");
 assert.equal(safeNextPath("/brief-tg.html?service=website&secret=fixture"),"/brief-tg?service=website");
 assert.equal(safeNextPath("/orders#access_token=fixture"),"/orders");
 assert.equal(safeNextPath("/%252fexample.invalid"),"/");
 assert.equal(getPendingDestination('{"path":"/orders","createdAt":0}',NaN),null);
});
const order={id:"o1",customer_id:user.id,status:"awaiting_customer"};
const empty={events:[],replies:[],questionnaires:[],releases:[]};
test("order snapshot rejects foreign ownership and cross-order associations",()=>{
 assert.equal(validateCustomerSnapshot(user.id,[order],empty),true);
 assert.equal(validateCustomerSnapshot(user.id,[{...order,customer_id:"B"}],empty),false);
 assert.equal(validateCustomerSnapshot(user.id,[order,order],empty),false);
 for(const key of Object.keys(empty))assert.equal(validateCustomerSnapshot(user.id,[order],{...empty,[key]:[{order_id:"different"}]}),false);
 assert.equal(validateCustomerSnapshot(user.id,[order],{...empty,replies:[{order_id:order.id,body:"RLS-authorized fixture"}]}),true);
 assert.equal(validateCustomerSnapshot(user.id,[order],{...empty,releases:[{order_id:order.id},{order_id:order.id}]}),false);
});
test("release decision requires current preview version and explicit consent",()=>{
 const base={orderId:"o1",version:2,decision:"approved",feedback:"",publicConsent:true};
 const releases=[{order_id:"o1",version:2,stage:"preview"}];
 assert.deepEqual(validateReleaseDecision(base,[order],releases),{p_order:"o1",p_version:2,p_decision:"approved",p_feedback:null,p_public:true});
 assert.equal(validateReleaseDecision({...base,publicConsent:"true"},[order],releases).p_public,false);
 assert.equal(validateReleaseDecision({...base,decision:"changes_requested",feedback:"Please revise the fixture."},[order],releases).p_public,false);
 for(const input of [{...base,version:1},{...base,decision:"invalid"},{...base,decision:"changes_requested",feedback:"short"},{...base,feedback:"x".repeat(2001)}])assert.equal(validateReleaseDecision(input,[order],releases),null);
 assert.equal(validateReleaseDecision(base,[order],[{...releases[0],stage:"published"}]),null);
});
function replyClient({prior,throwInsert=false,success=false,onInsert=()=>{},users=[user,user,user],getUser}={}){
 let reads=0;
 const calls=[];
 return {calls,client:{auth:{getUser:getUser??(async()=>({data:{user:users[reads++]}}))},from(table){assert.equal(table,"order_customer_replies");return {async insert(payload){calls.push(["insert",payload]);onInsert();if(throwInsert)throw Error("offline");return success?{}:{error:Error("ambiguous result")}},select(columns){assert.equal(columns,"order_id,client_key,body");calls.push(["select"]);return this},eq(key,value){calls.push([key,value]);return this},async maybeSingle(){return {data:prior}}}}}};
}
test("reply retry resolves only the exact prior body and current owner, including transport errors",async()=>{
 const data={owner:user.id,orderId:"o1",key:"key",body:"Synthetic reply content",current:()=>true};
 const exact={order_id:data.orderId,customer_id:data.owner,client_key:data.key,body:data.body};
 for(const throwInsert of [false,true]){
  const {client,calls}=replyClient({prior:exact,throwInsert});
  assert.equal(await sendCustomerReply(client,data),true);assert.ok(calls.some(c=>c[0]==="client_key"&&c[1]===data.key));
 }
 for(const prior of [null,{...exact,body:"Different"},{...exact,client_key:"different"},{...exact,order_id:"o2"}])await assert.rejects(sendCustomerReply(replyClient({prior}).client,data));
 const gate=createCustomerSessionGate();gate.changeOwner(user.id);const token=gate.snapshot();
 const {client,calls}=replyClient({prior:exact,onInsert:()=>{gate.changeOwner("B");gate.changeOwner(user.id)}});
 assert.equal(await sendCustomerReply(client,{...data,current:()=>gate.current(token)}),false);assert.equal(calls.length,1);
});

test("reply requires the active confirmed owner before dispatch and before accepting a retry",async()=>{
 const data={owner:user.id,orderId:"o1",key:"fixture-key",body:"Synthetic reply content",current:()=>true};
 const other={...user,id:"synthetic-B"};
 const prior={order_id:data.orderId,client_key:data.key,body:data.body};
 for(const [users,expectedCalls] of [
  [[other],0],
  [[{...user,email_confirmed_at:null}],0],
  [[user,other],1],
  [[user,user,other],4]
 ]){
  const {client,calls}=replyClient({prior,users});
  await assert.rejects(sendCustomerReply(client,data),/reply_unavailable/);
  assert.equal(calls.length,expectedCalls);
 }
 const success=replyClient({success:true,users:[user,user]});
 assert.equal(await sendCustomerReply(success.client,data),true);
 assert.equal(success.calls.length,1);
});

test("reply deadline stops a stalled identity check without dispatching a write",async()=>{
 let finish;
 const {client,calls}=replyClient({getUser:()=>new Promise(resolve=>{finish=resolve;})});
 const data={owner:user.id,orderId:"o1",key:"fixture-key",body:"Synthetic reply content",current:()=>true,timeoutMs:60};
 await assert.rejects(sendCustomerReply(client,data),/reply_unavailable/);
 assert.deepEqual(calls,[]);
 finish({data:{user}});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(calls,[]);
});

test("reply deadline aborts a pending insert and does not confirm or replace its key",async()=>{
 let resolveLate, signal, reads=0, lookups=0;
 const payload={order_id:"o1",client_key:"fixture-key",body:"Synthetic reply content"};
 const client={auth:{async getUser(){reads++;return {data:{user}};}},from(table){
  assert.equal(table,"order_customer_replies");
  return {insert(record){
   assert.deepEqual(record,payload);
   return {abortSignal(s){signal=s;return new Promise(resolve=>{resolveLate=resolve;});}};
  },select(){lookups++;throw Error("reconciliation started after deadline");}};
 }};
 await assert.rejects(sendCustomerReply(client,{owner:user.id,orderId:payload.order_id,key:payload.client_key,body:payload.body,current:()=>true,timeoutMs:100}),/reply_unavailable/);
 assert.equal(signal?.aborted,true);
 resolveLate({error:null});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(reads,1);
 assert.equal(lookups,0);
});

test("account export rejects nested unexpected data and omits deployment locations",async()=>{
 const malformed=[
  {order_questionnaires:[{order_id:"o2",questions:[{private_fixture:"excluded"}]}]},
  {order_customer_replies:[{client_key:"r1",order_id:"o1",body:{private_fixture:"excluded"}}]},
  {orders:[{id:"o1",customer_id:user.id,budget_min:Infinity}]}
 ];
 for(const tables of malformed)await assert.rejects(collectAccountExport(exportClient({tables}).client),/export unavailable/);
 const {client}=exportClient({tables:{order_project_releases:[{order_id:"o1",version:1,stage:"preview",preview_path:"/internal-fixture",live_path:"/internal-fixture",external_url:"https://example.invalid/?fixture=hidden"}],order_questionnaires:[{order_id:"o2",questions:["Question fixture"]}]}});
 const exported=await collectAccountExport(client);
 const payload=JSON.parse(exported);
 assert.deepEqual(payload.questionnaires[0].questions,["Question fixture"]);
 for(const key of ["preview_path","live_path","external_url"])assert.equal(Object.hasOwn(payload.releases[0],key),false);
 assert.doesNotMatch(exported,/internal-fixture|example\.invalid\/\?fixture/);
});
test("account export does not serialize malformed nested profile fields",async()=>{
 const altered={...user,email:{private_fixture:"excluded"},created_at:{private_fixture:"excluded"}};
 const out=JSON.parse(await collectAccountExport(exportClient({users:[altered,altered]}).client));
 assert.equal(out.profile.email,null);assert.equal(out.profile.created_at,null);
 assert.doesNotMatch(JSON.stringify(out),/private_fixture/);
});

test("account action guard binds provider identity across assurance and refuses stale UI generations",async()=>{
 const {verifyAccountAction}=await import("../assets/veyrost-account-flow.mjs");
 const b={...user,id:"synthetic-B"};
 const verify=(client,current=()=>true,checkAssurance=async()=>true)=>verifyAccountAction(client,{expectedOwner:user.id,current,checkAssurance});
 assert.equal(await verify(exportClient({users:[user,user]}).client),true);
 assert.equal(await verify(exportClient({users:[b,user]}).client),false);
 assert.equal(await verify(exportClient({users:[user,b]}).client),false);
 assert.equal(await verify(exportClient({users:[user,user]}).client,()=>true,async()=>false),false);
 assert.equal(await verify({auth:{getUser:async()=>({error:Error("offline")})}}),false);
 let active=true;
 assert.equal(await verify(exportClient({users:[user,user]}).client,()=>active,async()=>{active=false;return true}),false);
 let calls=0;
 assert.equal(await verify({auth:{getUser:async()=>{calls++;return {data:{user}}}}},()=>false),false);
 assert.equal(calls,0);
});

test("verified account session returns the server profile instead of stale browser metadata",async()=>{
 const {verifyAccountSession}=await import("../assets/veyrost-account-flow.mjs");
 const fresh={...user,email:"updated@example.invalid"};
 const opts={expectedOwner:user.id,current:()=>true,checkAssurance:async()=>true};
 assert.deepEqual(await verifyAccountSession(exportClient({users:[user,fresh]}).client,opts),fresh);
 assert.equal(await verifyAccountSession(exportClient({users:[user,{...user,id:"B"}]}).client,opts),null);
 assert.equal(await verifyAccountSession(exportClient().client,{...opts,expectedOwner:null}),null);
});

test("account export stops on a stalled query and does not dispatch further requests after timeout",async()=>{
 let calls=0,signal,resolveLate;
 const client={auth:{getUser:async()=>({data:{user}})},from(){calls++;return {select(){return this},eq(){return this},order(){return this},range(){return this},abortSignal(s){signal=s;return new Promise(resolve=>{resolveLate=resolve;});}}}};
 await assert.rejects(collectAccountExport(client,{timeoutMs:60}),/export unavailable/);
 assert.equal(signal?.aborted,true);assert.equal(calls,1);
 resolveLate({data:[],count:0});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(calls,1);
});
test("security checkup rejects a stalled identity response before assurance or further reads",async()=>{
 let reads=0,assurance=0,resolveLate;
 const client={auth:{getUser(){reads++;return new Promise(resolve=>{resolveLate=resolve;});},mfa:{getAuthenticatorAssuranceLevel(){assurance++;return {data:{currentLevel:"aal2",nextLevel:"aal2"}};}}}};
 await assert.rejects(accountSecuritySnapshot(client,user.id,{timeoutMs:60}),/Security status unavailable/);
 resolveLate({data:{user}});
 await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(reads,1);assert.equal(assurance,0);
});

test("ambiguous order submission confirms only the exact owned request and handles network throws",async()=>{
 const {submitCustomerOrder}=await import("../assets/order-submission-safety.mjs");
 const payload={idempotency_key:"fixture-key",project_title:"Fixture",description:"Synthetic request",service_type:"website",budget_min:10,budget_max:20,budget_currency:"TJS",deadline:null};
 const row={...payload,id:"order-a",customer_id:user.id};
 for(const insert of [async()=>{throw Error("offline")},async()=>({error:Error("ambiguous")})]){
  assert.equal(await submitCustomerOrder({owner:user.id,payload,current:()=>true,insert,lookup:async()=>({data:row})}),true);
  for(const data of [{...row,customer_id:"B"},{...row,idempotency_key:"other"},{...row,budget_max:21},null])await assert.rejects(submitCustomerOrder({owner:user.id,payload,current:()=>true,insert,lookup:async()=>({data})}));
 }
 let active=true,lookups=0;
 assert.equal(await submitCustomerOrder({owner:user.id,payload,current:()=>active,insert:async()=>{active=false;throw Error("offline")},lookup:async()=>{lookups++;return {data:row}}}),false);
 assert.equal(lookups,0);
});
test("closing an account read deadline immediately rejects an outstanding read",async()=>{
 const {createAccountReadDeadline}=await import("../assets/veyrost-account-flow.mjs");
 const budget=createAccountReadDeadline({timeoutMs:30000});
 let started;const ready=new Promise(resolve=>{started=resolve});
 const pending=budget.run(signal=>{started(signal);return new Promise(()=>{});});
 const signal=await ready;budget.close();
 await assert.rejects(pending,/Account request unavailable/);
 assert.equal(signal.aborted,true);
});

test("new order submit and reconciliation share a bounded deadline with no automatic second write",async()=>{
 const {submitCustomerOrder}=await import("../assets/order-submission-safety.mjs");
 const payload={idempotency_key:"fixture-key"};
 for(const stall of ["insert","lookup"]){
  let signal, resolveLate, writes=0, reads=0;
  const delayed={abortSignal(s){signal=s;return new Promise(resolve=>{resolveLate=resolve;});}};
  const result=submitCustomerOrder({owner:user.id,payload,current:()=>true,timeoutMs:100,
   insert:()=>{writes++;return stall==="insert"?delayed:{error:Error("ambiguous")};},
   lookup:()=>{reads++;return delayed;}
  });
  await assert.rejects(result,/order_unavailable/);
  assert.equal(signal?.aborted,true);
  resolveLate({data:{id:"order-a",customer_id:user.id,idempotency_key:"fixture-key"}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(writes,1);
  assert.equal(reads,stall==="insert"?0:1);
  assert.equal(payload.idempotency_key,"fixture-key");
 }
});

test("account action verification bounds stalled assurance and invalidates late UI changes",async()=>{
 const {verifyAccountSession}=await import("../assets/veyrost-account-flow.mjs");
 let reads=0,updated=false,finished;
 const late=new Promise(resolve=>{finished=resolve;});
 const client={auth:{async getUser(){reads++;return {data:{user}};}}};
 const result=await verifyAccountSession(client,{expectedOwner:user.id,current:()=>true,timeoutMs:100,
  checkAssurance:stillActive=>new Promise(resolve=>{
   setTimeout(()=>{updated=typeof stillActive!=="function"||stillActive();resolve(true);finished();},150);
  })
 });
 assert.equal(result,null);
 assert.equal(reads,1);
 await late;
 assert.equal(updated,false);
 assert.equal(reads,1);
});
