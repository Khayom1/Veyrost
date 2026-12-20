// Operator-only bounded Studio qualification. Importing and dry-run never start a browser.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {openSync} from 'node:fs';
import {ReadStream,WriteStream} from 'node:tty';
export const canonicalOrigin='https://studio.veyrost.com';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const str=(v,re)=>typeof v==='string'&&re.test(v);
const exact=(v,fields)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
 Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const checks=['guest_before','two_owners','bidirectional_denial','anonymous_denial','a_denied_after_revocation','b_unchanged_after_revocation','b_denied_after_logout','guest_after'];
const scopeKeys=['attestedDedicatedAccounts','attestedTestFixturesOnly','interactiveLoginApproved','testOnlyRevocationApproved','testOnlyLogoutApproved'];
const ttl=30*60*1000;
const validTimestamp=s=>str(s,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
function validPlan(p,now){
 return exact(p,['schema','origin','commit','guestBootSha256','approvedAt','run','approval','scope','fixtures'])&&p.schema===1&&p.origin===canonicalOrigin&&
 str(p.commit,/^[0-9a-f]{40}$/)&&str(p.guestBootSha256,/^[0-9a-f]{64}$/)&&str(p.run,/^[a-f0-9]{12}$/)&&str(p.approval,/^release-[a-f0-9]{16}$/)&&
 validTimestamp(p.approvedAt)&&Number.isSafeInteger(now)&&now>=Date.parse(p.approvedAt)&&now-Date.parse(p.approvedAt)<=ttl&&
 exact(p.scope,scopeKeys)&&scopeKeys.every(k=>p.scope[k]===true)&&exact(p.fixtures,['A','B'])&&
 ['A','B'].every(k=>exact(p.fixtures[k],['orgId','projectId'])&&str(p.fixtures[k].orgId,uuid)&&str(p.fixtures[k].projectId,uuid))&&
 new Set([p.fixtures.A.orgId,p.fixtures.A.projectId,p.fixtures.B.orgId,p.fixtures.B.projectId]).size===4;
}
const invalid=()=>({schema:1,state:'HOLD_INVALID_SCOPE',canActivate:false,canTearDown:false});
export function prepare(plan,now=Date.now()){
 if(!validPlan(plan,now))return invalid();
 return {schema:1,state:'READY_FOR_PRIVATE_OPERATOR_REVIEW',commit:plan.commit,canActivate:false,canTearDown:false,
  steps:['confirm_separate_release_approval','login_visually_with_two_dedicated_operator_accounts','check_guest_and_test_project_boundaries',
   'operator_revokes_only_a_outside_harness','verify_same_context_a_denied_b_still_healthy','operator_logs_out_only_b','verify_guest_repeat',
   'never_teardown_without_new_fixture_approval']};
}
const routeOpts=Object.freeze({waitUntil:'domcontentloaded',timeout:12000});
async function probeInPage({origin,kind,orgId,projectId,name}){
 const aborted=AbortSignal.timeout(9000);
 try{
  if(location.origin!==origin||location.pathname!=='/workspace-start'||location.search||location.hash)return 'INVALID_CONTEXT';
  const isPublic=kind==='guest'||kind==='root';
  const path=kind==='guest'?'/boot.js':kind==='root'?'/':'/api/projects';
  const result=await fetch(origin+path,{method:isPublic?'GET':'POST',credentials:isPublic?'omit':'same-origin',cache:'no-store',
   redirect:'error',referrerPolicy:'no-referrer',signal:aborted,...(isPublic?{}:{headers:{'content-type':'application/json'},
    body:JSON.stringify({action:'board',orgId,projectId,after:0,query:'studio-release-sentinel-no-match',status:''})})});
  const discard=()=>{try{void result.body?.cancel().catch(()=>{});}catch{}};
  if(result.url!==origin+path||result.redirected){discard();return 'UNEXPECTED_RESPONSE';}
  if([429,451].includes(result.status)||result.status>=500){discard();return 'INCONCLUSIVE';}
  const noHit=!(Number(result.headers.get('age'))>0)&&!/(?:^|[\s,;])(HIT|STALE|REVALIDATED|UPDATING)(?:$|[\s,;])/i.test(result.headers.get('cf-cache-status')||'');
  if(!noHit){discard();return 'UNEXPECTED_RESPONSE';}
  if(!isPublic&&!(
    /(?:^|,)\s*private\s*(?:,|$)/i.test(result.headers.get('cache-control')||'')&&
    /(?:^|,)\s*no-store\s*(?:,|$)/i.test(result.headers.get('cache-control')||'')
  )){discard();return 'UNEXPECTED_RESPONSE';}
  if(kind==='anonymous'||kind==='cross'||kind==='revoked'){
   const type=result.headers.get('content-type')||'';
   // Verify an intentional API denial, not a proxy challenge or unrelated 403.
   if(result.status!==(kind==='cross'?403:401)||!/^application\/json(?:;|$)/i.test(type)){discard();return 'UNEXPECTED_RESPONSE';}
  }else if(result.status!==200){discard();return 'UNEXPECTED_RESPONSE';}
  if(kind==='guest'&&!/^(?:text|application)\/javascript(?:;|$)/i.test(result.headers.get('content-type')||'')){discard();return 'UNEXPECTED_RESPONSE';}
  if(kind==='root'){const h=result.headers.get('content-type')||'';discard();return /^text\/html(?:;|$)/i.test(h)?'PASS':'UNEXPECTED_RESPONSE';}
  if(kind==='owner'&&!/^application\/json(?:;|$)/i.test(result.headers.get('content-type')||'')){discard();return 'UNEXPECTED_RESPONSE';}
  const max=['owner','guest'].includes(kind)?262144:256;
  if(!result.body||Number(result.headers.get('content-length'))>max){discard();return 'UNEXPECTED_RESPONSE';}
  const reader=result.body.getReader(),chunks=[];let n=0,complete=false;
  try{for(;;){aborted.throwIfAborted();const chunk=await reader.read();aborted.throwIfAborted();if(chunk.done){complete=true;break;}
   if(!(chunk.value instanceof Uint8Array)||chunk.value.length>max-n)return 'UNEXPECTED_RESPONSE';n+=chunk.value.length;chunks.push(chunk.value);}
   const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   if(kind==='guest'){
    const digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('')===name?'PASS':'UNEXPECTED_RESPONSE';
   }
   const json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   if(kind!=='owner')return json?.error==='ACCESS_DENIED'&&Object.keys(json).length===1?'PASS':'UNEXPECTED_RESPONSE';
   return json?.project?.id===projectId&&json?.project?.orgId===orgId&&json?.project?.name===name&&json?.role==='owner'?'PASS':'UNEXPECTED_RESPONSE';
  }finally{if(!complete){try{void reader.cancel().catch(()=>{});}catch{}}reader.releaseLock();}
 }catch{return 'INCONCLUSIVE';}
}
// Real CLI always uses canonicalOrigin. The browser fixture exercises browser transport
// on a fresh numeric loopback port, never by passing a server through CLI input.
export function browserProbes({origin,pages,allowDisposableLoopback=false}){
 if(origin!==canonicalOrigin&&!(allowDisposableLoopback===true&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(origin)))throw Error('invalid_origin');
 const path=origin+'/workspace-start';
 const selected=new Set(['PASS','INVALID_CONTEXT','UNEXPECTED_RESPONSE','INCONCLUSIVE']);
 return Object.freeze({
  async enterGuest(){for(const key of ['guest','A','B'])await pages[key].goto(path,routeOpts);},
  async probe(as,kind,target,name){
   if(!['guest','A','B'].includes(as)||!['root','guest','owner','cross','revoked','anonymous'].includes(kind))return 'INVALID_CONTEXT';
   const page=pages[as];if(page.url()!==path||page.isClosed())return 'INVALID_CONTEXT';
   try{const r=await page.evaluate(probeInPage,{origin,kind,orgId:target?.orgId,projectId:target?.projectId,name});return selected.has(r)?r:'INCONCLUSIVE';}catch{return 'INCONCLUSIVE';}
  }
 });
}
export async function verify(plan,hooks,now=Date.now){
 if(!validPlan(plan,now()))return invalid();
 const observed=Object.fromEntries(checks.map(k=>[k,'NOT_RUN']));
 const result=state=>({schema:1,state,commit:plan.commit,checkedAt:new Date(now()).toISOString(),checks:observed,canActivate:false,canTearDown:false});
 const act=async step=>validPlan(plan,now())&&await hooks.approve(step)===true&&validPlan(plan,now());
 const probe=async(as,kind,target=null,matched=null)=>{
  if(!validPlan(plan,now()))return 'INCONCLUSIVE';
  const value=await hooks.probe(as,kind,target,matched);
  return validPlan(plan,now())&&['PASS','UNEXPECTED_RESPONSE','INVALID_CONTEXT','INCONCLUSIVE'].includes(value)?value:'INCONCLUSIVE';
 };
 const name=k=>'Studio release '+plan.run+' '+k;
 const own=k=>probe(k,'owner',plan.fixtures[k],name(k));
 const gate=async (k,...jobs)=>{
  for(const job of jobs){const r=await job();if(r!=='PASS'){observed[k]=r;return false;}}
  observed[k]='PASS';return true;
 };
 try{
  if(!await act('dedicated_scope'))return result('HOLD_OPERATOR_NOT_CONFIRMED');
  await hooks.enterGuest();
  if(!await gate('guest_before',()=>probe('guest','root'),()=>probe('guest','guest',null,plan.guestBootSha256)))return result('HOLD');
  if(!await act('a_signed_in')||!await act('b_signed_in'))return result('HOLD_OPERATOR_NOT_CONFIRMED');
  if(!await gate('two_owners',()=>own('A'),()=>own('B')))return result('HOLD');
  if(!await gate('bidirectional_denial',()=>probe('A','cross',plan.fixtures.B),()=>probe('B','cross',plan.fixtures.A)))return result('HOLD');
  if(!await gate('anonymous_denial',()=>probe('guest','anonymous',plan.fixtures.A)))return result('HOLD');
  if(await own('A')!=='PASS'||!await act('a_revoked_outside_harness'))return result('HOLD_OPERATOR_NOT_CONFIRMED');
  if(!await gate('a_denied_after_revocation',()=>probe('A','revoked',plan.fixtures.A)))return result('HOLD');
  if(!await gate('b_unchanged_after_revocation',()=>own('B')))return result('HOLD');
  if(!await act('b_logged_out_manually'))return result('HOLD_OPERATOR_NOT_CONFIRMED');
  if(!await gate('b_denied_after_logout',()=>probe('B','revoked',plan.fixtures.B)))return result('HOLD');
  if(!await gate('guest_after',()=>probe('guest','anonymous',plan.fixtures.B),()=>probe('guest','root'),()=>probe('guest','guest',null,plan.guestBootSha256)))return result('HOLD');
  return result('OPERATOR_OBSERVATIONS_COMPLETE_NOT_RELEASE_AUTHORIZATION');
 }catch{return result('HOLD_INCONCLUSIVE');}
}
const consent={
 dedicated_scope:['TWO TEST ACCOUNTS ONLY','Confirm the private approval covers these two dedicated test accounts and their fixtures only. Do not use ordinary accounts.'],
 a_signed_in:['ONLY A SIGNED IN','In the foreground test window A, sign in as dedicated A. Use only the pre-approved identity provider and enter any credentials/MFA there directly. Return to /workspace-start. Do not type credentials here.'],
 b_signed_in:['ONLY B SIGNED IN','In the foreground test window B, sign in as dedicated B. Use only the pre-approved identity provider. Return to /workspace-start without changing A or guest.'],
 a_revoked_outside_harness:['ONLY A REVOKED','Without signing out or changing window A, use the approved operator control outside this harness to revoke ONLY the dedicated account A Studio grant. Leave B untouched.'],
 b_logged_out_manually:['ONLY B LOGGED OUT','In window B, use ordinary Studio sign-out only. Return to the clean /workspace-start in B. Leave other windows untouched.']
};
// No terminal echo even if somebody mistakenly types a password instead of the phrase.
function noEchoConfirm(input,output,phrase,message,ms){
 return new Promise(resolve=>{
  let accepted=true,i=0;
  const done=ok=>{clearTimeout(timer);input.off('data',data);input.off('error',fail);try{input.setRawMode(false);input.pause();}catch{}output.write('\n');resolve(ok);};
  const fail=()=>done(false);
  const data=chunk=>{for(const ch of chunk){if(ch===3||ch===4){done(false);return;}
   if(ch===13||ch===10){done(accepted&&i===phrase.length);return;}
   if(i>=phrase.length||ch!==phrase.charCodeAt(i))accepted=false;
   if(i<phrase.length+1)i++;
  }};
  const timer=setTimeout(fail,ms);
  input.on('data',data);input.once('error',fail);try{input.setRawMode(true);
   output.write(message+' Enter exactly '+phrase+' (not echoed), or press Ctrl-C to stop.\n');input.resume();}catch{fail();}
 });
}
async function live(plan){
 if(!process.stdout.isTTY||Reflect.ownKeys(process.env).some(k=>/^(DEBUG|NODE_DEBUG|PWDEBUG|NODE_OPTIONS|PLAYWRIGHT_.*(HAR|TRACE|VIDEO))$/.test(k)&&process.env[k]))return invalid();
 let input,output,browser;
 try{
  input=new ReadStream(openSync('/dev/tty','r'));output=new WriteStream(openSync('/dev/tty','w'));
  const browserLib=createRequire(import.meta.url)('playwright');
  // No tracing/HAR/video, browser profile, saved credentials, external CDP or persistent contexts.
  let session;
  const approved=async step=>{
   if(step==='a_signed_in')await pages.A.bringToFront();
   if(step==='b_signed_in'||step==='b_logged_out_manually')await pages.B.bringToFront();
   const [phrase,message]=consent[step];const time=step==='a_revoked_outside_harness'?60000:step==='b_logged_out_manually'?90000:600000;
   return noEchoConfirm(input,output,phrase,message,time);
  };
  const pages={};
  session=await verify(plan,{approve:approved,async enterGuest(){
   browser=await browserLib.chromium.launch({headless:false,chromiumSandbox:true,timeout:15000});
   for(const key of ['guest','A','B']){
    const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false,ignoreHTTPSErrors:false});
    pages[key]=await context.newPage();
    await pages[key].goto('https://studio.veyrost.com/workspace-start',routeOpts);
   }
  },probe(...args){return browserProbes({origin:canonicalOrigin,pages}).probe(...args);}});
  return session;
 }catch{return {schema:1,state:'HOLD_OPERATOR_ENVIRONMENT',canActivate:false,canTearDown:false};}
 finally{input?.destroy();output?.end();try{await browser?.close();}catch{}}
}
async function readPlan(){
 const parts=[];let count=0;
 for await(const data of process.stdin){count+=data.length;if(count>8192)throw Error('bound');parts.push(data);}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let result;
 try{
  const a=process.argv.slice(2);
  if(a.length!==1||!['--dry-run','--operator'].includes(a[0]))throw Error('usage');
  const plan=await readPlan();result=prepare(plan);if(result.state==='READY_FOR_PRIVATE_OPERATOR_REVIEW'&&a[0]==='--operator')result=await live(plan);
 }catch{result=invalid();}
 console.log(JSON.stringify(result));
 process.exitCode=['READY_FOR_PRIVATE_OPERATOR_REVIEW','OPERATOR_OBSERVATIONS_COMPLETE_NOT_RELEASE_AUTHORIZATION'].includes(result.state)?0:1;
}
