import {createAccountReadDeadline,isConfirmedUser} from "./veyrost-account-flow.mjs";
// Client validation is a usability layer. RLS, triggers and constraints remain authoritative.
const services = new Set(["website","web_app","mobile_app","telegram_bot","automation_ai","design","audit","other"]);
const currencies = new Set(["TJS","USD"]);
const MAX_CENTS = 999999999999;
function budget(value) {
  if (value === "") return {ok:true,cents:null};
  if (typeof value !== "string" || !/^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return {ok:false};
  const [whole,fraction=""] = value.split(".");
  const cents = Number(whole||"0")*100+Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(cents)&&cents<=MAX_CENTS?{ok:true,cents}:{ok:false};
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function validateOrderFields(fields,today) {
  if (!fields||!services.has(fields.service)||!currencies.has(fields.currency)) return {ok:false,reason:"service"};
  const lo=budget(fields.min),hi=budget(fields.max);
  if (!lo.ok||!hi.ok||(lo.cents!==null&&hi.cents!==null&&hi.cents<lo.cents)) return {ok:false,reason:"budget"};
  const contact=typeof fields.contact==="string"?fields.contact.trim():"";
  const method=fields.method;
  const valid=method==="email"?/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact):method==="telegram"?/^@?[A-Za-z0-9_]{5,32}$/.test(contact):method==="phone"&&/^\+?[\d\s().-]{7,25}$/.test(contact)&&contact.replace(/\D/g,"").length>=7&&contact.replace(/\D/g,"").length<=15;
  if (!valid||contact.length>180) return {ok:false,reason:"contact"};
  const title=typeof fields.title==="string"?fields.title.trim():"";
  const details=typeof fields.details==="string"?fields.details.trim():"";
  if (title.length<3||title.length>140||details.length<30||details.length>5000) return {ok:false,reason:"project"};
  if (fields.deadline!==""&&(!validDate(fields.deadline)||!validDate(today)||fields.deadline<today)) return {ok:false,reason:"date"};
  return {ok:true,payload:{preferred_contact:method,contact_value:contact,service_type:fields.service,project_title:title,description:details,budget_min:lo.cents===null?null:lo.cents/100,budget_max:hi.cents===null?null:hi.cents/100,budget_currency:fields.currency,deadline:fields.deadline||null}};
}
// Invalidates stale promises even when a user switches A → B → A.
export function createCustomerSessionGate() {
  let owner=null,generation=0,active=null;
  const current=token=>!!token&&!!owner&&token.owner===owner&&token.generation===generation;
  const snapshot=()=>({owner,generation});
  return {
    changeOwner(next){next=next||null;if(owner===next)return false;owner=next;generation++;active=null;return true;},
    snapshot,current,
    beginOrder(){if(!owner||active)return null;active=snapshot();return active;},
    pending(){return active!==null;},
    finishOrder(token){if(!current(token)||active!==token)return false;active=null;return true;}
  };
}

// Verify the complete client-visible association before publishing a snapshot to the UI.
// This is defense in depth, not a substitute for the database's RLS.
export function validateCustomerSnapshot(owner,orders,related){
 if(typeof owner!=="string"||!owner||!Array.isArray(orders))return false;
 const ids=new Set();
 for(const o of orders){
  if(!o||o.customer_id!==owner||typeof o.id!=="string"||!o.id||ids.has(o.id))return false;
  ids.add(o.id);
 }
 for(const key of ["events","replies","questionnaires","releases"]){
  const rows=related?.[key];
  if(!Array.isArray(rows))return false;
  const seen=new Set();
  for(const row of rows){
   if(!row||!ids.has(row.order_id))return false;
   if(key==="questionnaires"||key==="releases"){if(seen.has(row.order_id))return false;seen.add(row.order_id)}
  }
 }
 return true;
}

function runBoundedQuery(budget,makeQuery){
 return budget.run(signal=>{
  const query=makeQuery();
  return typeof query?.abortSignal==="function"?query.abortSignal(signal):query;
 });
}

// A retry is only successful when the exact payload belongs to the active customer.
export async function sendCustomerReply(client,{owner,orderId,key,body,current,timeoutMs=20000}){
 if(typeof owner!=="string"||!owner||typeof orderId!=="string"||!orderId||typeof key!=="string"||!key||typeof body!=="string"||body.length<10||body.length>3000||typeof current!=="function"||!current())throw Error("reply_unavailable");
 const budget=createAccountReadDeadline({timeoutMs,current,errorMessage:"reply_unavailable"});
 const verifyOwner=async()=>{
  const response=await budget.run(()=>client.auth.getUser());
  const user=response?.data?.user;
  if(response?.error||!isConfirmedUser(user)||user.id!==owner)throw Error("reply_unavailable");
 };
 try{
  await verifyOwner();
  const payload={order_id:orderId,client_key:key,body};
  let result,failure;
  try{result=await runBoundedQuery(budget,()=>client.from("order_customer_replies").insert(payload));}
  catch(error){failure=error;}
  if(result&&!result.error){
   await verifyOwner();
   return true;
  }
  failure??=result?.error??Error("reply_unavailable");
  // Reconciliation uses only the customer-visible columns. RLS owns row access.
  await verifyOwner();
  const prior=await runBoundedQuery(budget,()=>client.from("order_customer_replies").select("order_id,client_key,body").eq("order_id",orderId).eq("client_key",key).maybeSingle());
  const r=prior?.data;
  if(prior?.error||!r||r.order_id!==orderId||r.client_key!==key||r.body!==body)throw failure;
  await verifyOwner();
  return true;
 }catch(error){
  if(!current())return false;
  throw error;
 }finally{budget.close();}
}
export function validateReleaseDecision({orderId,version,decision,feedback,publicConsent},orders,releases){
 const order=orders.find(o=>o.id===orderId),release=releases.find(r=>r.order_id===orderId);
 if(!order||!release||release.stage!=="preview"||!Number.isSafeInteger(version)||version<1||release.version!==version)return null;
 if(!["approved","changes_requested"].includes(decision)||typeof feedback!=="string"||feedback.length>2000)return null;
 const text=feedback.trim();
 if(decision==="changes_requested"&&text.length<10)return null;
 return {p_order:orderId,p_version:version,p_decision:decision,p_feedback:text||null,p_public:decision==="approved"&&publicConsent===true};
}

/** Recover an ambiguous order submission only from the exact owned idempotency record.
 * A failed or unavailable reconciliation leaves the original key available for retry.
 */
export async function submitCustomerOrder({owner,payload,current,insert,lookup,timeoutMs=20000}){
 if(typeof owner!=="string"||!owner||typeof payload?.idempotency_key!=="string"||!payload.idempotency_key||typeof current!=="function"||!current())throw Error("order_unavailable");
 const budget=createAccountReadDeadline({timeoutMs,current,errorMessage:"order_unavailable"});
 try{
  let result,failure;
  try{result=await runBoundedQuery(budget,insert);}
  catch(error){failure=error;}
  if(result&&!result.error)return current();
  failure??=result?.error??Error("order_unavailable");
  // Never dispatch another write. If the budget is exhausted, the UI can
  // retry later with the original idempotency key.
  if(!current())return false;
  const prior=await runBoundedQuery(budget,lookup);
  if(!current())return false;
  const row=prior?.data;
  if(prior?.error||typeof row?.id!=="string"||!row.id||row.customer_id!==owner||row.idempotency_key!==payload.idempotency_key)throw failure;
  for(const field of ["customer_name","contact_value","preferred_contact","project_title","description","service_type","budget_min","budget_max","budget_currency","deadline"]){
   if(row[field]!==payload[field])throw failure;
  }
  return true;
 }catch(error){
  if(!current())return false;
  throw error;
 }finally{budget.close();}
}
