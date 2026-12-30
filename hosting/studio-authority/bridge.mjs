import {performance} from 'node:perf_hooks';
import {controlClient,listenControl} from './transport.mjs';
const origin='https://studio.veyrost.com',redirect=origin+'/auth/callback',proof=/^[a-f0-9]{64}$/;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const bound=(o,r,more=[])=>exact(o,['issuer','clientId',...more])&&o.issuer===r.issuer&&o.clientId===r.clientId;
const receipt=(o,r)=>bound(o,r,['proof','subject'])&&uuid(o.subject)&&typeof o.proof==='string'&&proof.test(o.proof);
const grant=(o,r)=>bound(o,r,['subject'])&&uuid(o.subject);
const available=r=>exact(r,['ok'])&&r.ok===true;
const approved=(r,reg)=>r?.active===true&&r.issuer===reg.issuer&&r.clientId===reg.clientId&&r.redirect===redirect&&
 Array.isArray(r.scopes)&&r.scopes.length===1&&r.scopes[0]==='openid';
const denied=()=>new Response(null,{status:403});
function record(o,r,subject){
 const now=Date.now();
 return exact(o,['subject','clientId','mfaAt','expiresAt'])&&o.subject===subject&&o.clientId===r.clientId&&Number.isSafeInteger(o.mfaAt)&&
  o.mfaAt<=now&&o.mfaAt>now-300000&&Number.isSafeInteger(o.expiresAt)&&o.expiresAt>now&&o.expiresAt<=o.mfaAt+300000;
}
function register(args){
 if(args?.origin!==origin||!uuid(args.clientId))throw Error('Unexpected Studio registration');
 const u=new URL(args.issuer);
 if(u.protocol!=='https:'||!u.hostname.includes('.')||u.port||args.issuer!==u.origin+'/auth/v1')throw Error('Unexpected Studio issuer');
 return Object.freeze({issuer:args.issuer,clientId:args.clientId});
}
async function smallBody(message){
 if(message.headers.get('content-type')?.split(';')[0]!=='application/json'||!message.body)return null;
 const rd=message.body.getReader();let size=0;const chunks=[];
 try{for(;;){const {done,value}=await rd.read();if(done)break;size+=value.length;
  if(size>2048){void rd.cancel().catch(()=>{});return null;}chunks.push(value);}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)));
 }catch{return null;}finally{rd.releaseLock();}
}
const budgetKey='dedicated-studio-global';
const scopes=new Set(['auth','org','projects','discussions','profile','private-personal-projects']);
function budget(capacity,period){
 let left=capacity,last=performance.now();
 return ()=>{const now=performance.now();left=Math.min(capacity,left+(now-last)*capacity/period);last=now;if(left<1)return false;left-=1;return true;};
}
// This module supplies Studio's exact protected deploy adapter contract, not a verifier itself.
export function studioPrivateBridge(args,{accountPort,studioPort,tls}){
 const reg=register(args),call=controlClient('account',accountPort,tls);
 if(accountPort===studioPort)throw Error('Dedicated control ports required');
 const allowed=async(op,subject,options)=>{try{return available(await call(op,{...reg,...(subject?{subject}:{})},options));}catch{return false;}};
 const spend=budget(120,60000),entry=budget(24,60000);let active=false,attaching=false;
 return Object.freeze({
  readyToServe:options=>allowed('registration',null,options),
  ready:options=>active&&allowed('readiness',null,options),
  requestIdentity:req=>req instanceof Request&&new URL(req.url).origin===origin?budgetKey:null,
  consume:v=>v?.bucket==='studio-auth'&&v.identity===budgetKey&&entry(),
  admit:(req,scope)=>active&&req instanceof Request&&new URL(req.url).origin===origin&&scopes.has(scope)&&spend(),
  workspaceEligibility:query=>active&&grant(query,reg)&&allowed('eligibility',query.subject),
  async verify(request){
   if(!active||request?.url!=='https://internal/studio/verify'||request.method!=='POST'||request.headers.has('cookie')||request.headers.has('authorization'))return denied();
   const data=await smallBody(request);if(!exact(data,['clientId','proof','subject'])||!receipt({...data,issuer:reg.issuer},reg))return denied();
   try{const r=await call('receipt',{...reg,proof:data.proof,subject:data.subject},{signal:request.signal});
    if(exact(r,['receipt'])&&record(r.receipt,reg,data.subject))return Response.json(r.receipt,{headers:{'Cache-Control':'no-store'}});
   }catch{}return denied();
  },
  async attach(control,{signal}={}){
   if(active||attaching||signal?.aborted||typeof control?.revoke!=='function')throw Error('Invalid control attachment');attaching=true;
   let stop;try{
    stop=await listenControl('studio',studioPort,tls,async(op,data,opts)=>{
     if(!active||opts.signal.aborted)return {ok:false};
     if(op==='attached')return {ok:bound(data,reg)};
     if(op!=='revoke'||!grant(data,reg))return {ok:false};
     const r=await control.revoke(new Request('https://internal/revoke',{method:'POST',redirect:'manual',signal:opts.signal,
      headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:reg.clientId,subject:data.subject})}));
     return {ok:r?.status===204};
    });
    if(signal?.aborted){await stop();throw Error('Aborted private attachment');}
    active=true;let detached;
    return ()=>detached??=(async()=>{active=false;await stop();})();
   }finally{attaching=false;}
  }
 });
}
// Account side. registration/eligibility/healthy must be trusted current operator capabilities;
// the receipt authority is the existing Account receipt service (never browser token inspection).
export async function startAccountPrivateBridge(args,{accountPort,studioPort,tls,receiptAuthority,readRegistration,eligible,healthy,activationReady}){
 const reg=register(args);if(accountPort===studioPort||typeof receiptAuthority?.fetch!=='function'||
  [readRegistration,eligible,healthy].some(f=>typeof f!=='function')||(activationReady!==undefined&&typeof activationReady!=='function'))throw Error('Account private capabilities required');
 const call=controlClient('studio',studioPort,tls);
 const registered=async options=>approved(await readRegistration(reg,options),reg);
 const stop=await listenControl('account',accountPort,tls,async(op,data,options)=>{
  if(op==='registration')return {ok:bound(data,reg)&&await registered(options)&&(!activationReady||await activationReady(reg,options)===true)};
  if(op==='readiness')return {ok:bound(data,reg)&&await registered(options)&&await healthy(reg,options)===true&&
    available(await call('attached',reg,options))};
  if(op==='eligibility')return {ok:grant(data,reg)&&await registered(options)&&await eligible({...reg,subject:data.subject},options)===true};
  if(op!=='receipt'||!receipt(data,reg)||!await registered(options))return {ok:false};
  const result=await receiptAuthority.fetch(new Request('https://internal/studio/verify',{method:'POST',signal:options.signal,redirect:'manual',
   headers:{'Content-Type':'application/json'},body:JSON.stringify({proof:data.proof,clientId:reg.clientId,subject:data.subject})}));
  if(result.status!==200)return {ok:false};
  const value=await smallBody(result);return record(value,reg,data.subject)?{receipt:value}:{ok:false};
 });
 // Matches env["PRODUCT_<CLIENTID>"].fetch(url, init) in Account grant removal. This path intentionally
 // does not require an active OAuth registration: invalidation must still work during retirement.
 const revocation=Object.freeze({async fetch(input,init){
  try{
   const req=new Request(input,init);
   if(req.url!=='https://internal/revoke'||req.method!=='POST'||req.headers.has('cookie')||req.headers.has('authorization'))return denied();
   const data=await smallBody(req);
   if(!exact(data,['clientId','subject'])||data.clientId!==reg.clientId||!uuid(data.subject))return denied();
   const ack=await call('revoke',{...reg,subject:data.subject},{signal:req.signal});
   if(available(ack))return new Response(null,{status:204});
  }catch{}return new Response(null,{status:503});
 }});
 return Object.freeze({stop,revocation});
}
