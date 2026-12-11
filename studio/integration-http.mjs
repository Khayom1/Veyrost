// Shared HTTP contracts for existing read-only external integrations.
const cookieName=/^__Host-studio-(?:gh-state|gh-public|sb-state|sb-project)$/;
const sealedValue=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const maximumAge=1800;
export function integrationCookie(name,value,age){
 if(!cookieName.test(name)||typeof value!=="string"||!Number.isSafeInteger(age)||age<0||age>maximumAge||
    (age===0?value!=="":value.length>3500||!sealedValue.test(value)))throw Error("invalid integration cookie");
 return name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
}
export function readIntegrationCookie(req,name){
 if(!cookieName.test(name))return "";
 const header=req.headers.get("cookie")||"";
 if(header.length>16384)return "";
 const matches=header.split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="));
 if(matches.length!==1)return "";
 const value=matches[0].slice(name.length+1);
 return value.length<=3500&&sealedValue.test(value)?value:"";
}
function discard(body){try{void body?.cancel().catch(()=>{});}catch{/* best effort */}}
export async function readIntegrationForm(req,{deadlineMs=10000}={}){
 if(!Number.isSafeInteger(deadlineMs)||deadlineMs<1||deadlineMs>10000)throw Error("invalid deadline");
 const fail=status=>({ok:false,status});
 const type=(req.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
 if(type!=="application/x-www-form-urlencoded"){discard(req.body);return fail(415);}
 const encoding=(req.headers.get("content-encoding")||"identity").trim().toLowerCase();
 if(encoding!=="identity"){discard(req.body);return fail(415);}
 const header=req.headers.get("content-length"),declared=header===null?null:/^\d+$/.test(header)?Number(header):NaN;
 if(declared!==null&&!Number.isSafeInteger(declared)){discard(req.body);return fail(400);}
 if(declared!==null&&declared>1024){discard(req.body);return fail(413);}
 if(req.signal.aborted){discard(req.body);return fail(400);}
 if(!req.body)return declared===null||declared===0?{ok:true,value:""}:fail(400);
 const expires=performance.now()+deadlineMs;
 let reader,timer,onAbort,done=false,stopped=false;
 const failure=()=>stopped||req.signal.aborted?fail(400):performance.now()>=expires?fail(408):null;
 try{
  reader=req.body.getReader();
  const deadline=new Promise(resolve=>{timer=setTimeout(()=>resolve(fail(408)),deadlineMs);});
  const cancelled=new Promise(resolve=>{
   onAbort=()=>resolve(fail(400));req.signal.addEventListener("abort",onAbort,{once:true});if(req.signal.aborted)onAbort();
  });
  const consume=async()=>{
   const decoder=new TextDecoder("utf-8",{fatal:true});let size=0,raw="",chunks=0;
   for(;;){
    if(failure())return failure();
    if(++chunks%256===0)await new Promise(resolve=>setTimeout(resolve,0));
    if(failure())return failure();
    const result=await reader.read();
    if(failure())return failure();
    if(result.done){done=true;break;}
    if(!(result.value instanceof Uint8Array))return fail(400);
    size+=result.value.byteLength;
    if(size>1024)return fail(413);
    if(declared!==null&&size>declared)return fail(400);
    raw+=decoder.decode(result.value,{stream:true});
   }
   if(declared!==null&&size!==declared)return fail(400);
   const value=raw+decoder.decode();
   return failure()||{ok:true,value};
  };
  return await Promise.race([consume(),deadline,cancelled]);
 }catch{return fail(400);}
 finally{
  stopped=true;clearTimeout(timer);if(onAbort)req.signal.removeEventListener("abort",onAbort);
  if(reader){if(!done)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
 }
}
