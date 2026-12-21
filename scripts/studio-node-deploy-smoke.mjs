import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {userInfo} from 'node:os';
import {createServer} from 'node:net';
import {request} from 'node:https';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {studioAccountBinding} from '../hosting/account-server-session.mjs';
import {startAccountPrivateBridge} from '../hosting/studio-authority/bridge.mjs';
import {fixtureKeys} from './studio-authority-fixture.mjs';
import guest from '../studio/ide-worker.mjs';
import {createStudioPrivateEdge} from '../studio/team-fixed-edge.mjs';
import {createStudioNodeEdgeBinding} from './studio-node-edge-binding.mjs';
import {proveGracefulStudioWrite} from './studio-node-graceful-write-fixture.mjs';
import {createRequire} from 'node:module';
import {openStudioNodeState} from '../studio/team-node-state.mjs';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {teamMigrationPlan} from './studio-team-migration-plan.mjs';
import {personalMigrationPlan} from './studio-personal-migration-plan.mjs';

const [dir,rawPort]=process.argv.slice(2);
assert.match(dir,/^\/tmp\/studio-node-deploy\.[A-Za-z0-9]{8}$/);assert.match(rawPort,/^\d{4,5}$/);
const {Pool}=createRequire(new URL('../hosting/studio-synthetic-runtime/package.json',import.meta.url))('pg');
const data=n=>readFile(join(dir,'data',n),'utf8');
const ca=await data('server.crt'),key=await data('server.key');
const cfg={host:'127.0.0.1',port:Number(rawPort),user:userInfo().username,ssl:{ca,rejectUnauthorized:true},enableChannelBinding:true,
 password:(await readFile(join(dir,'admin'),'utf8')).trim(),connectionTimeoutMillis:5000};
const owner=new Pool({...cfg,database:'postgres'});
try{
 assert.equal((await owner.query("show cluster_name")).rows[0].cluster_name,'studio-node-deploy-fixture');
 assert.match((await owner.query("show server_version_num")).rows[0].server_version_num,/^17\d{4}$/);
 await owner.query("create database veyrost_studio");
}finally{await owner.end();}
const db=new Pool({...cfg,database:'veyrost_studio',max:1});
const team=randomBytes(28).toString('hex'),identity=randomBytes(28).toString('hex');
const port=async()=>{const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const v=s.address().port;await new Promise(r=>s.close(r));return v};
const credentials=join(dir,'credentials'),state=join(dir,'state'),bridge=join(dir,'authority.mjs');
await mkdir(credentials,{mode:0o700});await mkdir(state,{mode:0o700});
let app,account;
const syntheticSubject=randomUUID();
try{
 await db.query(buildStandalonePlan('veyrost_studio'));
 for(const n of ['identity-enrollment.sql','backend-roles.sql'])await db.query(await readFile('studio/'+n,'utf8'));
 await db.query(teamMigrationPlan().sql);
 const enablePersonal=process.env.STUDIO_TEST_PERSONAL==='1';
 if(enablePersonal){
  assert.equal(process.env.STUDIO_QA_OPERATOR_COMPANY,'1','Opt-in personal requires the actual operator browser journey');
  await db.query(personalMigrationPlan().sql); // SQL migration ahead of restricted role activation, never live.
 }
 await db.query("alter role studio_collab_runtime_backend login password '"+team+"'");
 await db.query("alter role studio_identity_login_backend login password '"+identity+"'");
 const registration={clientId:randomUUID(),issuer:'https://identity.example.invalid/auth/v1',dbHost:'localhost',dbPort:Number(rawPort),
  bridgeModule:bridge,enablePersonal,appPort:await port(),healthPort:await port()};
 // All endpoints and certificates are disposable. Existing Account receipt verifier with no configured
 // provider explicitly denies proofs; an optional later fixture separately exercises a real signed synthetic session.
 const keys=await fixtureKeys(dir),controls={accountPort:await port(),studioPort:await port()};
 const origin='https://studio.veyrost.com';
 let activationChecks=0,denyAt=Infinity,fixtureSubjects=null,fixtureAuthority=null;
 const rejecting=studioAccountBinding({});
 account=await startAccountPrivateBridge({...registration,origin},{...controls,tls:keys.account,
  receiptAuthority:{fetch:req=>(fixtureAuthority??rejecting).fetch(req)},eligible:async q=>fixtureSubjects?.has(q.subject)===true,healthy:async()=>true,
  activationReady:async()=>++activationChecks<denyAt,
  readRegistration:async()=>({issuer:registration.issuer,clientId:registration.clientId,redirect:origin+'/auth/callback',scopes:['openid'],active:true})});
 const module=fileURLToPath(new URL('../hosting/studio-authority/operator-module.mjs',import.meta.url));
 await writeFile(bridge,'export {createStudioAuthorityBridge} from '+JSON.stringify(module)+';', {mode:0o600});
 const creds={'registration.json':JSON.stringify(registration),'pg-ca.pem':ca,'https-cert.pem':ca,'https-key.pem':key,
   'team-password':team,'identity-password':identity,'authority-ports.json':JSON.stringify(controls),'authority-ca.pem':keys.studio.ca,
   'authority-cert.pem':keys.studio.cert,'authority-key.pem':keys.studio.key};
 for(const [n,v] of Object.entries(creds))await writeFile(join(credentials,n),v,{mode:0o600});
 const run=()=>{const child=spawn(process.execPath,['scripts/studio-node-deploy.mjs'],{
   env:{...process.env,CREDENTIALS_DIRECTORY:credentials,STATE_DIRECTORY:state},stdio:['ignore','pipe','pipe']});
  let out='';child.stdout.on('data',b=>{out+=b});child.stderr.on('data',b=>{out+=b});
  return {child,closed:once(child,'close'),output:()=>out};};
 const health=(path)=>fetch('http://127.0.0.1:'+registration.healthPort+path,{signal:AbortSignal.timeout(800)});
 async function ready(){
  const until=Date.now()+14000;
  while(Date.now()<until&&app.child.exitCode===null){
   try{if((await health('/readyz')).status===204)return;}catch{}
   await new Promise(r=>setTimeout(r,70));
  }
  throw Error('Synthetic dedicated deployment failed: '+app.output());
 }
 const call=(path,method='GET',host='studio.veyrost.com')=>new Promise((done,fail)=>{
  const req=request({host:'127.0.0.1',port:registration.appPort,servername:'localhost',path,method,ca,
   headers:{host,...(method==='POST'?{origin:'https://studio.veyrost.com'}:{})}},res=>{res.resume();res.on('end',()=>done(res));});
  req.on('error',fail);req.end();
 });
 const binding=createStudioNodeEdgeBinding({appPort:registration.appPort,healthPort:registration.healthPort,ca,serverName:'localhost',personal:enablePersonal});
 const dispatcher=createStudioPrivateEdge({enabled:true,guest,binding,personal:enablePersonal,issuerOrigin:new URL(registration.issuer).origin});
 const at=(path,opt)=>dispatcher.fetch(new Request(origin+path,opt));
 const checkGuest=async()=>{const original=await guest.fetch(new Request(origin+'/'));const routed=await at('/');
  assert.deepEqual([...routed.headers],[...original.headers]);assert.equal(await routed.text(),await original.text());};
 app=run();await ready();
 await checkGuest();
 assert.equal((await at('/workspace-start')).status,401,'Actual private ingress reached via certificate-verified canonical edge');
 const revoke=()=>account.revocation.fetch('https://internal/revoke',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({clientId:registration.clientId,subject:syntheticSubject})});
 assert.equal((await revoke()).status,204,'Account reverse ACK via authenticated dedicated endpoint');
 assert.equal(activationChecks,3,'Cold pin verified before attach, after attach and before first admission');
 assert.equal((await health('/livez')).status,204);assert.equal((await health('/internal/revoke')).status,404);
 assert.equal((await call('/workspace-start')).statusCode,401);
 assert.equal((await call('/workspace-start','GET','other.invalid')).statusCode,421);
 for(const x of ['/','/readyz','/internal/revoke'])assert.equal((await call(x)).statusCode,404);
 assert.equal((await call('/personal-projects')).statusCode,enablePersonal?401:404);
 const anonymous=await at('/personal-projects');
 assert.equal(anonymous.status,enablePersonal?401:(await guest.fetch(new Request(origin+'/personal-projects'))).status);
 if(enablePersonal)assert.doesNotMatch(await anonymous.text(),/name="studio-personal"/);
 const auth=await at('/auth/start',{method:'POST',headers:{origin}});assert.equal(auth.status,303);
 assert.match(auth.headers.get('location'),/^https:\/\/identity\.example\.invalid\/auth\/v1\/oauth\/authorize\?/);
 assert.match(auth.headers.getSetCookie()[0],/^__Host-studio-flow=.*Secure; HttpOnly/);
 app.child.kill('SIGTERM');assert.equal((await app.closed)[0],0);assert.match(app.output(),/drained/);assert.ok(!app.output().includes(team));assert.ok(!app.output().includes(identity));app=null;
 let disk=await openStudioNodeState(state);
 assert.equal(disk.storage.sql.exec('SELECT count(*) n FROM studio_flows')[0].n,1);
 assert.equal(disk.storage.sql.exec('SELECT count(*) n FROM studio_workspace_revocations WHERE client=? AND subject=?',registration.clientId,syntheticSubject)[0].n,1,'Reverse acknowledgment matches durable tombstone');disk.close();
 assert.equal((await revoke()).status,503,'No acknowledgment from stopped host');
 assert.equal((await at('/workspace-start')).status,503,'Edge holds protected route when private launch unavailable');
 await checkGuest();
 app=run();await ready();assert.equal((await call('/workspace-start')).statusCode,401);
 app.child.kill('SIGTERM');assert.equal((await app.closed)[0],0);app=null;
 // Scope registry and warm health remain valid, but the exact release pin changes
 // during startup. Neither attaching nor binding loopback may qualify a new process.
 denyAt=activationChecks+2;
 app=run();assert.equal((await app.closed)[0],1);assert.match(app.output(),/current private Account activation approval did not pass/);
 assert.ok(!app.output().includes(registration.clientId));app=null;await assert.rejects(health('/readyz'));
 denyAt=activationChecks+3;
 app=run();
 const checkUntil=Date.now()+6000;
 while(activationChecks<denyAt&&Date.now()<checkUntil)await new Promise(r=>setTimeout(r,20));
 assert.equal(activationChecks,denyAt,'Fixture reached final activation after successful early checks');
 assert.equal((await health('/livez')).status,204);
 assert.equal((await health('/readyz')).status,503);
 assert.equal((await call('/auth/start','POST')).statusCode,429);
 app.child.kill('SIGTERM');assert.equal((await app.closed)[0],0);assert.match(app.output(),/current private Account activation approval did not pass/);
 assert.ok(!app.output().includes(registration.clientId));app=null;denyAt=Infinity;
 // Correct PostgreSQL credentials cannot override an untrusted Account bridge.
 await writeFile(join(credentials,'authority-ca.pem'),keys.other.cert);
 app=run();assert.equal((await app.closed)[0],1);app=null;await assert.rejects(health('/readyz'));
 await writeFile(join(credentials,'authority-ca.pem'),keys.studio.ca);
 const companyJourney=process.env.STUDIO_QA_OPERATOR_COMPANY==='1';
 if(process.env.STUDIO_QA_GRACEFUL_WRITE==='1'||companyJourney){
  await proveGracefulStudioWrite({dir,adapter:bridge,operatorModule:module,reg:registration,db,at,health,companyJourney,backend:dispatcher,call,checkGuest,
   start:async()=>{app=run();await ready();return app;},clear:()=>{app=null;},
   setAuthority:(subjects,authority)=>{fixtureSubjects=subjects;fixtureAuthority=authority;}});
 }
 await db.query('alter role studio_identity_login_backend nologin');
 app=run();assert.equal((await app.closed)[0],1);assert.match(app.output(),/Studio not started/);app=null;
 await assert.rejects(health('/readyz'));
 console.log('PASS actual supervised Node subprocess + restricted TLS PostgreSQL 17 pools + private readiness + canonical edge/HTTPS without guest changes + real OAuth start handler + durable SQLite restart + bounded drain + authenticated two-way Account bridge + durable revocation + lost cold approval blocks first admission + wrong authority trust/NOLOGIN block startup');
}finally{if(app&&app.child.exitCode===null){app.child.kill('SIGKILL');await app.closed;}await account?.stop();await db.end();}
