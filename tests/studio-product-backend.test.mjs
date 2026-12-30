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
  o=>{o.publicGit='true';},
  o=>{o.gitImport='true';},
  o=>{o.publicGit=true;},
  o=>{o.publicGit=true;o.publicGitPool=o.nativePool;},
  o=>{o.publicGit=true;o.publicGitPool=o.collaborationPool;},
  o=>{o.publicGit=true;o.publicGitPool=pool('postgres');},
  o=>{o.publicGit=true;o.publicGitPool=pool('studio_git_public_reader_backend');o.publicGitPool.options.ssl.rejectUnauthorized=false;},
  o=>{delete o.gateway.revocation;},
  o=>{o.gateway.admissionScope='workspace';}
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
 assert.ok(html.includes('href="/git-editor"'));assert.ok(html.includes('href="/inbox"'));assert.ok(html.includes('href="/git-publication"'));
 assert.equal(html.includes('href="/public-repositories"'),false);
 assert.equal(html.includes('href="/git-import"'),false);
 for(const path of ['/git-import','/native-import.js','/native-import.css','/api/native-import'])
  assert.equal((await app.fetch(new Request(origin+path))).status,503);
 for(const path of ['/public-repositories','/api/public-git?query=&after='])
  assert.equal((await app.fetch(new Request(origin+path))).status,503);
 for(const [path,action]of [['/api/native-draft','list'],['/api/inbox','organizations'],['/api/git-publication','list']]){
  const req=new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action})});
  assert.equal((await app.fetch(req)).status,401,path);
 }
 assert.equal((await app.gitFetch(new Request(gitOrigin+'/public/synthetic/fixture.git/info/refs?service=git-upload-pack'))).status,503);
 assert.match((await app.fetch(new Request(origin+'/'))).headers.get('content-security-policy'),/script-src 'self'/);
});
test('one composed instance bounds total control admissions and Git separately; stop prevents new admissions while drain remains visible',async()=>{
 const o=options();let release,releaseGit,entered=0,gitEntered=0;
 const gate=new Promise(resolve=>{release=resolve}),gitGate=new Promise(resolve=>{releaseGit=resolve});
 o.gateway.auth=async()=>{entered++;await gate;return new Response(null,{status:204});};
 o.gitAdmit=async()=>{gitEntered++;await gitGate;return false;};
 const app=createStudioProductBackend(o);
 const requests=Array.from({length:4},()=>app.fetch(new Request(origin+'/auth/start',{method:'POST'})));
 await new Promise(setImmediate);assert.equal(entered,4);assert.equal(app.activeRequests,4);
 assert.equal((await app.fetch(new Request(origin+'/auth/start',{method:'POST'}))).status,503);
 const gitRequest=()=>new Request(gitOrigin+'/git/12345678-1234-1234-1234-123456789abc.git/info/refs?service=git-upload-pack');
 const gitRequests=[app.gitFetch(gitRequest()),app.gitFetch(gitRequest())];
 await new Promise(setImmediate);assert.equal(gitEntered,2);assert.equal(app.activeRequests,6);
 assert.equal((await app.gitFetch(gitRequest())).status,503);
 app.stop();
 assert.equal((await app.fetch(new Request(origin+'/auth/logout',{method:'POST'}))).status,503);
 assert.equal((await app.gitFetch(gitRequest())).status,503);
 release();releaseGit();
 assert.deepEqual((await Promise.all(requests)).map(r=>r.status),[204,204,204,204]);
 assert.deepEqual((await Promise.all(gitRequests)).map(r=>r.status),[429,429]);
 assert.equal(app.activeRequests,0);
});

test('a stalled host admission has a finite response deadline and remains visible until real settlement',async()=>{
 const o=options();let release;
 o.gitAdmit=()=>new Promise(resolve=>{release=resolve;});
 const app=createStudioProductBackend(o),began=performance.now();
 const response=await app.gitFetch(new Request(gitOrigin+'/git/12345678-1234-1234-1234-123456789abc.git/info/refs?service=git-upload-pack'));
 assert.equal(response.status,503);assert.ok(performance.now()-began<5500);
 assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,1);
 app.stop();release(false);await new Promise(setImmediate);
 assert.equal(app.pendingHostWork,0);
});

test('auth uses trusted admission and bounded underlying work even after response timeouts',async()=>{
 const o=options(),releases=[];let calls=0,admissionScope;
 o.admit=async(_request,scope)=>{admissionScope=scope;return true;};
 o.gateway.auth=()=>{calls++;return new Promise(resolve=>{releases.push(()=>resolve(new Response(null,{status:204})));});};
 const app=createStudioProductBackend(o),request=()=>new Request(origin+'/auth/start',{method:'POST'});
 const began=performance.now();
 const first=await Promise.all(Array.from({length:4},()=>app.fetch(request())));
 assert.deepEqual(first.map(r=>r.status),[503,503,503,503]);assert.equal(admissionScope,'auth');
 assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,4);assert.equal(calls,4);
 const second=await Promise.all([app.fetch(request()),app.fetch(request())]);
 assert.deepEqual(second.map(r=>r.status),[503,503]);
 assert.equal(app.pendingHostWork,6);assert.equal(calls,6);
 for(let i=0;i<12;i++)assert.equal((await app.fetch(request())).status,503);
 assert.equal(calls,6);assert.ok(performance.now()-began<10000);
 app.stop();assert.equal((await app.fetch(request())).status,503);
 for(const release of releases)release();
 await new Promise(setImmediate);
 assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
 for(const invalid of [false,'true',1,{},null]){
  const denied=options();denied.admit=async()=>invalid;
  assert.equal((await createStudioProductBackend(denied).fetch(request())).status,429);
  assert.deepEqual(denied.auth,[]);
 }
});

test('public Git is independent of public profiles and requires its own function-only pool and Git namespace',async()=>{
 const o=options();o.publicGit=true;o.publicGitPool=pool('studio_git_public_reader_backend');
 const app=createStudioProductBackend(o);
 const html=await(await app.fetch(new Request(origin+'/'))).text();
 assert.ok(html.includes('href="/public-repositories"'));assert.equal(html.includes('href="/developers"'),false);
 assert.equal((await app.fetch(new Request(origin+'/public-repositories'))).status,200);
 assert.equal((await app.fetch(new Request(origin+'/developers'))).status,503);
 assert.equal((await app.fetch(new Request(origin+'/public/synthetic/fixture.git/info/refs?service=git-upload-pack'))).status,404);
 assert.equal((await app.gitFetch(new Request(gitOrigin+'/public/synthetic/fixture.git/info/refs?service=git-upload-pack',{headers:{cookie:'forbidden=1'}}))).status,404);
 app.stop();
 for(const path of ['/git-editor','/inbox','/git-publication','/public-repositories'])
  assert.equal((await app.fetch(new Request(origin+path))).status,503);
 assert.equal((await app.gitFetch(new Request(gitOrigin+'/public/synthetic/fixture.git/info/refs?service=git-upload-pack'))).status,503);
 assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
});

test('native bundle import has a separate default-off exact binary route and shares verified private identity',async()=>{
 const o=options();o.gitImport=true;const app=createStudioProductBackend(o);
 const html=await(await app.fetch(new Request(origin+'/'))).text();
 assert.ok(html.includes('href="/git-import"'));assert.equal(html.includes('href="/public-repositories"'),false);
 assert.equal((await app.fetch(new Request(origin+'/git-import'))).status,200);
 const data=Buffer.from(JSON.stringify({action:'list'})),prefix=Buffer.alloc(4);prefix.writeUInt32BE(data.length);
 const request=new Request(origin+'/api/native-import',{method:'POST',
  headers:{Origin:origin,'Content-Type':'application/vnd.veyrost.git-import'},body:Buffer.concat([prefix,data])});
 assert.equal((await app.fetch(request)).status,401);
 for(const path of ['/api/native-import/extra','/git-import/extra'])
  assert.equal((await app.fetch(new Request(origin+path))).status,404);
 app.stop();assert.equal((await app.fetch(new Request(origin+'/git-import'))).status,503);
 assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
});
