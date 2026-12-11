import { isConfirmedUser,classifyAssurance } from "./veyrost-account-flow.mjs";

// Explicitly use only columns granted to the authenticated customer role.
export const DASHBOARD_ORDER_COLUMNS="id,customer_id,project_title,status,created_at";
export const DASHBOARD_EVENT_COLUMNS="order_id,event_type,status_to,created_at";
export const DASHBOARD_LIMIT=100;
export const SEEN_LIMIT=500;

export async function fetchCustomerDashboard(client, isCurrent, expectedOwner) {
  const stale={kind:"stale"};
  if(!isCurrent())return stale;
  const auth=await client.auth.getUser();
  if(!isCurrent())return stale;
  const user=auth.data?.user;
  if(auth.error||!isConfirmedUser(user)||!user?.id)return {kind:"auth"};
  if(expectedOwner!==undefined&&user.id!==expectedOwner)return stale;
  const assurance=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(!isCurrent())return stale;
  if(assurance.error||classifyAssurance(assurance.data)!=="verified")return {kind:"auth"};
  const orders=await client.from("orders").select(DASHBOARD_ORDER_COLUMNS).eq("customer_id",user.id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(DASHBOARD_LIMIT);
  if(!isCurrent())return stale;
  if(orders.error||!Array.isArray(orders.data))throw new Error("dashboard_orders_unavailable");
  // Verify the returned owner independently of the query filter and RLS.
  if(orders.data.length>DASHBOARD_LIMIT)throw Error("dashboard_order_limit");
  const unique=new Set();
  for(const row of orders.data){
    if(!row||row.customer_id!==user.id||typeof row.id!=="string"||!row.id||unique.has(row.id))throw Error("dashboard_order_association");
    unique.add(row.id);
  }
  const ids=[...unique];
  const result=ids.length?await client.from("order_events").select(DASHBOARD_EVENT_COLUMNS).in("order_id",ids).order("created_at",{ascending:false}).order("order_id").order("event_type").order("status_to").limit(DASHBOARD_LIMIT):{data:[]};
  if(!isCurrent())return stale;
  if(result.error||!Array.isArray(result.data))throw new Error("dashboard_events_unavailable");
  const final=await client.auth.getUser();
  if(!isCurrent())return stale;
  if(final.error||!isConfirmedUser(final.data?.user)||final.data.user.id!==user.id)return {kind:"auth"};
  const finalAssurance=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(!isCurrent())return stale;
  if(finalAssurance.error||classifyAssurance(finalAssurance.data)!=="verified")return {kind:"auth"};
  if(result.data.length>DASHBOARD_LIMIT)throw Error("dashboard_event_limit");
  return {kind:"ready",owner:user.id,orders:orders.data,events:result.data.filter(event=>event&&unique.has(event.order_id))};
}

export function eventMarker(event) {
  return JSON.stringify([event.order_id,event.created_at,event.event_type,event.status_to??null]);
}
export function readSeen(storage,owner) {
  if(!owner)return new Set();
  try{
    const raw=storage.getItem("veyrost-dashboard-seen:v2:"+owner);
    if(!raw||raw.length>150000)return new Set();
    const values=JSON.parse(raw);
    if(!Array.isArray(values))return new Set();
    return new Set(values.filter(value=>typeof value==="string"&&value.length<=256).slice(-SEEN_LIMIT));
  }catch{return new Set();}
}
export function markSeen(storage,owner,events) {
  if(!owner)return false;
  try{
    const known=readSeen(storage,owner);
    for(const event of [...events].reverse()){
      const key=eventMarker(event);
      if(key.length>256)continue;
      known.delete(key);known.add(key);
    }
    storage.setItem("veyrost-dashboard-seen:v2:"+owner,JSON.stringify([...known].slice(-SEEN_LIMIT)));
    return true;
  }catch{return false;}
}
export function countUnread(events,seen) {
  return new Set(events.map(eventMarker).filter(key=>!seen.has(key))).size;
}
