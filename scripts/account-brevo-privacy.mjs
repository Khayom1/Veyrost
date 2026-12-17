// Operator-only Brevo adapter. Never pass browser credentials or call from a public route.
// A trusted case coordinator must independently verify recipient history and holds.
// No message body/OTP, provider secret, or raw provider response is logged or returned.
import {createHash} from "node:crypto";
const endpoint="https://api.brevo.com/v3";
// An internal sentinel cannot be supplied by an untrusted JSON response.
const contactNotFound=Symbol("contact_not_found");
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const emailPattern=/^[^\s@<>/\\]+@[^\s@<>/\\]+\.[^\s@<>/\\]+$/;
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const day=86400000;
const normalize=s=>typeof s==="string"?s.trim().toLowerCase():"";
function date(value){if(typeof value!=="string"||!datePattern.test(value))throw Error("invalid_date_window");const n=Date.parse(value+"T00:00:00Z");if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)throw Error("invalid_date_window");return n;}
function bind(input){
 if(typeof input?.subject!=="string"||typeof input?.requestId!=="string"||!uuid.test(input.subject)||!uuid.test(input.requestId)||input.identityVerified!==true||input.recipientHistoryVerified!==true||!emailPattern.test(input.email||"")||input.email.length>254||typeof input.apiKey!=="string"||!input.apiKey.trim())throw Error("verified_brevo_case_required");
 const start=date(input.startDate),end=date(input.endDate);
 if(end<start||end-start>=90*day||end>Math.floor(Date.now()/day)*day)throw Error("invalid_date_window");
 return {subject:input.subject.toLowerCase(),requestId:input.requestId.toLowerCase(),email:normalize(input.email),start,end};
}
async function call(input,path,method="GET",query={}){
 const url=new URL(endpoint+path);
 for(const [key,value] of Object.entries(query))url.searchParams.set(key,String(value));
 let res;try{res=await (input.fetchImpl||fetch)(url,{method,headers:{"api-key":input.apiKey,accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});}catch{throw Error("brevo_transport_unavailable");}
 if(res.status===404&&method==="GET"&&path.startsWith("/contacts/"))return contactNotFound;
 if(!res.ok)throw Error("brevo_http_"+res.status);
 if(method==="DELETE"){if(res.status!==204)throw Error("brevo_delete_not_confirmed");return {accepted:true};}
 const reader=res.body?.getReader();if(!reader)throw Error("brevo_invalid_response");
 let bytes=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4*1024*1024){await reader.cancel();throw Error("brevo_response_budget");}chunks.push(value);}}finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks.map(x=>Buffer.from(x))).toString("utf8"));}catch{throw Error("brevo_invalid_response");}
}
const safeString=v=>typeof v==="string"?v.slice(0,512):null;
const contactPath=email=>"/contacts/"+encodeURIComponent(email);
async function getContact(input,email){
 const data=await call(input,contactPath(email),"GET",{identifierType:"email_id"});
 if(data===contactNotFound)return null;
 if(!data||typeof data!=="object"||Array.isArray(data)||data.absent===true||normalize(data.email)!==email||!Number.isSafeInteger(data.id)||data.id<1)throw Error("brevo_contact_mismatch");
 return {id:data.id,email,createdAt:safeString(data.createdAt),modifiedAt:safeString(data.modifiedAt),emailBlacklisted:data.emailBlacklisted===true,smsBlacklisted:data.smsBlacklisted===true};
}
async function getEvents(input,scope){
 const all=[];const limit=100;
 for(let offset=0;offset<10000;offset+=limit){
  const data=await call(input,"/smtp/statistics/events","GET",{email:scope.email,startDate:input.startDate,endDate:input.endDate,limit,offset,sort:"asc"});
  if(!Array.isArray(data.events)||data.events.length>limit)throw Error("brevo_event_inventory_unverified");
  for(const event of data.events){
   const d=Date.parse(event.date);
   if(normalize(event.email)!==scope.email||!Number.isFinite(d)||d<scope.start||d>=scope.end+day||typeof event.messageId!=="string"||!event.messageId.trim()||event.messageId.length>512)throw Error("brevo_event_scope_mismatch");
   all.push({email:scope.email,date:new Date(d).toISOString(),event:safeString(event.event),messageId:event.messageId,templateId:Number.isSafeInteger(event.templateId)?event.templateId:null});
  }
  if(data.events.length<limit)return all;
 }
 throw Error("brevo_event_budget_exceeded");
}
function fingerprint(scope,contact,events){
 const sorted=events.map(e=>JSON.stringify(e)).sort();
 return createHash("sha256").update(JSON.stringify({version:"brevo-case-v2",subject:scope.subject,requestId:scope.requestId,email:scope.email,start:scope.start,end:scope.end,contact,events:sorted})).digest("hex");
}
export async function exportBrevoCase(input){
 const scope=bind(input);
 const contact=await getContact(input,scope.email),events=await getEvents(input,scope);
 return {status:"operator_review_required",subject:input.subject,requestId:input.requestId,contact,events,inventorySha256:fingerprint(scope,contact,events),window:{start:input.startDate,end:input.endDate},fullExportComplete:false,remaining:["custom_contact_attributes","historical_and_campaign_records","mail_preview_review","suppression_and_backup_retention"]};
}
export async function eraseBrevoCase(input){
 const scope=bind(input);
 if(input.retentionApproved!==true||input.holdsResolved!==true||input.writesFrozen!==true||input.exportReviewed!==true||input.suppressionReviewComplete!==true||typeof input.verifyFreeze!=="function"||input.approvedRecipientExclusive!==true)throw Error("brevo_erasure_approval_required");
 const frozen=async()=>{if(await input.verifyFreeze(input.subject,input.requestId)!==true)throw Error("brevo_freeze_unverified");};
 await frozen();
 const contact=await getContact(input,scope.email),events=await getEvents(input,scope);
 // Compare the entire fresh inventory to independently reviewed evidence before mutation.
 if(input.approvedInventorySha256!==fingerprint(scope,contact,events)||input.approvedContactId!==(contact?.id??null)||!Array.isArray(input.approvedMessageIds)||input.approvedMessageIds.some(x=>typeof x!=="string"))throw Error("brevo_inventory_changed");
 const expected=[...new Set(input.approvedMessageIds)].sort(),actual=[...new Set(events.map(x=>x.messageId))].sort();
 if(expected.length!==input.approvedMessageIds.length||JSON.stringify(expected)!==JSON.stringify(actual))throw Error("brevo_inventory_changed");
 // Email deletion can also remove suppression state; never perform if owner
 // has not independently approved the exclusive identity and suppression impact.
 await frozen();
 if(contact){const current=await getContact(input,scope.email);if(fingerprint(scope,current,events)!==fingerprint(scope,contact,events))throw Error("brevo_inventory_changed");await call(input,"/contacts/"+contact.id,"DELETE",{identifierType:"contact_id"});}
 await frozen();
 if(actual.length){const latest=await getEvents(input,scope);if(fingerprint(scope,null,latest)!==fingerprint(scope,null,events))throw Error("brevo_inventory_changed");await call(input,"/smtp/log/"+encodeURIComponent(scope.email),"DELETE",{from_date:input.startDate,to_date:input.endDate});}
 await frozen();
 if(await getContact(input,scope.email)!==null||(await getEvents(input,scope)).length!==0)throw Error("brevo_erasure_unverified");
 return {status:"verified_contact_and_window_events_absent",subject:input.subject,requestId:input.requestId,window:{start:input.startDate,end:input.endDate},backupVerified:false,accountErased:false,remaining:["provider_preview_and_backup_attestation","other_time_windows","suppression_and_other_processors"]};
}
