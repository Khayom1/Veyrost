// Marketplace events are persisted only to a dedicated configured D1 database.
const BASE={"Cache-Control":"no-store","Content-Type":"application/json; charset=utf-8","X-Content-Type-Options":"nosniff"};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:BASE});
const MAX=262144;
export async function verifySignature(secret,bytes,signature){
 if(typeof secret!=="string"||secret.length<32||!/^sha256=[0-9a-f]{64}$/i.test(signature||""))return false;
 const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const sig=Uint8Array.from(signature.slice(7).match(/../g),v=>parseInt(v,16));
 return crypto.subtle.verify("HMAC",k,sig,bytes);
}
export async function marketplaceWebhook(req,env){
 if(req.method!=="POST")return json(405,{ok:false});
 if(!env.STUDIO_MARKETPLACE_DB||typeof env.STUDIO_MARKETPLACE_WEBHOOK_SECRET!=="string"||env.STUDIO_MARKETPLACE_WEBHOOK_SECRET.length<32)return json(503,{ok:false});
 const delivery=req.headers.get("X-GitHub-Delivery")||"",event=req.headers.get("X-GitHub-Event")||"",sig=req.headers.get("X-Hub-Signature-256");
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(delivery)||!["ping","marketplace_purchase"].includes(event))return json(400,{ok:false});
 if(!/^sha256=[0-9a-f]{64}$/i.test(sig||""))return json(401,{ok:false});
 const declared=req.headers.get("Content-Length");
 if(declared!==null&&!/^[0-9]+$/.test(declared))return json(400,{ok:false});
 if(declared!==null&&Number(declared)>MAX)return json(413,{ok:false});
 // Use one bounded buffer, including when the sender streams many tiny chunks.
 const buffer=new Uint8Array(MAX);let length=0,reader;
 try{
  reader=req.body?.getReader();if(!reader)return json(400,{ok:false});
  for(;;){const {done,value}=await reader.read();if(done)break;
   if(length+value.byteLength>MAX){try{void reader.cancel().catch(()=>{})}catch{}return json(413,{ok:false})}
   buffer.set(value,length);length+=value.byteLength;
  }
 }catch{return json(400,{ok:false})}finally{if(reader)reader.releaseLock()}
 if(declared!==null&&Number(declared)!==length)return json(400,{ok:false});
 const bytes=buffer.subarray(0,length);
 try{if(!await verifySignature(env.STUDIO_MARKETPLACE_WEBHOOK_SECRET,bytes,sig))return json(401,{ok:false})}catch{return json(503,{ok:false})}
 if(event==="ping")return json(200,{ok:true});
 let data;try{data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))}catch{return json(400,{ok:false})}
 const action=data?.action,purchase=data?.marketplace_purchase,account=purchase?.account?.id,plan=purchase?.plan?.id;
 if(!["purchased","cancelled","changed","pending_change","pending_change_cancelled"].includes(action)||!Number.isSafeInteger(account)||account<1||!Number.isSafeInteger(plan)||plan<1)return json(422,{ok:false});
 // Store minimal event metadata only. Never treat a webhook as authentication or grant repo access.
 try{await env.STUDIO_MARKETPLACE_DB.prepare("INSERT OR IGNORE INTO studio_marketplace_events (delivery_id, action, account_id, plan_id, received_at) VALUES (?, ?, ?, ?, ?)").bind(delivery.toLowerCase(),action,String(account),String(plan),new Date().toISOString()).run();return json(200,{ok:true})}catch{return json(503,{ok:false})}
}
