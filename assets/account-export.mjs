// Read-only, bounded export of the documented account subset. Server RLS remains authoritative.
import {isConfirmedUser,createAccountReadDeadline} from "./veyrost-account-flow.mjs";
export const EXPORT_PAGE=100;
export const EXPORT_MAX_ROWS=2000;
export const EXPORT_MAX_BYTES=8*1024*1024;
const datasets=Object.freeze({
 orders:{columns:"id,customer_id,project_title,description,service_type,status,budget_min,budget_max,budget_currency,deadline,created_at",order:"id"},
 events:{table:"order_events",columns:"order_id,event_type,status_to,message,created_at",order:"created_at",tie:["order_id","event_type","status_to","message"],unique:false},
 replies:{table:"order_customer_replies",columns:"order_id,body,created_at",order:"client_key"},
 questionnaires:{table:"order_questionnaires",columns:"order_id,questions,created_at,answered_at",order:"order_id"},
 releases:{table:"order_project_releases",columns:"order_id,version,stage,feedback,public_consent,published_at",order:"order_id"}
});
function fail(){throw Error("Account export unavailable or exceeds supported limits");}
function dataOf(result){if(!result||result.error||!result.data)fail();return result.data;}
function project(row,columns){
 if(!row||typeof row!=="object"||Array.isArray(row))fail();
 const output={};
 for(const key of columns.split(",")){
  if(!Object.hasOwn(row,key))continue;
  const value=row[key];
  if(key==="questions"){
   if(!Array.isArray(value)||!value.every(item=>typeof item==="string"))fail();
   output[key]=value.slice();
  }else{
   // Do not serialize arbitrary nested provider objects, metadata or non-finite values.
   if(value!==null&&typeof value!=="string"&&typeof value!=="boolean"&&!(typeof value==="number"&&Number.isFinite(value)))fail();
   output[key]=value;
  }
 }
 return output;
}
export async function collectAccountExport(client,{current=()=>true,expectedOwner=null,now=()=>new Date(),pageSize=EXPORT_PAGE,maxRows=EXPORT_MAX_ROWS,maxBytes=EXPORT_MAX_BYTES,timeoutMs=30000}={}){
 if(!Number.isInteger(pageSize)||pageSize<1||pageSize>EXPORT_PAGE||!Number.isInteger(maxRows)||maxRows<1||maxRows>EXPORT_MAX_ROWS||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>EXPORT_MAX_BYTES)fail();
 const budget=createAccountReadDeadline({timeoutMs,current,errorMessage:"Account export unavailable or exceeds supported limits"});
 try{
 const initial=dataOf(await budget.run(()=>client.auth.getUser())).user;
 if(!current()||!isConfirmedUser(initial)||typeof initial.id!=="string"||!initial.id)fail();
 const owner=initial.id;if(expectedOwner!==null&&owner!==expectedOwner)fail();
 let rows=0,bytes=0;
 const ensure=budget.ensure;
 const encoder=new TextEncoder();
 async function collect(key,filter,validate){
  const spec=datasets[key],result=[],seen=new Set();let expected=null;
  for(let from=0;;from+=pageSize){
   ensure();
   // Use a stable order and explicit ranges. A cap is an error, never silent truncation.
   let query=filter(client.from(spec.table||key).select([...new Set([spec.order,...spec.columns.split(",")])].join(","),{count:"exact"})).order(spec.order,{ascending:true});
   for(const field of spec.tie??[])query=query.order(field,{ascending:true});
   query=query.range(from,from+pageSize-1);
   const response=await budget.run(signal=>typeof query.abortSignal==="function"?query.abortSignal(signal):query),batch=dataOf(response);ensure();
   if(!Number.isSafeInteger(response.count)||response.count<0||response.count>maxRows)fail();
   if(expected===null)expected=response.count;else if(expected!==response.count)fail();
   if(!Array.isArray(batch)||batch.length>pageSize)fail();
   for(const item of batch){
    if(!validate(item))fail();
    if(spec.unique!==false){const identity=item[spec.order];if(typeof identity!=="string"||!identity||seen.has(identity))fail();seen.add(identity);}
    const row=project(item,spec.columns);
    rows++;bytes+=encoder.encode(JSON.stringify(row)).length;
    if(rows>maxRows||bytes>maxBytes)fail();
    result.push(row);
   }
   if(result.length===expected)break;
   if(result.length>expected||batch.length!==pageSize)fail();
  }
  return result;
 }
 const orders=await collect("orders",q=>q.eq("customer_id",owner),o=>o?.customer_id===owner&&typeof o.id==="string"&&o.id.length>0);
 const ids=new Set(orders.map(o=>o.id));if(ids.size!==orders.length)fail();
 const payload={schema_version:1,exported_at:now().toISOString(),scope:"Account profile and selected order records only; not a full data archive; not a transactional snapshot; excludes internal deployment paths and URLs",profile:{id:owner,email:typeof initial.email==="string"?initial.email:null,full_name:typeof initial.user_metadata?.full_name==="string"?initial.user_metadata.full_name.slice(0,120):null,created_at:typeof initial.created_at==="string"?initial.created_at:null},orders,events:[],replies:[],questionnaires:[],releases:[]};
 // Bound the number of IDs in each database request.
 const orderIds=[...ids];
 for(const key of ["events","replies","questionnaires","releases"])for(let i=0;i<orderIds.length;i+=EXPORT_PAGE){
  const chunk=orderIds.slice(i,i+EXPORT_PAGE),allowed=new Set(chunk);
  payload[key].push(...await collect(key,q=>q.in("order_id",chunk),r=>allowed.has(r?.order_id)));
 }
 const final=dataOf(await budget.run(()=>client.auth.getUser())).user;ensure();
 if(!isConfirmedUser(final)||final.id!==owner)fail();
 const serialized=JSON.stringify(payload,null,2);
 if(encoder.encode(serialized).length>maxBytes)fail();
 ensure();
 return serialized;
 }finally{budget.close();}
}
