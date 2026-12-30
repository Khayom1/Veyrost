import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {randomUUID,randomBytes} from 'node:crypto';
import guest from '../studio/ide-worker.mjs';
import {createStudioPrivateEdge} from '../studio/team-fixed-edge.mjs';
import {createStudioTeamRuntime} from '../studio/team-runtime.mjs';
import {createStudioTeamHttpsServer} from '../studio/team-https-ingress.mjs';
import {createStudioNodeEdgeBinding} from '../scripts/studio-node-edge-binding.mjs';
import {fixtureKeys} from '../scripts/studio-authority-fixture.mjs';
import {names} from '../hosting/studio-authority/transport.mjs';

const root='https://studio.veyrost.com',issuerOrigin='https://fixture-auth.example.invalid',workspace='/workspace-start';
const live=randomBytes(32).toString('base64url'),flow=randomBytes(32).toString('base64url');
const session='__Host-studio-session='+live,continuation='__Host-studio-flow='+flow;
const set=(pair,age)=>pair+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const request=(path,init)=>new Request(root+path,init);

test('default off is the actual guest runtime; no capability or issuer is required',async()=>{
 const noUse=()=>assert.fail('disabled edge touched a capability');
 const off=createStudioPrivateEdge({guest,binding:{fetch:noUse,ready:noUse}});
 assert.equal(off,guest);
 const lazy={guest,enabled:false,get binding(){return noUse();},get issuerOrigin(){return noUse();},get deadlineMs(){return noUse();},get personal(){return noUse();}};
 assert.equal(createStudioPrivateEdge(lazy),guest,'Disabled default does not even read private configuration');
 for(const path of ['/',workspace,'/readyz','/internal/revoke']){
  const before=await guest.fetch(request(path)),after=await off.fetch(request(path));
  assert.equal(after.status,before.status);assert.deepEqual([...after.headers],[...before.headers]);assert.equal(await after.text(),await before.text());
 }
});

test('canonical guest and private product paths through real certificate-verified Node HTTPS and separate health socket',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-edge-qa-'));let app,monitor;
 try{
  const seen=[],probes=[];let healthy=true,redirect=issuerOrigin+'/auth/v1/oauth/authorize?response_type=code',extraCookie=false;
  const {studio:certificate,other}=await fixtureKeys(dir);
  const current={ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now()-1000,expiresAt:Date.now()+120000};
  // Real private app and HTTPS ingress. Authentication identities are synthetic here; the hosted
  // isolated Account/mTLS fixture qualifies actual provider auth separately.
  const runtime=createStudioTeamRuntime({enabled:true,admit:()=>true,pool:{
   connect:()=>assert.fail('Unexpected DB operation in edge-only test'),options:{user:'studio_collab_runtime_backend',database:'veyrost_studio',max:2,connectionTimeoutMillis:4000,query_timeout:6000,ssl:{ca:certificate.ca,rejectUnauthorized:true}}},
   gateway:{authorizationOrigin:issuerOrigin,revocation:{},verifyBrowserSession:k=>k===session?current:null,verifyLiveSession:()=>false,
    async auth(req){
     if(req.method==='POST')assert.equal(req.headers.get('origin'),root);
     if(req.url===root+'/auth/start')return new Response(null,{status:303,headers:{Location:redirect,'Set-Cookie':set(continuation,300)}});
     if(req.url.startsWith(root+'/auth/callback?')){
      assert.equal(req.headers.get('cookie'),continuation+'; '+session);
      const h=new Headers({Location:root+'/repositories','X-Upstream-Internal':'not public'});
      h.append('Set-Cookie',set(session,240));h.append('Set-Cookie',set('__Host-studio-flow=',0));
      if(extraCookie)h.append('Set-Cookie','fixture-unrelated=x; Secure');
      return new Response(null,{status:303,headers:h});
     }
     return new Response(null,{status:204,headers:{'Set-Cookie':set('__Host-studio-session=',0)}});
    }}});
  app=createStudioTeamHttpsServer({tls:certificate,runtime:{
   fetch(r){seen.push({url:r.url,method:r.method,headers:Object.fromEntries(r.headers)});return runtime.fetch(r);},stop:()=>runtime.stop()
  }});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  monitor=createServer((r,s)=>{
   probes.push({path:r.url,method:r.method,headers:r.headers});
   s.writeHead(healthy?204:503,{'Content-Length':'0'}).end();
  });
  monitor.listen(0,'127.0.0.1');await once(monitor,'listening');
  const config={appPort:app.server.address().port,healthPort:monitor.address().port,ca:certificate.ca,serverName:names.studio};
  const binding=createStudioNodeEdgeBinding(config);
  const edge=createStudioPrivateEdge({enabled:true,guest,binding,issuerOrigin});
  const get=(path,headers)=>edge.fetch(request(path,{headers}));
  await t.test('enabled edge leaves byte-for-byte guest, assets and nonproduct routes untouched',async()=>{
   for(const path of ['/','/studio.css','/studio.js','/boot.js','/about','/healthz','/livez','/readyz','/internal/revoke','/api/native-git','/personal-projects']){
    const before=await guest.fetch(request(path)),after=await get(path);
    assert.equal(after.status,before.status,path);assert.deepEqual([...after.headers],[...before.headers],path);assert.equal(await after.text(),await before.text(),path);
   }
   assert.equal(seen.length,0);assert.equal(probes.length,0);
  });
  await t.test('private workspace session works; unrelated credentials and claimed identities do not cross',async()=>{
   assert.equal((await get(workspace)).status,401);
   const res=await get(workspace,{Cookie:'__Host-veyrost-account=unrelated; analytics=unrelated; '+session+'; '+continuation,
    'X-Forwarded-For':'127.0.0.9','X-User-Id':'untrusted','X-Authority':'untrusted','CF-Connecting-IP':'127.0.0.9','X-Forwarded-Host':'untrusted'});
   assert.equal(res.status,200);assert.match(await res.text(),/name="studio-onboarding"/);
   assert.deepEqual(seen.at(-1),{url:root+workspace,method:'GET',headers:{cookie:session}});
   assert.equal(res.headers.get('cache-control'),'private, no-store');
   assert.equal(probes.at(-1).method,'GET');assert.equal(probes.at(-1).path,'/readyz');
   assert.deepEqual(Object.keys(probes.at(-1).headers).sort(),['connection','host']);
   const n=seen.length,m=probes.length;
   for(const init of [{headers:{Cookie:session+'; '+session}},{headers:{Authorization:'unapproved',Cookie:session}},
    {method:'POST',headers:{Cookie:session},body:'ignored'}])assert.ok((await edge.fetch(request(workspace,init))).status>=400);
   assert.equal(seen.length,n);assert.equal(probes.length,m);
  });
  await t.test('only the opted-in personal HTML and API receive the Studio session, not static assets',async()=>{
   const path='/personal-projects',headers={Cookie:continuation+'; __Host-veyrost-account=unrelated; '+session};
   const before=seen.length,probesBefore=probes.length;
   await get(path,headers);assert.equal(seen.length,before);assert.equal(probes.length,probesBefore,'default personal gate has no private ingress');
   const opted=createStudioPrivateEdge({enabled:true,guest,issuerOrigin,personal:true,binding:createStudioNodeEdgeBinding({...config,personal:true})});
   for(const suffix of ['', '.js', '.css']){
    await opted.fetch(request(path+suffix,{headers}));
    assert.equal(seen.at(-1).url,root+path+suffix);
    assert.deepEqual(seen.at(-1).headers,suffix?{}:{cookie:session});
   }
   const api='/api/personal-projects';
   await opted.fetch(request(api,{method:'POST',headers:{...headers,origin:root,'content-type':'application/json'},body:'{"action":"list"}'}));
   assert.equal(seen.at(-1).url,root+api);assert.equal(seen.at(-1).headers.cookie,session);
   const n=seen.length;const res=await opted.fetch(request(path,{headers:{cookie:session+'; '+session}}));
   assert.equal(res.status,400);assert.equal(seen.length,n,'duplicate session not forwarded');
  });
  await t.test('preserves POST Origin, callback query and separate host-only cookies; never follows redirects',async()=>{
   const start=()=>edge.fetch(request('/auth/start',{method:'POST',headers:{Origin:root,Cookie:session}}));
   const callback=()=>get('/auth/callback?code=example&state=example',{Cookie:continuation+'; __Host-veyrost-account=unrelated; '+session,'Sec-Fetch-Site':'cross-site'});
   let r=await start();assert.equal(r.status,303);assert.equal(r.headers.get('location'),redirect);
   assert.deepEqual(r.headers.getSetCookie(),[set(continuation,300)]);
   assert.equal(seen.at(-1).headers.origin,root);assert.ok(!seen.at(-1).headers.cookie);
   r=await callback();assert.equal(r.status,303);assert.equal(r.headers.get('location'),root+'/repositories');
   assert.deepEqual(r.headers.getSetCookie(),[set(session,240),set('__Host-studio-flow=',0)]);
   assert.equal(r.headers.get('x-upstream-internal'),null);
   assert.equal(seen.at(-1).url,root+'/auth/callback?code=example&state=example');
   assert.equal((await get('/repositories')).headers.get('location'),root+workspace);
   redirect='https://unexpected.example.invalid/auth/v1/oauth/authorize';r=await start();assert.equal(r.status,503);assert.deepEqual(r.headers.getSetCookie(),[]);
   extraCookie=true;r=await callback();assert.equal(r.status,503);assert.deepEqual(r.headers.getSetCookie(),[]);
  });
  await t.test('hold protected route on health failure or wrong transport trust without affecting guest',async()=>{
   const n=seen.length,m=probes.length;healthy=false;assert.equal((await get(workspace,{Cookie:session})).status,503);
   assert.equal(seen.length,n);assert.equal(probes.length,m+1);assert.equal((await get('/')).status,200);healthy=true;
   for(const c of [{ca:other.cert},{serverName:names.account}]){
    const w=createStudioPrivateEdge({enabled:true,guest,issuerOrigin,binding:createStudioNodeEdgeBinding({...config,...c})});
    const r=await w.fetch(request(workspace,{headers:{Cookie:session}}));assert.equal(r.status,503);assert.equal(await r.text(),'');
   }
   assert.equal(seen.length,n);
   await assert.rejects(binding.fetch(request('/internal/revoke')));await assert.rejects(binding.fetch(request('/readyz')));
  });
 }finally{
  if(app){app.drain();app.server.closeAllConnections();await new Promise(resolve=>app.server.close(resolve));}
  if(monitor){monitor.closeAllConnections();await new Promise(resolve=>monitor.close(resolve));}
  await rm(dir,{recursive:true,force:true});
 }
});

test('one absolute edge deadline, including uncooperative binding and unexpected streamed body',async()=>{
 const deadlineMs=50,entered=Promise.withResolvers(),late=Promise.withResolvers();
 const withBudget=binding=>createStudioPrivateEdge({enabled:true,guest,binding,issuerOrigin,deadlineMs});
 let privateCalls=0;
 const pending=withBudget({ready:()=>{entered.resolve();return late.promise;},fetch:()=>{privateCalls++;return new Response('not allowed');}});
 // Keep local Node alive while exercising an unref'd AbortSignal timeout.
 let timeout;const wall=new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Private edge did not return within test bound')),1500);});
 try{
  const blocked=pending.fetch(request(workspace));
  await entered.promise;assert.equal((await pending.fetch(request('/'))).status,200);
  assert.equal((await Promise.race([blocked,wall])).status,503);
  late.resolve(true);await new Promise(r=>setImmediate(r));assert.equal(privateCalls,0,'Late readiness cannot start a private request');
  const gates=[];let mode='stall';
  const warm=withBudget({ready:async()=>true,fetch:()=>{
   if(mode!=='stall')return new Response('ready');const slot=Promise.withResolvers();gates.push(slot);return slot.promise;
  }});
  const eight=await Promise.race([Promise.all(Array.from({length:8},()=>warm.fetch(request(workspace)))),wall]);
  assert.ok(eight.every(r=>r.status===503));assert.equal(gates.length,8);
  assert.equal((await warm.fetch(request(workspace))).status,503);assert.equal(gates.length,8,'Timed-out code kept its bounded pending slots');
  for(const gate of gates)gate.resolve(new Response('late'));
  mode='ready';await new Promise(r=>setImmediate(r));assert.equal((await warm.fetch(request(workspace))).status,200);
  let cancelled=false;
  const stream=withBudget({ready:async()=>true,fetch:async()=>new Response(new ReadableStream({cancel(){cancelled=true;}}))});
  assert.equal((await Promise.race([stream.fetch(request(workspace)),wall])).status,503);
  await new Promise(r=>setImmediate(r));assert.equal(cancelled,true);
 }finally{clearTimeout(timeout);}
});
