import {cloudIdentity,validCloudAction} from './cloud-repository-store.mjs';
const ORIGIN='https://studio.veyrost.com',ROUTE='/api/cloud-repository';
const json=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",...extra}});
const failure=(status,code,extra)=>json(status,{ok:false,code},extra);
const statuses={ACCESS_DENIED:403,FRESH_MFA_REQUIRED:403,INVALID_ARGUMENTS:400,NOT_FOUND:404,REVISION_CONFLICT:409,CONFLICT:409,CAPACITY:409,SOURCE_UNAVAILABLE:409,SERVICE_UNAVAILABLE:503};
async function readBody(req){
 const limit=524288,header=req.headers.get('content-length');
 if(header!==null&&(!/^\d+$/.test(header)||Number(header)>limit))throw Error('size');
 if(!req.body)throw Error('body');const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,s='';
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('size')}s+=decoder.decode(value,{stream:true})}return JSON.parse(s+decoder.decode())}finally{reader.releaseLock()}
}
// The route is not installed into the live Worker. Disabled by default.
// Mandatory trusted admission, verified owner token, and transactional live-session store.
export function createCloudRepositoryHttp({enabled=false,store,verifyOwnerSession,rateLimit,requestIdentity,clock=Date.now}={}){
 if(enabled!==true)return async()=>failure(503,'SETUP_PENDING');
 if(typeof store?.execute!=='function'||typeof verifyOwnerSession!=='function'||typeof rateLimit?.consume!=='function'||typeof requestIdentity!=='function'||typeof clock!=='function')throw Error('Cloud repository admission configuration required');
 return async req=>{
  const u=new URL(req.url);if(u.origin!==ORIGIN||u.pathname!==ROUTE||u.search)return failure(404,'NOT_FOUND');
  if(req.method!=='POST')return failure(405,'METHOD_NOT_ALLOWED',{Allow:'POST'});
  if(req.headers.get('origin')!==ORIGIN||req.headers.get('sec-fetch-site')==='cross-site')return failure(403,'ACCESS_DENIED');
  if((req.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/json')return failure(415,'INVALID_ARGUMENTS');
  const auth=req.headers.get('authorization')||'';if(!/^Bearer [^\s]{1,4096}$/.test(auth))return failure(401,'ACCESS_DENIED');
  try{
   const ingress=await requestIdentity(req);
   if(typeof ingress!=='string'||!ingress||ingress.length>200||/[\x00-\x1f\x7f]/.test(ingress))return failure(503,'SERVICE_UNAVAILABLE');
   if(await rateLimit.consume({bucket:'cloud-repository-ingress',identity:ingress})!==true)return failure(429,'RATE_LIMITED',{'Retry-After':'60'});
   const identity=cloudIdentity(await verifyOwnerSession(auth.slice(7)),clock());if(!identity)return failure(401,'ACCESS_DENIED');
   if(await rateLimit.consume({bucket:'cloud-repository-owner',identity:identity.ownerId})!==true)return failure(429,'RATE_LIMITED',{'Retry-After':'60'});
   let action;try{action=await readBody(req)}catch{return failure(400,'INVALID_ARGUMENTS')}
   if(!validCloudAction(action))return failure(400,'INVALID_ARGUMENTS');
   if(!['list','get','snapshot','compare'].includes(action.action)&&clock()-identity.mfaAt>300000)return failure(403,'FRESH_MFA_REQUIRED');
   const out=await store.execute(identity,action);
   if(out?.ok===true)return json(200,out);
   const code=Object.hasOwn(statuses,out?.code)?out.code:'SERVICE_UNAVAILABLE';
   return failure(statuses[code],code);
  }catch{return failure(503,'SERVICE_UNAVAILABLE')}
 };
}
