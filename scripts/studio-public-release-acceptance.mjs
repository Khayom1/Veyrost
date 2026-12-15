// Exercise the exact public Studio release in local workerd. No provider access.
// Miniflare 5 uses the config/manifest API:
// https://github.com/cloudflare/workers-sdk/tree/miniflare%405.20261208.1/packages/miniflare/src/config
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,realpath,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildStudioRelease,verifyStudioRelease,studioReleaseModules} from './studio-release.mjs';

const args=process.argv.slice(2);
assert.ok(args.length===0||(args.length===1&&args[0]==='--live'),'Usage: node scripts/studio-public-release-acceptance.mjs [--live]');
const liveMode=args[0]==='--live';
const require=createRequire(import.meta.url);
const {Miniflare}=require('miniflare');
const miniflareVersion=require('miniflare/package.json').version;
const miniflareRequire=createRequire(require.resolve('miniflare'));
const workerdVersion=miniflareRequire('workerd/package.json').version;
assert.equal(miniflareVersion,'5.20261208.1','Use the reviewed Miniflare release');
assert.equal(workerdVersion,'1.20261208.1','Use its pinned workerd runtime');
assert.equal(process.env.MINIFLARE_WORKERD_PATH,undefined,'Do not replace the pinned runtime');
const compatibilityDate='2026-12-01';
const origin='https://studio.veyrost.com';
const root=await realpath(process.cwd());
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',maxBuffer:4096}).trim();
const sourceSha=process.env.STUDIO_SOURCE_SHA||head;
assert.match(sourceSha,/^[0-9a-f]{40}$/);
assert.equal(head,sourceSha,'Check out the exact reviewed source commit');
const scratch=await mkdtemp(join(tmpdir(),'veyrost-studio-public-'));
let runtime;
let outboundAttempts=0;
const checks=[];
const publicPaths=['/','/studio.css','/studio.js','/boot.js','/healthz','/studio-policy','/about','/sitemap.xml','/robots.txt'];
const privatePaths=[
 '/profile','/api/profile','/inbox','/api/inbox','/developers','/api/developers',
 '/api/cloud-repository','/api/vault','/mcp','/mcp/review','/oauth/token',
 '/studio/product-backend.mjs','/studio/cloud-repository-candidate.sql',
 '/studio/vault-schema.sql','/studio/mcp-storage-candidate.sql'
];
const parityHeaders=['content-type','content-security-policy','x-content-type-options','x-frame-options','referrer-policy','permissions-policy','cache-control','x-robots-tag','cross-origin-opener-policy'];
const responseLimit=2*1024*1024;
function discard(body){try{void body?.cancel().catch(()=>{});}catch{}}
async function responseDigest(response,signal){
 const hash=createHash('sha256');let bytes=0;
 if(!response.body)return {bytes,sha256:hash.digest('hex')};
 const reader=response.body.getReader();let complete=false;
 const cancel=()=>{try{void reader.cancel().catch(()=>{});}catch{}};
 signal.addEventListener('abort',cancel,{once:true});
 try{
  for(;;){
   if(signal.aborted)throw Error('sample_deadline');
   const next=await reader.read();
   if(signal.aborted)throw Error('sample_deadline');
   if(next.done){complete=true;break;}
   if(!(next.value instanceof Uint8Array))throw Error('invalid_body');
   bytes+=next.value.byteLength;
   if(bytes>responseLimit)throw Error('sample_too_large');
   hash.update(next.value);
  }
  return {bytes,sha256:hash.digest('hex')};
 }finally{
  signal.removeEventListener('abort',cancel);
  if(!complete)cancel();
  try{reader.releaseLock();}catch{}
 }
}
async function reference(response,signal){
 return {status:response.status,headers:Object.fromEntries(parityHeaders.map(name=>[name,response.headers.get(name)])),...await responseDigest(response,signal)};
}
async function compareResponse(actual,expected,url,signal){
 const mismatch=(reason,extra={})=>{discard(actual.body);return {ok:false,reason,status:actual.status,...extra};};
 if(actual.status!==expected.status)return mismatch('HTTP_MISMATCH',{expectedStatus:expected.status});
 if(actual.redirected||actual.url!==url)return mismatch('ROUTE_MISMATCH');
 if(actual.headers.has('set-cookie'))return mismatch('UNEXPECTED_COOKIE');
 if(actual.headers.has('location'))return mismatch('UNEXPECTED_LOCATION');
 for(const name of parityHeaders)if(actual.headers.get(name)!==expected.headers[name])return mismatch('HEADER_MISMATCH',{header:name});
 const body=await responseDigest(actual,signal);
 if(body.bytes!==expected.bytes||body.sha256!==expected.sha256)return {ok:false,reason:'CONTENT_MISMATCH',status:actual.status,expectedSha256:expected.sha256,...body};
 return {ok:true,status:actual.status,...body};
}
async function liveSample(path,method,status,timeoutMs){
 assert.ok(method==='GET'||method==='HEAD','Production sampling is read-only');
 assert.ok(path.startsWith('/')&&!path.startsWith('//'));
 const url=origin+path,controller=new AbortController();let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('sample_deadline'));},timeoutMs);});
 const work=(async()=>{
  const options={method,redirect:'manual',credentials:'omit',cache:'no-store',signal:controller.signal};
  const local=await runtime.dispatchFetch(url,options);
  if(local.status!==status||local.headers.has('set-cookie')||local.headers.has('location')){
   discard(local.body);return {ok:false,reason:'REFERENCE_MISMATCH'};
  }
  const expected=await reference(local,controller.signal);
  // The literal origin is the only network destination; no supplied URL,
  // authorization, cookie, request body, redirect following or POST is allowed.
  const actual=await fetch(url,options);
  return await compareResponse(actual,expected,url,controller.signal);
 })();
 try{return await Promise.race([work,timeout]);}
 catch{return {ok:false,reason:'UNVERIFIED'};}
 finally{clearTimeout(timer);controller.abort();}
}
async function comparatorControls(sample){
 const url=origin+'/',signal=AbortSignal.timeout(10000);
 const make=(body,headers=sample.headers,status=200)=>{
  const response=new Response(body,{status,headers});
  Object.defineProperty(response,'url',{value:url});
  return response;
 };
 const expected=await reference(make(sample.body),signal);
 const missing=new Headers(sample.headers);missing.delete('content-security-policy');
 const cookie=new Headers(sample.headers);cookie.set('set-cookie','synthetic=1');
 const redirect=new Headers(sample.headers);redirect.set('location',origin+'/about');
 const controls=[
  ['matching bytes and headers',make(sample.body),true],
  ['altered bytes',make(sample.body+' altered'),false,'CONTENT_MISMATCH'],
  ['missing security header',make(sample.body,missing),false,'HEADER_MISMATCH'],
  ['redirect',make('',redirect,302),false,'HTTP_MISMATCH'],
  ['unexpected cookie',make(sample.body,cookie),false,'UNEXPECTED_COOKIE']
 ];
 for(const [name,response,ok,reason] of controls){
  const result=await compareResponse(response,expected,url,signal);
  assert.equal(result.ok,ok,name);
  if(reason)assert.equal(result.reason,reason,name);
 }
 return controls.map(([name])=>name);
}
try{
 const destination=join(scratch,'artifact');
 const manifest=await buildStudioRelease({root,destination,commit:sourceSha});
 assert.equal(manifest.modules.length,7);
 assert.deepEqual(manifest.modules.map(item=>item.name),studioReleaseModules());
 // Live mode performs no POST, including synthetic reference assertions.
 const sourceVerification=liveMode?null:await verifyStudioRelease(destination,sourceSha,root);

 // Load only the verified allowlist. Supplying an explicit manifest prevents
 // automatic module discovery from pulling in dormant private runtimes.
 const modules={};
 for(const item of manifest.modules){
  const bytes=await readFile(join(destination,item.name));
  assert.equal(bytes.length,item.bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
  modules[item.name]={type:'esm',contents:new TextDecoder('utf-8',{fatal:true}).decode(bytes)};
 }
 runtime=new Miniflare({
  host:'127.0.0.1',port:0,cf:false,enableDevRegistry:false,
  unsafeLocalExplorer:false,unsafeObservability:false,logRequests:false,
  workers:[{
   config:{
    name:'studio-public-release',compatibilityDate,compatibilityFlags:[],
    env:{},
    manifest:{mainModule:manifest.entrypoint,modulesRoot:destination,modules}
   },
   dev:{
    rootPath:destination,cacheAPI:false,unsafeRegisterWorker:false,
    outboundService:{type:'fetcher',handler:()=>{
     outboundAttempts++;
     return new Response('Outbound access denied by release acceptance',{status:502});
    }}
   }
  }]
 });
 await runtime.ready;
 assert.deepEqual(Object.keys(await runtime.getBindings()),[],'Public release must have no bindings');

 if(liveMode){
  const surfaces=[
   ...publicPaths.flatMap(path=>[['GET',path,200],['HEAD',path,200]]),
   ...['/github','/supabase','/github/client.js','/supabase/client.js','/api/capabilities','/github/api/status','/supabase/api/status'].map(path=>['GET',path,200]),
   ...privatePaths.map(path=>['GET',path,404])
  ];
  const results=[],deadline=performance.now()+120000;
  for(const [method,path,status] of surfaces){
   const remaining=Math.floor(deadline-performance.now());
   if(remaining<1)break;
   results.push({method,path,...await liveSample(path,method,status,Math.min(10000,remaining))});
  }
  const complete=results.length===surfaces.length,matched=results.filter(result=>result.ok).length;
  const passed=complete&&matched===surfaces.length&&outboundAttempts===0;
  console.log(JSON.stringify({
   status:passed?'PASS':'FAIL',mode:'live-read-only',sourceSha,origin,manifest,
   runtime:{miniflare:miniflareVersion,workerd:workerdVersion,compatibilityDate,bindings:[],outboundAttempts},
   expected:surfaces.length,checked:results.length,matched,complete,results,providerWrites:0,
   scope:'Public GET/HEAD parity with the exact local workerd artifact; private runtime and Account readiness remain separate'
  },null,2));
  if(!passed)process.exitCode=1;
 }else{
 let controlSample;

 async function request(path,method='GET',status=200){
  const response=await runtime.dispatchFetch(origin+path,{
   method,redirect:'manual',signal:AbortSignal.timeout(10000),
   headers:{Origin:origin,'Sec-Fetch-Site':'same-origin'}
  });
  assert.equal(response.status,status,method+' '+path);
  assert.equal(response.headers.get('cache-control'),'no-store',path);
  assert.equal(response.headers.get('x-content-type-options'),'nosniff',path);
  assert.equal(response.headers.get('set-cookie'),null,'No session may be created: '+path);
  assert.equal(response.headers.get('location'),null,'No external authorization redirect: '+path);
  checks.push({method,path,status:response.status});
  return response;
 }
 function csp(response,expected){
  const value=response.headers.get('content-security-policy');
  assert.ok(value,'Content-Security-Policy is required');
  assert.doesNotMatch(value,/'unsafe-inline'|'unsafe-eval'|\*/);
  const directives=new Map();
  for(const part of value.split(';')){
   const [name,...sources]=part.trim().split(/\s+/);
   if(!name)continue;
   assert.ok(!directives.has(name),'Duplicate CSP directive');
   directives.set(name,sources);
  }
  for(const [name,sources] of Object.entries(expected))assert.deepEqual(directives.get(name),sources,name);
 }
 const commonCsp={'default-src':["'none'"],'base-uri':["'none'"],'frame-ancestors':["'none'"]};
 for(const path of publicPaths){
  const get=await request(path);
  csp(get,{...commonCsp,'object-src':["'none'"],'form-action':["'none'"],'worker-src':["'none'"]});
  assert.equal(get.headers.get('x-frame-options'),'DENY');
  assert.equal(get.headers.get('referrer-policy'),'no-referrer');
  assert.equal(get.headers.get('cross-origin-opener-policy'),'same-origin');
  assert.equal(get.headers.get('permissions-policy'),'camera=(), microphone=(), geolocation=()');
  assert.equal(get.headers.get('x-robots-tag'),['/about','/sitemap.xml'].includes(path)?'index, follow':'noindex, nofollow');
  const body=await get.text();
  if(path==='/')controlSample={body,headers:new Headers(get.headers)};
  assert.ok(body.length>0&&body.length<=1024*1024,'Bounded public response: '+path);
  if(path==='/healthz')assert.deepEqual(JSON.parse(body),{status:'ok',mode:'studio'});
  const headResponse=await request(path,'HEAD');
  assert.equal(headResponse.headers.get('content-type'),get.headers.get('content-type'));
  assert.equal(headResponse.headers.get('content-security-policy'),get.headers.get('content-security-policy'));
  assert.equal(await headResponse.text(),'','HEAD must not return content: '+path);
 }
 // Integration landing pages remain usable while credentials and authorizations
 // stay unavailable. Their documented routes are GET-only.
 for(const path of ['/github','/supabase']){
  const response=await request(path);
  csp(response,{...commonCsp,'script-src':["'self'"],'style-src':["'self'"],'connect-src':["'self'"],'form-action':[path==='/supabase'?"'self'":"'none'"]});
  assert.match(response.headers.get('content-type'),/^text\/html/);
  assert.ok((await response.text()).length>0);
 }
 for(const path of ['/github/client.js','/supabase/client.js']){
  const response=await request(path);
  assert.match(response.headers.get('content-type'),/^text\/javascript/);
  assert.ok((await response.text()).length>0);
 }
 assert.deepEqual(await (await request('/api/capabilities')).json(),{cloud:true,git:false});
 assert.deepEqual(await (await request('/github/api/status')).json(),{configured:false,connected:false,installUrl:null});
 assert.deepEqual(await (await request('/supabase/api/status')).json(),{configured:false,connected:false});

 const disabled=[
  ['/api/git/connect','POST'],['/api/git/commit','POST'],
  ['/github/auth/start','GET'],['/github/callback?code=synthetic&state=synthetic','GET'],
  ['/github/api/repositories','GET'],['/github/api/files?installation=1&repository=1','GET'],
  ['/github/api/file?installation=1&repository=1&path=README.md','GET'],
  ['/github/api/disconnect','POST'],['/supabase/auth/start','POST'],
  ['/supabase/callback?code=synthetic&state=synthetic','GET'],['/supabase/disconnect','POST'],
  ['/github/marketplace/webhook','POST']
 ];
 for(const [path,method] of disabled){
  const response=await request(path,method,503);
  const body=await response.json();
  assert.ok(body&&typeof body==='object'&&!Array.isArray(body));
 }
 assert.deepEqual(await (await request('/github/marketplace/webhook','GET',405)).json(),{ok:false});

 for(const path of privatePaths){
  const response=await request(path,'GET',404);
  assert.match(response.headers.get('x-robots-tag'),/noindex/);
  assert.deepEqual(await response.json(),{message:'Not found.'});
 }
 const parityControls=await comparatorControls(controlSample);
 assert.equal(outboundAttempts,0,'No tested route may reach an upstream service');
 console.log(JSON.stringify({
  status:'PASS',sourceSha,manifest,sourceVerification,
  runtime:{miniflare:miniflareVersion,workerd:workerdVersion,compatibilityDate,
   bindings:[],cacheAPI:false,devRegistry:false,cfFetch:false,outboundAttempts},
  checks,parityControls,deployed:false,
  scope:'Exact seven public modules in local workerd; no provider, private backend, browser or production-readiness claim'
 },null,2));
 }
}finally{
 try{await runtime?.dispose();}
 finally{await rm(scratch,{recursive:true,force:true});}
}
