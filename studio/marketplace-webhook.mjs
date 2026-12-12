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
// Preserve raw bytes for HMAC; never normalize or decode before signature verification.
function discard(body){try{void body?.cancel().catch(()=>{})}catch{}}
async function readDelivery(req,deadlineMs){
 const declared=req.headers.get("Content-Length");
 if(declared!==null&&!/^[0-9]+$/.test(declared)){discard(req.body);return {status:400}}
 const size=declared===null?null:Number(declared);
 if(size!==null&&(!Number.isSafeInteger(size)||size>MAX)){discard(req.body);return {status:413}}
 const signal=req.signal;
 if(!req.body||signal?.aborted){discard(req.body);return {status:400}}
 const expires=performance.now()+deadlineMs;
 const buffer=new Uint8Array(MAX);let reader,timer,onAbort,done=false,stopped=false,length=0,chunks=0;
 const failure=()=>stopped||signal?.aborted?400:performance.now()>=expires?408:0;
 try{
  reader=req.body.getReader();
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve({status:408}),deadlineMs)});
  const abort=new Promise(resolve=>{if(signal){onAbort=()=>resolve({status:400});signal.addEventListener("abort",onAbort,{once:true});if(signal.aborted)onAbort()}});
  const consume=async()=>{
   for(;;){
    const before=failure();if(before)return {status:before};
    if(++chunks%256===0)await new Promise(resolve=>setTimeout(resolve,0));
    const afterYield=failure();if(afterYield)return {status:afterYield};
    const {done:ended,value}=await reader.read();
    const afterRead=failure();if(afterRead)return {status:afterRead};
    if(ended){done=true;break}
    if(!(value instanceof Uint8Array))return {status:400};
    if(length+value.byteLength>MAX)return {status:413};
    if(size!==null&&length+value.byteLength>size)return {status:400};
    buffer.set(value,length);length+=value.byteLength;
   }
   if(size!==null&&size!==length)return {status:400};
   const status=failure();return status?{status}:{status:200,bytes:buffer.subarray(0,length)};
  };
  return await Promise.race([consume(),timeout,abort]);
 }catch{return {status:400}}
 finally{stopped=true;clearTimeout(timer);if(onAbort)signal.removeEventListener("abort",onAbort);if(reader){if(!done)try{void reader.cancel().catch(()=>{})}catch{}try{reader.releaseLock()}catch{}}}
}
export async function marketplaceWebhook(req,env,{bodyDeadlineMs=10000}={}){
 if(!Number.isInteger(bodyDeadlineMs)||bodyDeadlineMs<1||bodyDeadlineMs>10000)throw Error("Invalid webhook body deadline");
 if(req.method!=="POST")return json(405,{ok:false});
 if(!env.STUDIO_MARKETPLACE_DB||typeof env.STUDIO_MARKETPLACE_WEBHOOK_SECRET!=="string"||env.STUDIO_MARKETPLACE_WEBHOOK_SECRET.length<32)return json(503,{ok:false});
 const delivery=req.headers.get("X-GitHub-Delivery")||"",event=req.headers.get("X-GitHub-Event")||"",sig=req.headers.get("X-Hub-Signature-256");
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(delivery)||!["ping","marketplace_purchase"].includes(event))return json(400,{ok:false});
 if(!/^sha256=[0-9a-f]{64}$/i.test(sig||""))return json(401,{ok:false});
 const encoding=req.headers.get("content-encoding");
 if(encoding!==null&&encoding.trim().toLowerCase()!=="identity"){discard(req.body);return json(415,{ok:false})}
 const admitted=await readDelivery(req,bodyDeadlineMs);
 if(admitted.status!==200)return json(admitted.status,{ok:false});
 const bytes=admitted.bytes;
 try{if(!await verifySignature(env.STUDIO_MARKETPLACE_WEBHOOK_SECRET,bytes,sig))return json(401,{ok:false})}catch{return json(503,{ok:false})}
 if(req.signal?.aborted)return json(400,{ok:false});
 if(event==="ping")return json(200,{ok:true});
 let data;try{data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))}catch{return json(400,{ok:false})}
 const action=data?.action,purchase=data?.marketplace_purchase,account=purchase?.account?.id,plan=purchase?.plan?.id;
 if(!["purchased","cancelled","changed","pending_change","pending_change_cancelled"].includes(action)||!Number.isSafeInteger(account)||account<1||!Number.isSafeInteger(plan)||plan<1)return json(422,{ok:false});
 // Store minimal event metadata only. Never treat a webhook as authentication or grant repo access.
 if(req.signal?.aborted)return json(400,{ok:false});
 try{await env.STUDIO_MARKETPLACE_DB.prepare("INSERT OR IGNORE INTO studio_marketplace_events (delivery_id, action, account_id, plan_id, received_at) VALUES (?, ?, ?, ?, ?)").bind(delivery.toLowerCase(),action,String(account),String(plan),new Date().toISOString()).run();return json(200,{ok:true})}catch{return json(503,{ok:false})}
}
