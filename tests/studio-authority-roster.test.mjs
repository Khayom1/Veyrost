import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rename,chmod,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {startReviewedWorkspaceConnector} from '../hosting/studio-authority/roster-bridge.mjs';
import {studioPrivateBridge} from '../hosting/studio-authority/bridge.mjs';
import {fixtureKeys,freePort} from '../scripts/studio-authority-fixture.mjs';

test('private connector: only independently registered, currently rostered actors qualify; withdrawal never blocks reverse invalidation',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-reviewed-connector-'));
 let account,detach;
 try{
  const control=join(dir,'roster');await mkdir(control,{mode:0o700});const manifestPath=join(control,'workspace-pilot-review.json');
  const reg={origin:'https://studio.veyrost.com',issuer:'https://issuer.example.invalid/auth/v1',clientId:randomUUID()};
  const a=randomUUID(),b=randomUUID(),ctx=subject=>({issuer:reg.issuer,clientId:reg.clientId,subject});
  const write=async(revision,subjects,reviewedAt=Date.now()-1000)=>{
   const expiresAt=reviewedAt+600000;
   const body={version:1,mode:'reviewed-workspace-pilot',issuer:reg.issuer,clientId:reg.clientId,reviewedAt,expiresAt,revision,subjects};
   const tmp=join(control,'incoming');await writeFile(tmp,JSON.stringify(body),{mode:0o600});await rename(tmp,manifestPath);
  };
  const keys=await fixtureKeys(dir),accountPort=await freePort(),studioPort=await freePort();
  const anchorTime=Date.now()-4000;
  await write(4,[a],anchorTime);
  const anchor=createHash('sha256').update(await readFile(manifestPath)).digest('hex');await rm(manifestPath);
  let registered=true,authorityCalls=0,revokeCalls=0;
  const options={accountPort,studioPort,tls:keys.account,roster:{enabled:true,manifestPath,cap:2,minimumRevision:4,minimumReviewSha256:anchor},
   readRegistration:async()=>({...reg,redirect:reg.origin+'/auth/callback',scopes:['openid'],active:registered}),
   healthy:async()=>true,receiptAuthority:{async fetch(){authorityCalls++;return new Response(null,{status:403});}}};
  await assert.rejects(startReviewedWorkspaceConnector(reg,{...options,eligible:async()=>true}));
  await assert.rejects(startReviewedWorkspaceConnector(reg,{...options,roster:{...options.roster,minimumRevision:undefined}}));
  account=await startReviewedWorkspaceConnector(reg,options);
  const studio=studioPrivateBridge(reg,{accountPort,studioPort,tls:keys.studio});
  assert.equal(await studio.readyToServe({}),false);await write(3,[a]);assert.equal(await studio.readyToServe({}),false);
  await write(4,[a],anchorTime);assert.equal(await studio.readyToServe({}),true);
  detach=await studio.attach({async revoke(){revokeCalls++;return new Response(null,{status:204});}});
  assert.equal(await studio.ready({}),true);assert.equal(await studio.workspaceEligibility(ctx(a)),true);assert.equal(await studio.workspaceEligibility(ctx(b)),false);
  const proofRequest=()=>new Request('https://internal/studio/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...ctx(a),proof:randomBytes(32).toString('hex')},['clientId','subject','proof'])});
  assert.equal((await studio.verify(proofRequest())).status,403);assert.equal(authorityCalls,1,'Rostering alone never overrides actual Account denial');
  registered=false;assert.equal(await studio.readyToServe({}),false);assert.equal(await studio.workspaceEligibility(ctx(a)),false);registered=true;
  await write(5,[b]);assert.equal(await studio.ready({}),true,'New reviewed revision permitted on already activated connector');assert.equal(await studio.readyToServe({}),false,'A fresh Studio activation must independently pin the new review');assert.equal(await studio.workspaceEligibility(ctx(a)),false);assert.equal(await studio.workspaceEligibility(ctx(b)),true);
  const safe=await account.rosterReceipt();assert.equal(safe.approvedCount,1);assert.ok(!('subjects' in safe));assert.ok(!JSON.stringify(safe).includes(b));
  await write(6,[]);assert.equal(await studio.ready({}),false);assert.equal(await studio.workspaceEligibility(ctx(b)),false);
  const revoked=await account.revocation.fetch('https://internal/revoke',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({clientId:reg.clientId,subject:b})});assert.equal(revoked.status,204);assert.equal(revokeCalls,1);
  await account.stop();account=null;
  await write(7,[b]);const promoted=createHash('sha256').update(await readFile(manifestPath)).digest('hex');
  // An unchanged connector configuration rejects cold recovery from even a newer, unpinned review.
  account=await startReviewedWorkspaceConnector(reg,options);
  assert.equal(await studio.ready({}),false);assert.equal(await studio.readyToServe({}),false);await account.stop();
  // Operator-controlled next floor/digest is separate from manifest storage, never selected by HTTP.
  account=await startReviewedWorkspaceConnector(reg,{...options,roster:{...options.roster,minimumRevision:7,minimumReviewSha256:promoted}});
  assert.equal(await studio.readyToServe({}),true);assert.equal(await studio.ready({}),true);
  await chmod(manifestPath,0o644);assert.equal(await studio.ready({}),false);
 }finally{await detach?.();await account?.stop();await rm(dir,{recursive:true,force:true});}
});
