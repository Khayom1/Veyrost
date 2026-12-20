import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {AccountPilotSession,studioAccountBinding} from '../hosting/account-server-session.mjs';
import {studioPrivateBridge,startAccountPrivateBridge} from '../hosting/studio-authority/bridge.mjs';
import {fixtureKeys,freePort} from '../scripts/studio-authority-fixture.mjs';

// Isolated contract test only: actual Account verifier + serialized AccountPilotSession code. In-memory
// object backing and provider user/grant responses are fixtures; no OAuth issuance/hosted login is claimed.
test('verified TLS bridge uses original serialized Account receipt read, live provider and final session read',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-control-source-'));
 const fixtureAuth='https://abcdefghijklmnopqrst.supabase.co',issuer=fixtureAuth+'/auth/v1',clientId=randomUUID();
 const origin='https://studio.veyrost.com',subject=randomUUID(),proof=randomBytes(32).toString('hex'),handle=randomBytes(32).toString('hex');
 const tSec=Math.floor(Date.now()/1000)-5,mfaAt=tSec*1000,expiresAt=mfaAt+290000;
 const claims={sub:subject,aal:'aal2',exp:tSec+3600,session_id:randomUUID(),amr:[{method:'totp',timestamp:tSec}]};
 const fixtureToken='test.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.test';
 let permitted=true,dropAfterGrant=false,cached,requests=0,detach,account;
 const env={ACCOUNT_SERVER_PILOT:'true',ACCOUNT_TEST_AUTH_ORIGIN:fixtureAuth,ACCOUNT_TEST_PUBLISHABLE_KEY:'sb_publishable_fixture',
  ACCOUNT_TEST_SSO:'true',ACCOUNT_TEST_CLIENTS:JSON.stringify([{id:clientId,redirect:origin+'/auth/callback'}])};
 const map=new Map();
 env.ACCOUNT_SESSIONS={idFromName:n=>n,get(n){if(!map.has(n)){
  const values=new Map(),storage={get:k=>values.get(k),put:(k,v)=>values.set(k,v),deleteAll:()=>values.clear(),setAlarm:()=>{},transaction:f=>f(storage)};
  const obj=new AccountPilotSession({storage},env);
  map.set(n,{fetch:(url,opts)=>obj.fetch(new Request(url,opts))});
 }return map.get(n);}};
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  requests++;assert.equal(init.headers.get('Authorization'),'Bearer '+fixtureToken);
  assert.equal(init.headers.get('apikey'),env.ACCOUNT_TEST_PUBLISHABLE_KEY);
  if(url===issuer+'/user')return Response.json({id:subject,email:'private@example.invalid',email_confirmed_at:'fixture',is_anonymous:false,
   factors:[{factor_type:'totp',status:'verified',id:randomUUID()}]});
  assert.equal(url,issuer+'/user/oauth/grants');
  if(dropAfterGrant)await env.ACCOUNT_SESSIONS.get(handle).fetch('https://internal/delete',{method:'POST'});
  return Response.json(permitted?[{client:{id:clientId},scopes:['openid']}]:[]);
 });
 const write=(key,body)=>env.ACCOUNT_SESSIONS.get(key).fetch('https://internal/create',{method:'POST',body:JSON.stringify(body)});
 assert.equal((await write(handle,{userId:subject,accessToken:fixtureToken,expiresAt})).status,201);
 assert.equal((await write('studio:'+proof,{subject,clientId,mfaAt,expiresAt,handle})).status,201);
 try{
  const ports={accountPort:await freePort(),studioPort:await freePort()},keys=await fixtureKeys(dir);
  const reg={issuer,clientId,origin};
  account=await startAccountPrivateBridge(reg,{...ports,tls:keys.account,receiptAuthority:studioAccountBinding(env),
   readRegistration:async()=>({...reg,redirect:origin+'/auth/callback',scopes:['openid'],active:true}),eligible:async()=>true,healthy:async()=>true});
  const studio=studioPrivateBridge(reg,{...ports,tls:keys.studio});
  const gate=Promise.withResolvers(),entered=Promise.withResolvers();let ack=false;
  detach=await studio.attach({async revoke(req){
   assert.deepEqual(await req.json(),{clientId,subject});entered.resolve();await gate.promise;ack=true;return new Response(null,{status:204});
  }});
  const check=(id=subject)=>studio.verify(new Request('https://internal/studio/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId,subject:id,proof})}));
  const begin=await check();assert.equal(begin.status,200);
  cached=await begin.json();assert.deepEqual(cached,{subject,clientId,mfaAt,expiresAt});
  assert.equal(requests,2);
  assert.equal((await check(randomUUID())).status,403);assert.equal(requests,2,'Foreign receipt cannot reach the provider');
  permitted=false;assert.equal((await check()).status,403);assert.equal(requests,4,'No positive permission caching');
  permitted=true;dropAfterGrant=true;assert.equal((await check()).status,403);assert.equal(requests,6,'Account must reread after the provider check');
  assert.equal((await check()).status,403);assert.equal(requests,6,'Missing current session denied before provider');
  const revocation=account.revocation.fetch('https://internal/revoke',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({clientId,subject})});let done=false;void revocation.then(()=>{done=true});
  await entered.promise;try{await new Promise(r=>setTimeout(r,15));assert.equal(done,false);assert.equal(ack,false);}finally{gate.resolve();}
  assert.equal((await revocation).status,204);assert.equal(ack,true);
 }finally{await detach?.();await account?.stop();await rm(dir,{recursive:true,force:true});}
});
