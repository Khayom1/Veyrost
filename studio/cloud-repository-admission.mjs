// Candidate API only. Bound JSON input without waiting for an untrusted stream's cancellation.
const MAX_BODY=524288,DEFAULT_DEADLINE=10000;
const fail=(status,code='INVALID_ARGUMENTS')=>({ok:false,status,code});
function discard(body){try{void body?.cancel().catch(()=>{})}catch{}}
async function readBoundedBody(req,{deadlineMs=DEFAULT_DEADLINE,maxBytes=MAX_BODY,parse=JSON.parse}={}){
 if(!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>MAX_BODY)throw Error('Invalid body limit');
 if(!Number.isInteger(deadlineMs)||deadlineMs<1||deadlineMs>DEFAULT_DEADLINE)throw Error('Invalid body deadline');
 const header=req.headers.get('content-length');
 if(header!==null&&!/^\d+$/.test(header)){discard(req.body);return fail(400)}
 const declared=header===null?null:Number(header);
 if(declared!==null&&(!Number.isSafeInteger(declared)||declared>maxBytes)){discard(req.body);return fail(413,'BODY_TOO_LARGE')}
 if(!req.body||req.signal?.aborted){discard(req.body);return fail(400)}
 let reader,timer,onAbort,finished=false,stopped=false;
 const signal=req.signal,expiresAt=performance.now()+deadlineMs;
 const admissionFailure=()=>stopped||signal?.aborted?fail(400):performance.now()>=expiresAt?fail(408,'REQUEST_TIMEOUT'):null;
 try{
  reader=req.body.getReader();
  const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(fail(408,'REQUEST_TIMEOUT')),deadlineMs)});
  const aborted=new Promise(resolve=>{
   if(signal){onAbort=()=>resolve(fail(400));signal.addEventListener('abort',onAbort,{once:true});if(signal.aborted)onAbort()}
  });
  const consume=async()=>{
   const decoder=new TextDecoder('utf-8',{fatal:true});let length=0,body='',chunks=0;
   for(;;){
    const before=admissionFailure();if(before)return before;
    // Yield to deadline/abort tasks even when every read is immediately ready.
    if(++chunks%256===0){await new Promise(resolve=>setTimeout(resolve,0));const afterYield=admissionFailure();if(afterYield)return afterYield}
    const {done,value}=await reader.read();
    const afterRead=admissionFailure();if(afterRead)return afterRead;
    if(done){finished=true;break}
    if(!(value instanceof Uint8Array))return fail(400);
    length+=value.byteLength;
    if(length>maxBytes)return fail(413,'BODY_TOO_LARGE');
    if(declared!==null&&length>declared)return fail(400);
    body+=decoder.decode(value,{stream:true});
   }
   if(declared!==null&&length!==declared)return fail(400);
   const beforeParse=admissionFailure();if(beforeParse)return beforeParse;
   const value=parse(body+decoder.decode());
   return admissionFailure()||{ok:true,value};
  };
  return await Promise.race([consume(),timeout,aborted]);
 }catch{return fail(400)}
 finally{
  stopped=true;
  clearTimeout(timer);
  if(onAbort)signal.removeEventListener('abort',onAbort);
  if(reader){
   if(!finished){try{void reader.cancel().catch(()=>{})}catch{}}
   try{reader.releaseLock()}catch{}
  }
 }
}

export function readCloudJsonBody(req,{deadlineMs=DEFAULT_DEADLINE}={}){
 return readBoundedBody(req,{deadlineMs});
}
// Shared bounded UTF-8 admission for OAuth form and JSON transports.
export function readBoundedUtf8Body(req,{maxBytes,deadlineMs=DEFAULT_DEADLINE}={}){
 return readBoundedBody(req,{maxBytes,deadlineMs,parse:value=>value});
}
