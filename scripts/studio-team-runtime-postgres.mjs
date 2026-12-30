import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {userInfo} from 'node:os';
import {createRequire} from 'node:module';
import {request as https} from 'node:https';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {teamMigrationPlan} from './studio-team-migration-plan.mjs';
import {studioOrigin} from '../studio/team-runtime.mjs';
import {startStudioTeamHost} from './studio-team-serve.mjs';
const {Pool}=createRequire(import.meta.url)('pg'),[root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-team-pg\.[A-Za-z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const ca=readFileSync(root+'/data/server.crt','utf8'),key=readFileSync(root+'/data/server.key','utf8');
const base={host:'127.0.0.1',port:Number(port),ssl:{ca,rejectUnauthorized:true,servername:'localhost'}};
const owner={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const boot=new Pool({...owner,database:'postgres'});try{
 const row=(await boot.query("select current_setting('cluster_name') cluster,current_setting('server_version_num')::int version")).rows[0];
 assert.equal(row.cluster,'studio-team-runtime-fixture');assert.ok(row.version>=170000&&row.version<180000);
 await boot.query('create database veyrost_studio');
}finally{await boot.end();}
const db=new Pool({...owner,database:'veyrost_studio',max:1});let pool,ingress;
const preflight=readFileSync('studio/team-catalog-preflight.sql','utf8');
const result=async(sql,v)=>(await db.query(sql,v)).rows[0];
const stage=async()=>(await result(preflight)).stage;
try{
 assert.equal(await stage(),'blocked_base');
 await db.query(buildStandalonePlan('veyrost_studio'));
 assert.equal(await stage(),'baseline_no_team');
 await db.query('begin');try{
  await db.query('create schema studio_collab_private');assert.equal(await stage(),'blocked_partial_or_drift');
 }finally{await db.query('rollback')}
 const plan=teamMigrationPlan();
 // Dry transaction exercises atomic rollback without leaving roles or tables.
 await db.query(plan.sql.replace(/commit;$/,'rollback;'));assert.equal(await stage(),'baseline_no_team');
 await db.query(plan.sql);assert.equal(await stage(),'team_catalog_present');
 await assert.rejects(db.query(plan.sql),/Unexpected Studio catalog state/);await db.query('rollback');

 await db.query('begin');try{
  await db.query('alter table studio_project_private.projects no force row level security');assert.equal(await stage(),'blocked_partial_or_drift');
 }finally{await db.query('rollback')}
 await db.query('begin');try{
  await db.query('grant select on studio_project_private.projects to studio_collab_runtime');assert.equal(await stage(),'blocked_partial_or_drift');
 }finally{await db.query('rollback')}
 assert.equal((await result("select to_regnamespace('studio_git_private') is null no_git")).no_git,true);
 const personalMode=process.env.STUDIO_TEST_PERSONAL==='1';
 const personalPlan=personalMode?(await import('./studio-personal-migration-plan.mjs')).personalMigrationPlan():null;
 if(personalMode){
  await db.query(personalPlan.sql.replace(/commit;$/,'rollback;'));
  assert.equal((await result("select to_regnamespace('studio_personal_private') is null absent")).absent,true);
 }
 const pw=randomBytes(32).toString('hex');await db.query("alter role studio_collab_runtime_backend login password '"+pw+"'");
 pool=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:pw,max:2,
  enableChannelBinding:true,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'});
 const users=Array.from({length:3},()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false}));
 const tokens=users.map(()=>randomBytes(32).toString('base64url')),active=new Set(users.map(u=>u.sessionId));
 await db.query("insert into studio_identity_private.authority(issuer) values('https://team-fixture.example.invalid/auth/v1')");
 for(const u of users)await db.query("insert into studio_identity_private.subjects(id,issuer) values($1,'https://team-fixture.example.invalid/auth/v1')",[u.ownerId]);
 const lookup=h=>users[tokens.indexOf(/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(h||'')?.[1])];
 const gateway={revocation:{fixture:true},async verifyBrowserSession(h){const u=lookup(h);return u&&active.has(u.sessionId)?u:null;},
  async verifyLiveSession(c,u){return active.has(u.sessionId)&&(await c.query("select current_setting('studio_repo.owner_id',true)=$1 ok",[u.ownerId])).rows[0].ok===true;},
  async auth(){return new Response(null,{status:403});}};
 await assert.rejects(startStudioTeamHost({pool,gateway,admit:async()=>true,tls:{cert:ca,key},personalProjects:true,createPersonalProjectsBackend:()=>({fetch(){}})}),/catalog mismatch/);
 let extra={};
 if(personalMode){
  await assert.rejects(db.query(personalPlan.sql),/Personal migration requires/);await db.query('rollback');
  await db.query('alter role studio_collab_runtime_backend nologin');
  await db.query(personalPlan.sql);
  await assert.rejects(db.query(personalPlan.sql),/Personal migration requires/);await db.query('rollback');
  await db.query('alter role studio_collab_runtime_backend login');
  extra={personalProjects:true,createPersonalProjectsBackend:(await import('../studio/personal-projects-app.mjs')).createPersonalProjectsBackend};
 }
 const host=await startStudioTeamHost({pool,gateway,admit:async()=>true,tls:{cert:ca,key},port:0,...extra});
 const app=host.runtime;ingress=host.ingress;
 const origin=studioOrigin;
 function req(path,{actor,method='GET',data,headers={},host='studio.veyrost.com'}={}){
  const body=data===undefined?null:Buffer.from(JSON.stringify(data));
  return new Promise((resolve,reject)=>{
   const q=https({hostname:'127.0.0.1',servername:'localhost',port:ingress.server.address().port,ca,method,path,
    headers:{host,...(body?{origin,'content-type':'application/json','content-length':String(body.length)}:{}),
    ...(actor!==undefined?{cookie:'__Host-studio-session='+tokens[actor]}:{}),...headers}},r=>{
     const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,text:Buffer.concat(chunks).toString()}));r.on('error',reject);
    });q.on('error',reject);q.end(body);
  });
 }
 async function api(actor,path,data,expected=200,headers={}){const r=await req('/api/'+path,{actor,method:'POST',data,headers});assert.equal(r.status,expected,path+' '+data.action);return expected===200?JSON.parse(r.text):null;}
 // Execute the same independent four-context user journey through the real
 // loopback TLS ingress, never against the public network. Raw Origin, method,
 // cookie and body go through startStudioTeamHost, not app.fetch().
 if(process.env.STUDIO_QA_HTTPS_BROWSER==='1'){
  const {verifyStudioCompanyJourney}=await import('./studio-company-journey-browser.mjs');
  const participants=Array.from({length:3},()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false}));
  const keys=participants.map(()=>randomBytes(32).toString('base64url'));
  for(const [i,u] of participants.entries()){
   users.push(u);tokens.push(keys[i]);active.add(u.sessionId);
   await db.query("insert into studio_identity_private.subjects(id,issuer) values($1,'https://team-fixture.example.invalid/auth/v1')",[u.ownerId]);
  }
  const bridge={async fetch(r){
   const u=new URL(r.url);assert.equal(u.origin,origin);assert.equal(u.username,'');assert.equal(u.password,'');
   const body=r.method==='POST'?await r.text():null;
   const v=await req(u.pathname+u.search,{method:r.method,...(body?{data:JSON.parse(body)}:{}),headers:Object.fromEntries(r.headers)});
   return new Response([204,205,304].includes(v.status)?null:v.text,{status:v.status,headers:v.headers});
  }};
  const guestEntry=process.env.STUDIO_QA_GUEST_ENTRY==='1';
  let backend=bridge;
  if(guestEntry){
   const [{createStudioGuestEntry},{default:guest},{ownsStudioTeamPath}]=await Promise.all([
    import('../studio/team-guest-entry.mjs'),import('../studio/ide-worker.mjs'),import('../studio/team-runtime.mjs')
   ]);
   backend=createStudioGuestEntry({enabled:true,guest,team:bridge,ownsTeamPath:ownsStudioTeamPath});
  }
  try{await verifyStudioCompanyJourney({backend,tokens:keys,users:participants,admin:db,slim:true,guestEntry});}
  finally{for(const u of participants)active.delete(u.sessionId);users.splice(-participants.length);tokens.splice(-keys.length);}
 }
 for(const path of ['/','/git-repositories','/api/native-git','/public-repositories','/api/developers','/internal/revoke','/git/a/b.git'])assert.equal((await req(path)).status,404,path);
 assert.equal((await req('/workspace-start',{host:'guest.invalid'})).status,421);
 assert.equal((await req('/repositories')).headers.location,origin+'/workspace-start');
 assert.equal((await req('/workspace-start')).status,401);
 const screen=await req('/workspace-start',{actor:0});assert.equal(screen.status,200);
 const binding=screen.text.match(/name="studio-onboarding" content="([a-f0-9]{64})"/)?.[1];assert.ok(binding,'Account-bound HTML sent');
 await api(1,'collaboration',{action:'list'},403,{'x-studio-onboarding':binding});
 await api(0,'collaboration',{action:'list'},403,{origin:'https://wrong.invalid'});
 if(personalMode){
  const subject=async a=>{const r=await req('/personal-projects',{actor:a});assert.equal(r.status,200);
   return r.text.match(/name="studio-personal" content="([0-9a-f]{64})"/)?.[1]};
  const one=await subject(0),two=await subject(1),id=randomUUID();
  const h={'x-studio-personal':one};assert.ok(one);assert.ok(two);assert.notEqual(one,two);
  await api(0,'personal-projects',{action:'list'},403);
  await api(1,'personal-projects',{action:'list'},403,h);
  const create={action:'create',projectId:id,name:'Нақшаи ман',description:''};
  assert.equal((await api(0,'personal-projects',create,200,h)).project.id,id);
  assert.equal((await api(0,'personal-projects',create,200,h)).project.id,id);
  const task=await api(0,'personal-projects',{action:'addTask',projectId:id,taskId:randomUUID(),title:'Шурӯъ'},200,h);
  assert.equal(task.project.tasks.length,1);
  assert.equal((await api(0,'personal-projects',{action:'list'},200,h)).projects[0].total,1);
  const h2={'x-studio-personal':two};assert.equal((await api(1,'personal-projects',{action:'list'},200,h2)).projects.length,0);
  await api(1,'personal-projects',{action:'get',projectId:id},403,h2);
  console.log('PASS optional private-personal migration (dry rollback / active-login deny / reapply deny), actual HTTPS credential-bound headers / projects / tasks / actor isolation');
 }
 const org=(await api(0,'collaboration',{action:'create',slug:'team-platform',name:'Studio Platform',description:''},200,{'x-studio-onboarding':binding})).orgId;
 const pr=(await api(0,'projects',{action:'create_first',orgId:org,name:'Долон',description:''})).projectId;
 assert.equal((await api(0,'projects',{action:'create_first',orgId:org,name:'Долон',description:''})).projectId,pr);
 await api(0,'profile',{action:'create',username:'team-creator',displayName:'Creator',biography:''});
 assert.equal((await api(0,'profile',{action:'get'})).profile.published,false);
 const rev=async()=>(await api(0,'collaboration',{action:'get',orgId:org})).organization.revision;
 const invitation=(await api(0,'collaboration',{action:'invite',orgId:org,revision:await rev(),recipient:users[1].ownerId,role:'developer',hours:1})).token;
 await api(1,'collaboration',{action:'accept',token:invitation});
 const channel=(await api(0,'discussions',{action:'create_channel',orgId:org,teamId:null,slug:'team-main',name:'Main team space'})).channelId;
 const post=(await api(1,'discussions',{action:'post',channelId:channel,parentId:null,body:'Private release discussion',idempotencyKey:randomUUID()})).messageId;
 assert.equal((await api(0,'discussions',{action:'messages',channelId:channel,cursor:0,threadId:null})).messages[0].id,post);
 await api(2,'discussions',{action:'messages',channelId:channel,cursor:0,threadId:null},403);
 await api(2,'projects',{action:'list',orgId:org},403);
 active.delete(users[1].sessionId);await api(1,'projects',{action:'list',orgId:org},401);
 ingress.drain();assert.equal((await app.fetch(new Request(origin+'/projects'))).status,503);
 await host.stop();ingress=null;pool=null;await db.query('alter role studio_collab_runtime_backend nologin');assert.equal(await stage(),'team_catalog_present');
 console.log('PASS dedicated PostgreSQL 17 TLS/SCRAM, catalog baseline/partial/complete + two drift cases; actual local HTTPS onboarding, organizations/owner/invitation, profile, first project/retry, discussion and 3-account isolation; revoked session, absent native Git, fail-closed drain and NOLOGIN');
}finally{if(ingress){ingress.server.closeAllConnections();await new Promise(r=>ingress.server.close(r));}if(pool)await pool.end();await db.end();}
