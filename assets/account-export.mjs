// Read-only, bounded export of the documented account subset. Server RLS remains authoritative.
import {isConfirmedUser} from "./veyrost-account-flow.mjs";
export const EXPORT_PAGE=100;
export const EXPORT_MAX_ROWS=2000;
export const EXPORT_MAX_BYTES=8*1024*1024;
const datasets=Object.freeze({
 orders:{columns:"id,customer_id,project_title,description,service_type,status,budget_min,budget_max,budget_currency,deadline,created_at",order:"id"},
 events:{table:"order_events",columns:"order_id,event_type,status_to,message,created_at",order:"id"},
 replies:{table:"order_customer_replies",columns:"order_id,body,created_at",order:"id"},
 questionnaires:{table:"order_questionnaires",columns:"order_id,questions,created_at,answered_at",order:"id"},
 releases:{table:"order_project_releases",columns:"order_id,version,stage,preview_path,live_path,external_url,feedback,public_consent,published_at",order:"id"}
});
function fail(){throw Error("Account export unavailable or exceeds supported limits");}
function dataOf(result){if(!result||result.error||!result.data)fail();return result.data;}
function project(row,columns){
 if(!row||typeof row!=="object"||Array.isArray(row))fail();
 return Object.fromEntries(columns.split(",").filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
}
export async function collectAccountExport(client,{current=()=>true,now=()=>new Date(),pageSize=EXPORT_PAGE,maxRows=EXPORT_MAX_ROWS,maxBytes=EXPORT_MAX_BYTES}={}){
 if(!Number.isInteger(pageSize)||pageSize<1||pageSize>EXPORT_PAGE||!Number.isInteger(maxRows)||maxRows<1||maxRows>EXPORT_MAX_ROWS||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>EXPORT_MAX_BYTES)fail();
 const initial=dataOf(await client.auth.getUser()).user;
 if(!current()||!isConfirmedUser(initial)||typeof initial.id!=="string"||!initial.id)fail();
 const owner=initial.id;
 let rows=0,bytes=0;
 const ensure=()=>{if(!current())fail()};
 const encoder=new TextEncoder();
 async function collect(key,filter,validate){
  const spec=datasets[key],result=[];
  for(let from=0;;from+=pageSize){
   ensure();
   // Use a stable order and explicit ranges. A cap is an error, never silent truncation.
   const query=filter(client.from(spec.table||key).select(spec.columns)).order(spec.order,{ascending:true}).range(from,from+pageSize-1);
   const batch=dataOf(await query);ensure();
   if(!Array.isArray(batch)||batch.length>pageSize)fail();
   for(const item of batch){
    if(!validate(item))fail();
    const row=project(item,spec.columns);
    rows++;bytes+=encoder.encode(JSON.stringify(row)).length;
    if(rows>maxRows||bytes>maxBytes)fail();
    result.push(row);
   }
   if(batch.length<pageSize)break;
  }
  return result;
 }
 const orders=await collect("orders",q=>q.eq("customer_id",owner),o=>o?.customer_id===owner&&typeof o.id==="string"&&o.id.length>0);
 const ids=new Set(orders.map(o=>o.id));if(ids.size!==orders.length)fail();
 const payload={schema_version:1,exported_at:now().toISOString(),scope:"Account profile and selected order records only; not a full data archive",profile:{id:owner,email:initial.email,full_name:initial.user_metadata?.full_name,created_at:initial.created_at},orders,events:[],replies:[],questionnaires:[],releases:[]};
 // Bound the number of IDs in each database request.
 const orderIds=[...ids];
 for(const key of ["events","replies","questionnaires","releases"])for(let i=0;i<orderIds.length;i+=EXPORT_PAGE){
  const chunk=orderIds.slice(i,i+EXPORT_PAGE),allowed=new Set(chunk);
  payload[key].push(...await collect(key,q=>q.in("order_id",chunk),r=>allowed.has(r?.order_id)));
 }
 const final=dataOf(await client.auth.getUser()).user;ensure();
 if(!isConfirmedUser(final)||final.id!==owner)fail();
 const serialized=JSON.stringify(payload,null,2);
 if(encoder.encode(serialized).length>maxBytes)fail();
 return serialized;
}
