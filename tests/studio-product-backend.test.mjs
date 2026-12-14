import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudioProductBackend} from '../studio/product-backend.mjs';
const origin='https://studio.veyrost.com',gitOrigin='https://git.fixture.invalid';
const pool=user=>({options:{user,database:'veyrost_studio',max:2,connectionTimeoutMillis:5000,query_timeout:6500,
 ssl:{rejectUnauthorized:true,ca:'Synthetic unit CA; never connected'}},connect(){throw Error('Unexpected database checkout');}});
function options(){
 const revocation=Object.freeze({privateBinding:true}),auth=[];
 return {enabled:true,isolatedGit:true,gitOrigin,collaborationPool:pool('studio_collab_runtime_backend'),nativePool:pool('studio_git_runtime_backend'),
  publicProfiles:false,admit:async()=>true,gitAdmit:async()=>false,
  gateway:{revocation,verifyBrowserSession:async()=>null,verifyLiveSession:async()=>false,
   auth:async request=>{auth.push(new URL(request.url).pathname);return new Response(null,{status:204});}},auth};
}
test('composition is disabled by default and rejects shared, overprivileged, unbounded or unverified pools',async()=>{
 const disabled=createStudioProductBackend();
 for(const path of ['/','/api/collaboration','/git-collaboration','/api/profile','/auth/start'])
  assert.equal((await disabled.fetch(new Request(origin+path))).status,503);
 assert.equal((await disabled.gitFetch(new Request(gitOrigin+'/git/anything'))).status,503);
 for(const mutate of [
  o=>{o.collaborationPool=o.nativePool;},
  o=>{o.collaborationPool.options.user='postgres';},
  o=>{o.collaborationPool.options.max=3;},
  o=>{o.nativePool.options.connectionTimeoutMillis=0;},
  o=>{o.nativePool.options.query_timeout=10000;},
  o=>{o.nativePool.options.ssl.rejectUnauthorized=false;},
  o=>{o.isolatedGit=false;},
  o=>{o.gitOrigin=origin;},
  o=>{o.publicProfiles='true';},
  o=>{delete o.gateway.revocation;}
 ]){
  const o=options();mutate(o);assert.throws(()=>createStudioProductBackend(o));
 }
});
test('exact router preserves Account auth and keeps revocation, SQL and Git wire origins private',async()=>{
 const o=options(),app=createStudioProductBackend(o);
 assert.equal(app.revocation,o.gateway.revocation);
 assert.equal((await app.fetch(new Request(origin+'/auth/callback?code=synthetic'))).status,204);
 assert.deepEqual(o.auth,['/auth/callback']);
 for(const path of ['/revocation','/auth/revocation','/internal/studio/verify','/api/native-git/extra','/sql',
  '/git/12345678-1234-1234-1234-123456789abc.git/info/refs?service=git-upload-pack','/developers-extra',
  '/%61uth/callback','/api/%64evelopers']){
  assert.equal((await app.fetch(new Request(origin+path))).status,404,path);
 }
 assert.equal((await app.fetch(new Request('https://account.veyrost.com/organizations'))).status,404);
 assert.equal((await app.gitFetch(new Request(origin+'/api/native-git'))).status,404);
 const alias=await app.fetch(new Request(origin+'/repositories'));assert.equal(alias.status,303);
 assert.equal(alias.headers.get('location'),origin+'/git-repositories');
 assert.equal((await app.fetch(new Request(origin+'/developers'))).status,503);
 assert.equal((await app.fetch(new Request(origin+'/api/developers?query=&after='))).status,503);
 const request=new Request(origin+'/api/native-git',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{"action":"list"}'});
 assert.equal((await app.fetch(request)).status,401);
 const html=await (await app.fetch(new Request(origin+'/'))).text();
 assert.equal(html.includes('href="/developers"'),false);
 assert.ok(html.includes('href="/discussions"'));assert.ok(html.includes('href="/git-workspace"'));
 assert.match((await app.fetch(new Request(origin+'/'))).headers.get('content-security-policy'),/script-src 'self'/);
});
test('one composed instance bounds total control admissions and Git separately; stop prevents new admissions while drain remains visible',async()=>{
 const o=options();let release,releaseGit,entered=0,gitEntered=0;
 const gate=new Promise(resolve=>{release=resolve}),gitGate=new Promise(resolve=>{releaseGit=resolve});
 o.gateway.auth=async()=>{entered++;await gate;return new Response(null,{status:204});};
 o.gitAdmit=async()=>{gitEntered++;await gitGate;return false;};
 const app=createStudioProductBackend(o);
 const requests=Array.from({length:4},()=>app.fetch(new Request(origin+'/auth/start',{method:'POST'})));
 await Promise.resolve();assert.equal(entered,4);assert.equal(app.activeRequests,4);
 assert.equal((await app.fetch(new Request(origin+'/auth/start',{method:'POST'}))).status,503);
 const gitRequest=()=>new Request(gitOrigin+'/git/12345678-1234-1234-1234-123456789abc.git/info/refs?service=git-upload-pack');
 const gitRequests=[app.gitFetch(gitRequest()),app.gitFetch(gitRequest())];
 await Promise.resolve();assert.equal(gitEntered,2);assert.equal(app.activeRequests,6);
 assert.equal((await app.gitFetch(gitRequest())).status,503);
 app.stop();
 assert.equal((await app.fetch(new Request(origin+'/auth/logout',{method:'POST'}))).status,503);
 assert.equal((await app.gitFetch(gitRequest())).status,503);
 release();releaseGit();
 assert.deepEqual((await Promise.all(requests)).map(r=>r.status),[204,204,204,204]);
 assert.deepEqual((await Promise.all(gitRequests)).map(r=>r.status),[429,429]);
 assert.equal(app.activeRequests,0);
});

test('a stalled host admission has a finite deadline and cannot retain a Git ingress slot',async()=>{
 const o=options();o.gitAdmit=async()=>new Promise(()=>{});
 const app=createStudioProductBackend(o),began=performance.now();
 const response=await app.gitFetch(new Request(gitOrigin+'/git/12345678-1234-1234-1234-123456789abc.git/info/refs?service=git-upload-pack'));
 assert.equal(response.status,503);assert.ok(performance.now()-began<5500);
 assert.equal(app.activeRequests,0);app.stop();
});
