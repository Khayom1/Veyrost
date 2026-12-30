import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {studioAccountBinding} from '../hosting/account-server-session.mjs';
import {studioPrivateBridge,startAccountPrivateBridge} from '../hosting/studio-authority/bridge.mjs';
import {controlClient} from '../hosting/studio-authority/transport.mjs';
import {fixtureKeys,freePort} from '../scripts/studio-authority-fixture.mjs';

test('private loopback PKI, typed Account receipt + reverse ack, no implicit identity grant',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-authority-qa-'));
 let stop,detach;try{
  const keys=await fixtureKeys(dir),accountPort=await freePort(),studioPort=await freePort();
  const reg={clientId:randomUUID(),issuer:'https://identity.example.invalid/auth/v1',origin:'https://studio.veyrost.com'};
  const pair={issuer:reg.issuer,clientId:reg.clientId};
  const subject=randomUUID(),proof=randomBytes(32).toString('hex'),mfaAt=Date.now()-1200;
  const note={subject,clientId:reg.clientId,mfaAt,expiresAt:mfaAt+240000};
  const envelope=(body,headers={})=>new Request('https://internal/studio/verify',{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json',...headers}});
  let accountLive=true,eligible=true,registered=true,revocations=[],checks=0,rcpt;
  const start=async()=>{const b=await startAccountPrivateBridge(reg,{accountPort,studioPort,tls:keys.account,healthy:async()=>accountLive,
   readRegistration:async()=>({issuer:reg.issuer,clientId:reg.clientId,redirect:reg.origin+'/auth/callback',scopes:['openid'],active:registered}),
   eligible:async v=>eligible&&v.subject===subject,receiptAuthority:{async fetch(r){checks++;return rcpt.fetch(r);}}});stop=b.stop;return b;};
  const consumer=()=>studioPrivateBridge(reg,{accountPort,studioPort,tls:keys.studio});
  const reverse={async revoke(r){assert.equal(r.url,'https://internal/revoke');assert.equal(r.headers.get('cookie'),null);
   revocations.push(await r.json());return new Response(null,{status:204});}};
  const req=()=>envelope({subject,clientId:reg.clientId,proof});let account=await start(),studio=consumer();
  const options={get signal(){return AbortSignal.timeout(3000);}};
  const revoke=s=>account.revocation.fetch('https://internal/revoke',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId:reg.clientId,subject:s})});
  await t.test('readiness proves a round trip on both distinct channels',async()=>{
   assert.equal(await studio.readyToServe(options),true);assert.equal(await studio.ready(options),false);
   assert.equal((await revoke(subject)).status,503);detach=await studio.attach(reverse);
   assert.equal(await studio.ready(options),true);accountLive=false;assert.equal(await studio.ready(options),false);accountLive=true;
  });
  await t.test('real unconfigured Account refuses; no test or bearer fallback',async()=>{
   rcpt=studioAccountBinding({});assert.equal((await studio.verify(req())).status,403);
   const n=checks;assert.equal((await studio.verify(envelope({subject,clientId:reg.clientId,proof},{cookie:'irrelevant'}))).status,403);
   assert.equal((await studio.verify(envelope({subject,clientId:randomUUID(),proof}))).status,403);
   assert.equal(checks,n);
  });
  await t.test('positive synthetic receipt is narrow, live every call and scoped separately from eligibility',async()=>{
   let live=true;
   rcpt={async fetch(r){assert.equal(r.url,'https://internal/studio/verify');assert.equal(r.headers.get('authorization'),null);
    assert.deepEqual(await r.json(),{subject,clientId:reg.clientId,proof});
    return live?Response.json(note):new Response(null,{status:403});}};
   assert.deepEqual(await (await studio.verify(req())).json(),note);let n=checks;
   live=false;assert.equal((await studio.verify(req())).status,403);assert.equal(checks,n+1);
   assert.equal(await studio.workspaceEligibility({...pair,subject}),true);eligible=false;assert.equal(await studio.workspaceEligibility({...pair,subject}),false);
   registered=false;assert.equal(await studio.readyToServe(options),false);assert.equal(await studio.ready(options),false);
   assert.equal((await studio.verify(req())).status,403);assert.equal(checks,n+1);registered=true;
  });
  await t.test('reverse revocation acknowledges only actual completion and still works after client retired',async()=>{
   registered=false;assert.equal((await revoke(subject)).status,204);assert.deepEqual(revocations,[{clientId:reg.clientId,subject}]);registered=true;
   assert.equal((await revoke('not-valid')).status,403);assert.equal(revocations.length,1);
  });
  await t.test('wrong role signed by same CA and wrong trust store denied; unrecognized operation refused',async()=>{
   const other=controlClient('account',accountPort,keys.other),wrongTrust=controlClient('account',accountPort,{...keys.studio,ca:keys.other.cert});
   await assert.rejects(other('registration',pair));await assert.rejects(wrongTrust('registration',pair));
   await assert.rejects(other('arbitrary',pair));await assert.rejects(controlClient('studio',studioPort,keys.studio)('revoke',{...pair,subject}));
   assert.deepEqual(revocations,[{subject,clientId:reg.clientId}]);
  });
  await t.test('no forwarded identities; limited fixed budget and unknown scopes refused',()=>{
   const first=new Request(reg.origin+'/auth/start'),withHeader=new Request(first,{headers:{'x-forwarded-for':'irrelevant'}});
   const identity=studio.requestIdentity(first);assert.equal(studio.requestIdentity(withHeader),identity);
   assert.equal(studio.admit(first,'arbitrary'),false);assert.equal(studio.admit(first,'auth'),true);
   assert.equal(studio.consume({bucket:'studio-auth',identity:'irrelevant'}),false);
   assert.equal(Array.from({length:25},()=>studio.consume({bucket:'studio-auth',identity})).filter(Boolean).length,24);
  });
  await t.test('clean cold restart revalidates both identities and outage fails closed',async()=>{
   await detach();detach=null;assert.equal(await studio.ready(options),false);assert.equal((await revoke(subject)).status,503);
   await stop();stop=null;studio=consumer();assert.equal(await studio.readyToServe(options),false);
   account=await start();assert.equal(await studio.readyToServe(options),true);detach=await studio.attach(reverse);assert.equal(await studio.ready(options),true);
   await stop();stop=null;assert.equal(await studio.ready(options),false);assert.equal((await studio.verify(req())).status,403);
  });
 }finally{await detach?.();await stop?.();await rm(dir,{recursive:true,force:true});}
});
