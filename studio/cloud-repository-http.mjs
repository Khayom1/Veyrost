import {readCloudJsonBody} from './cloud-repository-admission.mjs';
import {cloudIdentity,validCloudAction,readCloudAction} from './cloud-repository-store.mjs';
const ORIGIN='https://studio.veyrost.com',ROUTE='/api/cloud-repository';
const json=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",...extra}});
const failure=(status,code,extra)=>json(status,{ok:false,code},extra);
const statuses={ACCESS_DENIED:403,FRESH_MFA_REQUIRED:403,INVALID_ARGUMENTS:400,NOT_FOUND:404,REVISION_CONFLICT:409,CONFLICT:409,CAPACITY:409,SOURCE_UNAVAILABLE:409,SERVICE_UNAVAILABLE:503};

// One shared deadline covers trusted ingress, rate limits, identity and body admission.
// Never race a dispatched transactional mutation against a timer: its outcome must remain definitive.
const ADMISSION_MAX_MS=10000;
class AdmissionError extends Error{
 constructor(status,code){super(code);this.status=status;this.code=code}
}
function admissionBudget(signal,deadlineMs){
 const expires=performance.now()+deadlineMs;
 const check=()=>{
  if(signal.aborted)throw new AdmissionError(400,'INVALID_ARGUMENTS');
  if(performance.now()>=expires)throw new AdmissionError(408,'REQUEST_TIMEOUT');
 };
 return {
  check,
  remaining(){check();return Math.max(1,Math.floor(expires-performance.now()))},
  async step(fn){
   check();let timer,onAbort;
   try{
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new AdmissionError(408,'REQUEST_TIMEOUT')),Math.max(1,Math.ceil(expires-performance.now())))});
    const aborted=new Promise((_,reject)=>{onAbort=()=>reject(new AdmissionError(400,'INVALID_ARGUMENTS'));signal.addEventListener('abort',onAbort,{once:true});if(signal.aborted)onAbort()});
    const work=Promise.resolve().then(()=>{check();return fn()});
    const result=await Promise.race([work,timeout,aborted]);
    check();return result;
   }finally{clearTimeout(timer);if(onAbort)signal.removeEventListener('abort',onAbort)}
  }
 };
}

// The route is not installed into the live Worker. Disabled by default.
// Mandatory trusted admission, verified owner token, and transactional live-session store.
export function createCloudRepositoryHttp({enabled=false,store,verifyOwnerSession,verifyBrowserSession,rateLimit,requestIdentity,clock=Date.now,admissionDeadlineMs=ADMISSION_MAX_MS}={}){
 if(enabled!==true)return async()=>failure(503,'SETUP_PENDING');
 if(!Number.isInteger(admissionDeadlineMs)||admissionDeadlineMs<1||admissionDeadlineMs>ADMISSION_MAX_MS)throw Error('Invalid admission deadline');
 const browser=verifyBrowserSession!==undefined;
 if(typeof store?.execute!=='function'||typeof (browser?verifyBrowserSession:verifyOwnerSession)!=='function'||typeof rateLimit?.consume!=='function'||typeof requestIdentity!=='function'||typeof clock!=='function')throw Error('Cloud repository admission configuration required');
 return async req=>{
  const u=new URL(req.url);if(u.origin!==ORIGIN||u.pathname!==ROUTE||u.search)return failure(404,'NOT_FOUND');
  if(req.method!=='POST')return failure(405,'METHOD_NOT_ALLOWED',{Allow:'POST'});
  if(req.headers.get('origin')!==ORIGIN||req.headers.get('sec-fetch-site')==='cross-site')return failure(403,'ACCESS_DENIED');
  if((req.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/json')return failure(415,'INVALID_ARGUMENTS');
  const encoding=req.headers.get('content-encoding');if(encoding!==null&&encoding.trim().toLowerCase()!=='identity')return failure(415,'INVALID_ARGUMENTS');
  const auth=req.headers.get('authorization')||'';if(browser?req.headers.has('authorization'):!/^Bearer [^\s]{1,4096}$/.test(auth))return failure(401,'ACCESS_DENIED');
  try{
   const budget=admissionBudget(req.signal,admissionDeadlineMs);
   const ingress=await budget.step(()=>requestIdentity(req));
   if(typeof ingress!=='string'||!ingress||ingress.length>200||/[\x00-\x1f\x7f]/.test(ingress))return failure(503,'SERVICE_UNAVAILABLE');
   if(await budget.step(()=>rateLimit.consume({bucket:'cloud-repository-ingress',identity:ingress}))!==true)return failure(429,'RATE_LIMITED',{'Retry-After':'60'});
   const identity=cloudIdentity(await budget.step(()=>browser?verifyBrowserSession(req.headers.get('cookie')):verifyOwnerSession(auth.slice(7))),clock());if(!identity)return failure(401,'ACCESS_DENIED');
   if(await budget.step(()=>rateLimit.consume({bucket:'cloud-repository-owner',identity:identity.ownerId}))!==true)return failure(429,'RATE_LIMITED',{'Retry-After':'60'});
   const body=await readCloudJsonBody(req,{deadlineMs:budget.remaining()});if(!body.ok)return failure(body.status,body.code);
   const action=body.value;
   if(!validCloudAction(action))return failure(400,'INVALID_ARGUMENTS');
   const dispatchAt=clock();
   if(req.signal?.aborted||!cloudIdentity(identity,dispatchAt))return failure(401,'ACCESS_DENIED');
   if(!readCloudAction(action.action)&&dispatchAt-identity.mfaAt>300000)return failure(403,'FRESH_MFA_REQUIRED');
   budget.check();
   const out=await store.execute(identity,action);
   if(out?.ok===true)return json(200,out);
   const code=Object.hasOwn(statuses,out?.code)?out.code:'SERVICE_UNAVAILABLE';
   return failure(statuses[code],code);
  }catch(error){return error instanceof AdmissionError?failure(error.status,error.code):failure(503,'SERVICE_UNAVAILABLE')}
 };
}
