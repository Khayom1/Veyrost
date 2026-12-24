// Disposable real-provider acceptance, never a deployment entrypoint.
// The Account harness owns Auth requests, synthetic identities, mail and MFA.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {userInfo} from 'node:os';
import {createRequire} from 'node:module';
import {request as https} from 'node:https';
import {once} from 'node:events';
import {fixtureKeys,freePort} from './studio-authority-fixture.mjs';
import {studioPrivateBridge,startAccountPrivateBridge} from '../hosting/studio-authority/bridge.mjs';
import {DatabaseSync} from 'node:sqlite';
import {identityWriter,studioGateway} from '../studio/account-gateway.mjs';
import {composeStudioTeamHttps} from '../studio/team-https-ingress.mjs';
import {studioOrigin} from '../studio/team-runtime.mjs';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {teamMigrationPlan} from './studio-team-migration-plan.mjs';

export async function studioTeamAccountPair({root,port,issuer,fixtureIssuer,clientId,account,transport,owners,approve,revoke}){
 assert.match(root,/^\/tmp\/studio-team-pg\.[A-Za-z0-9]{8}$/);
 assert.match(port,/^\d{4,5}$/);
 assert.ok(Number(port)>1024&&Number(port)<=65535,'Unexpected disposable TLS port');
 assert.equal(issuer,'http://127.0.0.1:54321/auth/v1');
 assert.equal(fixtureIssuer,'https://abcdefghijklmnopqrst.supabase.co/auth/v1');
 assert.equal(new Set(owners).size,2);
 assert.equal(owners.length,2);
 const {Pool}=createRequire(import.meta.url)('pg');
 const load=file=>readFileSync(root+'/'+file,'utf8');
 const ca=load('data/server.crt'),key=load('data/server.key');
 const base={host:'127.0.0.1',port:Number(port),ssl:{ca,rejectUnauthorized:true,servername:'localhost'},
  max:2,enableChannelBinding:true,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,
  options:'-c search_path=pg_catalog'};
 const adminOptions={...base,user:userInfo().username,password:load('admin').trim(),max:1};
 const boot=new Pool({...adminOptions,database:'postgres'});
 try{
  const {rows:[row]}=await boot.query("select current_setting('cluster_name') cluster,current_setting('server_version_num')::int version, inet_server_addr()='127.0.0.1'::inet as loopback,(select ssl from pg_stat_ssl where pid=pg_backend_pid()) tls");
  assert.equal(row.cluster,'studio-team-runtime-fixture');
  assert.ok(row.loopback&&row.tls&&row.version>=170000&&row.version<180000,'Fresh dedicated PostgreSQL 17/TLS');
  await boot.query('create database veyrost_studio');
 }finally{await boot.end();}
 const db=new Pool({...adminOptions,database:'veyrost_studio'});
 const sql=new DatabaseSync(':memory:');
 let teamPool,writerPool,ingress,accountBridge,detach;
 try{
  await db.query(buildStandalonePlan('veyrost_studio'));
  await db.query(teamMigrationPlan().sql);
  await db.query(readFileSync(new URL('../studio/identity-enrollment.sql',import.meta.url),'utf8'));
  await db.query('insert into studio_identity_private.authority(issuer) values($1)',[fixtureIssuer]);
  const pw=()=>randomBytes(32).toString('hex'),teamPassword=pw(),writerPassword=pw();
  await db.query("alter role studio_collab_runtime_backend login password '"+teamPassword+"'");
  await db.query("create role studio_identity_login_test login noinherit in role studio_identity_writer password '"+writerPassword+"'");
  teamPool=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:teamPassword});
  writerPool=new Pool({...base,database:'veyrost_studio',user:'studio_identity_login_test',password:writerPassword});
  const insertIdentity=identityWriter(writerPool,'studio_identity_login_test');
  const storage={sql:{exec:(q,...args)=>sql.prepare(q).all(...args)},transactionSync(fn){
   sql.exec('BEGIN');
   try{const result=fn();sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}
  }};
  const allowed=new Set(owners);
  // The OIDC provider itself is a disposable loopback instance; Account maps that instance to the
  // fixture's canonical issuer, as does identity enrollment below. Never relax real bridge issuers.
  const authorityReg={issuer:fixtureIssuer,clientId,origin:studioOrigin};
  const pki=await fixtureKeys(root),ports={accountPort:await freePort(),studioPort:await freePort()};
  let accountReads=0,reverseAcks=0;
  accountBridge=await startAccountPrivateBridge(authorityReg,{...ports,tls:pki.account,
   receiptAuthority:{async fetch(r){accountReads++;return account.fetch(r);}},
   // Only the client just provisioned by the actual disposable provider; no production policy here.
   readRegistration:async()=>({...authorityReg,redirect:studioOrigin+'/auth/callback',scopes:['openid'],active:true}),
   eligible:async v=>v.issuer===fixtureIssuer&&v.clientId===clientId&&allowed.has(v.subject),healthy:async()=>true});
  const studio=studioPrivateBridge(authorityReg,{...ports,tls:pki.studio});
  assert.equal(await studio.readyToServe({}),true);
  const options={issuer,clientId,account:{fetch:r=>studio.verify(r)},transport,local:true,storage,
   requestIdentity:async()=> 'local-team-auth-fixture',rateLimit:{consume:async()=>true},
   enroll:(verified,subject)=>verified===issuer&&insertIdentity(fixtureIssuer,subject)};
  const gateway=studioGateway({...options,admissionScope:'workspace',
   workspaceEligibility:({issuer:source,clientId:client,subject})=>source===issuer&&client===clientId&&studio.workspaceEligibility({issuer:fixtureIssuer,clientId:client,subject})});
  detach=await studio.attach({async revoke(r){const answer=await gateway.revocation.fetch(r);if(answer.status===204)reverseAcks++;return answer;}});
  assert.equal(await studio.ready({}),true,'Both directions ready over mutually authenticated loopback TLS');
  const repositoryGateway=studioGateway(options);
  assert.equal(sql.prepare('SELECT count(*) n FROM product_grants').get().n,0,'Start without any Studio grants');
  ingress=composeStudioTeamHttps({enabled:true,pool:teamPool,gateway,admit:async()=>true,tls:{cert:ca,key}});
  ingress.server.listen(0,'127.0.0.1');
  await once(ingress.server,'listening');
  function req(path,{method='GET',cookie,body,headers={}}={}){
   return new Promise((resolve,reject)=>{
    const data=body===undefined?null:Buffer.from(JSON.stringify(body));
    const q=https({hostname:'127.0.0.1',servername:'localhost',port:ingress.server.address().port,
     ca,method,path,timeout:8000,headers:{Host:'studio.veyrost.com',
      ...(method==='POST'?{Origin:studioOrigin}:{}),...(cookie?{Cookie:cookie}:{}),
      ...(data?{'Content-Type':'application/json','Content-Length':data.length}:{}),...headers}},r=>{
     const chunks=[];
     r.on('data',c=>chunks.push(c));
     r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,text:Buffer.concat(chunks).toString()}));
     r.on('error',reject);
    });q.on('timeout',()=>q.destroy(Error('Disposable Studio HTTPS timed out')));
    q.on('error',reject);q.end(data);
   });
  }
  assert.equal((await req('/workspace-start')).status,401);
  for(const path of ['/internal/revoke','/internal/studio/verify','/studio/verify'])assert.equal((await req(path,{method:'POST',body:{}})).status,404);
  const cookies=[],bindings=[];
  function hostCookie(line,name,maxAge){
   assert.ok(line?.startsWith(name+'='),'Expected a single host-only cookie');
   assert.match(line,/; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
   assert.ok(!line.includes('Domain='));
   const age=Number(line.split('Max-Age=')[1]);
   assert.ok(age>0&&age<=maxAge);
   const value=line.split(';')[0];assert.match(value.split('=')[1],/^[A-Za-z0-9_-]{43}$/);
   return value;
  }
  for(const owner of owners){
   const start=await req('/auth/start',{method:'POST'});
   assert.equal(start.status,303,'Actual OAuth authorization start');
   const flow=hostCookie(start.headers['set-cookie']?.[0],'__Host-studio-flow',300);
   const url=new URL(await approve(start.headers.location,owner));
   assert.equal(url.origin+url.pathname,studioOrigin+'/auth/callback');
   const path=url.pathname+url.search;
   assert.equal((await req(path)).status,401,'Callback needs original flow cookie');
   const accepted=await req(path,{cookie:flow});
   assert.equal(accepted.status,303,'OIDC callback with current Account MFA and grant');
   assert.equal(accepted.headers.location,studioOrigin+'/repositories','Codes and tokens never in the next URL');
   assert.equal(accepted.headers['set-cookie']?.length,2,'Separate session and expired flow cookies through Node HTTPS');
   assert.match(accepted.headers['set-cookie'][1],/^__Host-studio-flow=; .*Max-Age=0$/);
   const cookie=hostCookie(accepted.headers['set-cookie'][0],'__Host-studio-session',300);
   assert.equal((await req(path,{cookie:flow})).status,401,'One-use flow');
   const alias=await req('/repositories',{cookie});
   assert.equal(alias.status,303);assert.equal(alias.headers.location,studioOrigin+'/workspace-start');
   const screen=await req('/workspace-start',{cookie});
   assert.equal(screen.status,200,'Private workspace requires the Account-issued session');
   assert.equal(screen.headers['cache-control'],'private, no-store');
   const binding=screen.text.match(/name="studio-onboarding" content="([a-f0-9]{64})"/)?.[1];
   assert.ok(binding);
   cookies.push(cookie);bindings.push(binding);
  }
  assert.notEqual(bindings[0],bindings[1]);
  const grants=sql.prepare('SELECT permissions FROM product_grants ORDER BY subject').all().map(row=>JSON.parse(row.permissions));
  assert.deepEqual(grants,[['workspace'],['workspace']],'Fresh Accounts get workspace only');
  for(const cookie of cookies)assert.equal(await repositoryGateway.verifyBrowserSession(cookie),null,'Workspace sessions cannot use repository authority');
  const command=(actor,section,body,proof)=>req('/api/'+section,{method:'POST',cookie:cookies[actor],body,
   headers:proof?{'x-studio-onboarding':proof}:{}});
  assert.equal((await command(1,'collaboration',{action:'list'},bindings[0])).status,403,'Onboarding binding cannot cross sessions');
  const created=await command(0,'collaboration',{action:'create',slug:'auth-pair',name:'Disposable Auth Pair',description:''},bindings[0]);
  assert.equal(created.status,200,'Current Account grant and restricted SQL allow the owner');
  const {orgId}=JSON.parse(created.text);assert.ok(orgId);
  const project=await command(0,'projects',{action:'create_first',orgId,name:'Account-bound project',description:''},bindings[0]);
  assert.equal(project.status,200);
  assert.ok(JSON.parse(project.text).projectId);
  assert.equal((await command(1,'projects',{action:'list',orgId},bindings[1])).status,403,'Different verified Account cannot read private project');
  const {rows}=await db.query('select id,issuer from studio_identity_private.subjects order by id');
  assert.deepEqual(rows,owners.toSorted().map(id=>({id,issuer:fixtureIssuer})));
  assert.ok(accountReads>=4,'Two actual fresh Account checks per callback, plus guarded project operations');
  await revoke(accountBridge.revocation,owners[0]);
  assert.equal(reverseAcks,1,'Actual Account grant removal waited for the private durable gateway acknowledgement');
  assert.equal((await req('/workspace-start',{cookie:cookies[0]})).status,401,'Revoked Account grant invalidates Studio browser session');
  assert.equal((await command(0,'projects',{action:'list',orgId})).status,401);
  assert.equal((await req('/workspace-start',{cookie:cookies[1]})).status,200,'Unrelated Studio owner unaffected');
  assert.equal((await req('/auth/logout',{method:'POST',cookie:cookies[1]})).status,204);
  assert.equal((await req('/workspace-start',{cookie:cookies[1]})).status,401);
  console.log('PASS team private authority bridge: real disposable Account receipt, two authenticated TLS directions and acknowledged reverse revocation');
  console.log('PASS team Account provider pairing: real disposable signed OIDC and MFA, workspace-only fresh grants, fixed HTTPS callback, restricted project isolation, selective revocation and logout');
 }finally{
  if(ingress){ingress.drain();ingress.server.closeAllConnections();await new Promise(r=>ingress.server.close(r));}
  await detach?.();await accountBridge?.stop();
  if(teamPool)await teamPool.end();if(writerPool)await writerPool.end();
  sql.close();await db.end();
 }
}
