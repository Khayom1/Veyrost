import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createCollaborationApp} from '../studio/collaboration-app.mjs';
import {collaborationBrowserAcceptance} from './studio-collaboration-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-collab-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-collaboration-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});let pool;
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 await admin.query(readFileSync('studio/collaboration-schema.sql','utf8'));
 const secret=randomBytes(32).toString('hex');
 await admin.query("alter role studio_collab_runtime_backend login password '"+secret+"'");
 pool=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:secret,max:2,
  enableChannelBinding:true,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'});
 const makeUser=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=makeUser(),b=makeUser(),c=makeUser(),users=[a,b,c],active=new Set(users.map(x=>x.sessionId));
 const issuer='https://collaboration-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const user of users)await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 const verify=async(conn,i)=>active.has(i.sessionId)&&(await conn.query("select current_setting('studio_repo.owner_id',true)=$1 as bound",[i.ownerId])).rows[0].bound===true;
 const store=createCollaborationStore({pool,verifyLiveSession:verify});
 const run=(who,value)=>store.run(who,value),get=(who,id)=>run(who,{action:'get',orgId:id});
 const edit=async(who,id,action,values={})=>run(who,{action,orgId:id,revision:(await get(who,id)).organization.revision,...values});
 const invite=(who,id,recipient,role='developer')=>edit(who,id,'invite',{recipient:recipient.ownerId,role,hours:24});
 const denied=fn=>assert.rejects(fn,{code:'ACCESS_DENIED'});
 assert.deepEqual((await run(a,{action:'list'})).organizations,[]);
 const alpha=(await run(a,{action:'create',slug:'alpha-org',name:'Alpha',description:'Private alpha organization'})).orgId;
 const beta=(await run(c,{action:'create',slug:'beta-org',name:'Beta',description:'Private beta organization'})).orgId;
 await denied(()=>get(b,alpha));await denied(()=>get(a,beta));
 await assert.rejects(()=>run(b,{action:'create',slug:'alpha-org',name:'Collision',description:''}),{code:'CONFLICT'});
 await assert.rejects(()=>run(a,{action:'create',slug:'account',name:'Reserved',description:''}),{code:'INVALID_ARGUMENTS'});
 assert.equal((await run(a,{action:'list'})).organizations.length,1);
 assert.equal((await run(c,{action:'list'})).organizations[0].id,beta);
 console.log('PASS PostgreSQL 17: unique namespaces, reserved names and two-organization isolation');

 const first=await invite(a,alpha,b);
 const record=(await admin.query('select * from studio_collab_private.invitations where id=$1',[first.inviteId])).rows[0];
 assert.equal(record.token_hash,createHash('sha256').update(first.token.split('.')[1]).digest('hex'));
 assert.equal(JSON.stringify(record).includes(first.token.split('.')[1]),false);
 const inbox=(await run(b,{action:'inbox'})).invitations;assert.equal(inbox.length,1);
 assert.equal(Object.hasOwn(inbox[0],'tokenHash'),false);assert.equal(Object.hasOwn(inbox[0],'recipient'),false);
 assert.equal((await run(c,{action:'inbox'})).invitations.length,0);
 await denied(()=>run(c,{action:'accept',token:first.token}));
 const accepts=await Promise.allSettled([run(b,{action:'accept',token:first.token}),run(b,{action:'accept',token:first.token})]);
 assert.equal(accepts.filter(x=>x.status==='fulfilled').length,1);assert.equal(accepts.filter(x=>x.status==='rejected').length,1);
 await denied(()=>run(b,{action:'accept',token:first.token}));
 assert.equal((await get(b,alpha)).organization.role,'developer');
 await denied(()=>edit(b,alpha,'invite',{recipient:c.ownerId,role:'reviewer',hours:24}));
 await denied(()=>edit(b,alpha,'member_role',{subjectId:b.ownerId,role:'owner',confirmation:'alpha-org'}));
 await denied(()=>edit(b,alpha,'create_team',{slug:'denied-team',name:'Denied'}));
 const revoked=await invite(a,alpha,c,'reviewer');
 await edit(a,alpha,'revoke_invitation',{inviteId:revoked.inviteId});await denied(()=>run(c,{action:'accept',token:revoked.token}));
 const expired=await invite(a,alpha,c,'reviewer');
 await admin.query("update studio_collab_private.invitations set created_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' where id=$1",[expired.inviteId]);
 await denied(()=>run(c,{action:'accept',token:expired.token}));
 const declined=await invite(a,alpha,c,'reviewer');
 await run(c,{action:'decline',inviteId:declined.inviteId});await denied(()=>run(c,{action:'accept',token:declined.token}));
 const joined=await invite(a,alpha,c,'maintainer');await run(c,{action:'accept',token:joined.token});
 assert.equal((await get(c,alpha)).organization.role,'maintainer');
 console.log('PASS identity-bound hash-only invitation, one winner, replay/expiry/revoke/decline and privilege-escalation denial');

 const betaInvitation=await invite(c,beta,b,'reviewer');
 let atFinal,releaseRead,liveChecks=0;
 const atReadFinal=new Promise(resolve=>{atFinal=resolve}),release=new Promise(resolve=>{releaseRead=resolve});
 const held=createCollaborationStore({pool,verifyLiveSession:async(conn,i)=>{
  if(++liveChecks===2){atFinal();await release}return verify(conn,i);
 }});
 const listBefore=held.run(b,{action:'list'});await atReadFinal;
 let accepted=false;const waiting=run(b,{action:'accept',token:betaInvitation.token}).then(value=>{accepted=true;return value});
 try{
  let locked=false;
  for(let attempt=0;attempt<30&&!locked;attempt++){
   locked=(await admin.query("select exists(select from pg_locks where locktype='advisory' and classid=87125904 and objid=1 and mode='ShareLock' and granted) and exists(select from pg_locks where locktype='advisory' and classid=87125904 and objid=1 and mode='ExclusiveLock' and not granted) as ok")).rows[0].ok;
   if(!locked)await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(locked,true);assert.equal(accepted,false);
 }finally{releaseRead()}
 const beforeMembership=await listBefore;await waiting;
 assert.equal(beforeMembership.organizations.some(x=>x.id===beta),false);
 assert.equal((await run(b,{action:'list'})).organizations.some(x=>x.id===beta),true);
 await edit(c,beta,'remove_member',{subjectId:b.ownerId});
 console.log('PASS list response holds shared authority lock through final proof; concurrent invitation acceptance waits');


 const team=(await edit(a,alpha,'create_team',{slug:'engineering',name:'Engineering'})).teamId;
 await edit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'maintainer'});
 await edit(b,alpha,'team_settings',{teamId:team,name:'Engineering team'});
 await edit(b,alpha,'team_member',{teamId:team,subjectId:c.ownerId,role:'developer'});
 await denied(()=>edit(b,alpha,'team_member',{teamId:team,subjectId:c.ownerId,role:'maintainer'}));
 await denied(()=>edit(b,alpha,'remove_team_member',{teamId:team,subjectId:b.ownerId}));
 const foreignTeam=(await edit(c,beta,'create_team',{slug:'beta-team',name:'Beta team'})).teamId;
 await denied(()=>edit(b,alpha,'team_member',{teamId:foreignTeam,subjectId:c.ownerId,role:'developer'}));
 await denied(()=>edit(c,beta,'team_member',{teamId:foreignTeam,subjectId:b.ownerId,role:'developer'}));
 assert.equal((await get(b,alpha)).teams[0].members.length,2);
 assert.equal((await get(c,beta)).teams[0].members.length,0);
 console.log('PASS real team management, restricted maintainers and cross-organization team/member denial');

 await assert.rejects(()=>edit(a,alpha,'leave'),{code:'INVALID_ARGUMENTS'});
 await assert.rejects(()=>edit(a,alpha,'member_role',{subjectId:a.ownerId,role:'developer',confirmation:'alpha-org'}),{code:'INVALID_ARGUMENTS'});
 await assert.rejects(()=>edit(a,alpha,'remove_member',{subjectId:a.ownerId}),{code:'INVALID_ARGUMENTS'});
 await denied(()=>edit(a,alpha,'member_role',{subjectId:b.ownerId,role:'owner',confirmation:'wrong-org'}));
 await edit(a,alpha,'member_role',{subjectId:b.ownerId,role:'owner',confirmation:'alpha-org'});
 const ownerRevision=(await get(a,alpha)).organization.revision;
 const departures=await Promise.allSettled([run(a,{action:'leave',orgId:alpha,revision:ownerRevision}),run(b,{action:'leave',orgId:alpha,revision:ownerRevision})]);
 assert.equal(departures.filter(x=>x.status==='fulfilled').length,1);
 const owners=(await admin.query("select subject_id from studio_collab_private.memberships where org_id=$1 and role='owner' and state='active'",[alpha])).rows;
 assert.equal(owners.length,1);const owner=users.find(x=>x.ownerId===owners[0].subject_id),former=owner===a?b:a;
 await assert.rejects(()=>edit(owner,alpha,'leave'),{code:'INVALID_ARGUMENTS'});
 await denied(()=>get(former,alpha));
 await edit(owner,alpha,'member_role',{subjectId:c.ownerId,role:'administrator',confirmation:'alpha-org'});
 const revokedByIssuer=await invite(c,alpha,former);
 await denied(()=>edit(c,alpha,'member_role',{subjectId:owner.ownerId,role:'developer',confirmation:'alpha-org'}));
 await denied(()=>edit(c,alpha,'member_role',{subjectId:c.ownerId,role:'owner',confirmation:'alpha-org'}));
 await edit(owner,alpha,'remove_member',{subjectId:c.ownerId});
 await denied(()=>get(c,alpha));await denied(()=>run(former,{action:'accept',token:revokedByIssuer.token}));
 assert.equal(Number((await admin.query('select count(*) as n from studio_collab_private.team_members where org_id=$1 and subject_id=$2',[alpha,c.ownerId])).rows[0].n),0);
 assert.equal((await get(c,beta)).organization.role,'owner');
 console.log('PASS last-owner concurrent leave, ownership management and durable membership/invitation/team revocation');

 const current=(await get(owner,alpha)).organization;
 const changes=await Promise.allSettled([
  run(owner,{action:'settings',orgId:alpha,revision:current.revision,name:'Race one',description:''}),
  run(owner,{action:'settings',orgId:alpha,revision:current.revision,name:'Race two',description:''})
 ]);
 assert.equal(changes.filter(x=>x.status==='fulfilled').length,1);assert.equal(changes.find(x=>x.status==='rejected').reason.code,'CONFLICT');
 const before=(await get(owner,alpha)).organization;let checked=0;
 const late=createCollaborationStore({pool,verifyLiveSession:async(conn,i)=>(++checked===1)&&await verify(conn,i)});
 await denied(()=>late.run(owner,{action:'settings',orgId:alpha,revision:before.revision,name:'Must roll back',description:''}));
 assert.deepEqual((await get(owner,alpha)).organization,before);
 active.delete(owner.sessionId);await denied(()=>get(owner,alpha));active.add(owner.sessionId);
 await denied(()=>run({...owner,mfaAt:Date.now()-300001},{action:'list'}));
 await denied(()=>run({...owner,expiresAt:Date.now()-1},{action:'list'}));
 let checks=0;await denied(()=>store.run(owner,{action:'settings',orgId:alpha,revision:before.revision,name:'Cancelled',description:''},()=>++checks<3));
 assert.deepEqual((await get(owner,alpha)).organization,before);
 console.log('PASS optimistic concurrency, final live-session rollback, revoked/expired MFA and aborted mutation');

 const capped=(await run(owner,{action:'create',slug:'capacity-org',name:'Capacity fixture',description:''})).orgId;
 const capMember=users.find(x=>x!==owner),capRecipient=users.find(x=>x!==owner&&x!==capMember);
 const acceptedCap=await invite(owner,capped,capMember);await run(capMember,{action:'accept',token:acceptedCap.token});
 const pendingCap=await invite(owner,capped,capRecipient);
 const capTeam=(await edit(owner,capped,'create_team',{slug:'capacity-team',name:'Capacity team'})).teamId;
 await edit(owner,capped,'team_member',{teamId:capTeam,subjectId:capMember.ownerId,role:'developer'});
 const capStart=(await get(owner,capped)).organization.revision;
 // Saturate only this disposable fixture's ordinary history while preserving
 // one audit row per revision. The reserved tail must still remove authority.
 await admin.query("insert into studio_collab_private.audit(org_id,revision,actor,action) select $1,n,$2,'settings' from generate_series($3::int,2048) n",[capped,owner.ownerId,capStart+1]);
 await admin.query("update studio_collab_private.organizations set revision=2048 where id=$1",[capped]);
 await assert.rejects(()=>edit(owner,capped,'settings',{name:'Over ordinary quota',description:''}),{code:'CAPACITY'});
 await assert.rejects(()=>edit(owner,capped,'member_role',{subjectId:capMember.ownerId,role:'owner',confirmation:'capacity-org'}),{code:'CAPACITY'});
 await assert.rejects(()=>edit(owner,capped,'leave'),{code:'INVALID_ARGUMENTS'});
 await edit(owner,capped,'remove_team_member',{teamId:capTeam,subjectId:capMember.ownerId});
 await edit(owner,capped,'revoke_invitation',{inviteId:pendingCap.inviteId});
 await edit(owner,capped,'remove_member',{subjectId:capMember.ownerId});
 await edit(owner,capped,'delete_team',{teamId:capTeam});
 await denied(()=>get(capMember,capped));await denied(()=>run(capRecipient,{action:'accept',token:pendingCap.token}));
 assert.equal((await get(owner,capped)).organization.revision,2052);
 await assert.rejects(()=>edit(owner,capped,'leave'),{code:'INVALID_ARGUMENTS'});
 console.log('PASS ordinary history saturation preserves bounded membership/invitation/team revocation and last-owner protection');

 const raw=await pool.connect();
 try{
  await raw.query('begin');await raw.query('set local role studio_collab_runtime');
  await assert.rejects(()=>raw.query('select * from studio_collab_private.invitations'),{code:'42501'});await raw.query('rollback');
  await raw.query('begin');await raw.query('set local role studio_collab_runtime');
  await assert.rejects(()=>raw.query("update studio_collab_private.memberships set role='owner'"),{code:'42501'});await raw.query('rollback');
  await raw.query('begin');await raw.query('set local role studio_collab_runtime');
  await assert.rejects(()=>raw.query('set local role studio_collab_owner'),{code:'42501'});await raw.query('rollback');
  await raw.query('begin');await raw.query('set local role studio_collab_runtime');
  await assert.rejects(()=>raw.query("select studio_collab_private.command('list','{}')"),{code:'42501'});await raw.query('rollback');
 }finally{raw.release()}
 for(const [introduce,restore] of [
  ['alter table studio_collab_private.memberships disable row level security','alter table studio_collab_private.memberships enable row level security'],
  ['grant select on studio_collab_private.invitations to studio_collab_runtime','revoke select on studio_collab_private.invitations from studio_collab_runtime'],
  ['alter role studio_collab_runtime_backend inherit','alter role studio_collab_runtime_backend noinherit'],
  ['alter role studio_collab_owner bypassrls','alter role studio_collab_owner nobypassrls'],
  ['grant execute on function studio_collab_private.actor() to studio_collab_runtime_backend','revoke execute on function studio_collab_private.actor() from studio_collab_runtime_backend'],
  ['grant execute on function studio_collab_private.command(text,jsonb) to studio_collab_runtime_backend','revoke execute on function studio_collab_private.command(text,jsonb) from studio_collab_runtime_backend'],
  ['grant execute on function studio_collab_private.actor() to public','revoke execute on function studio_collab_private.actor() from public']
 ]){
  await admin.query(introduce);await denied(()=>run(owner,{action:'list'}));await admin.query(restore);
 }
 assert.equal((await admin.query("select count(*)=6 and bool_and(relrowsecurity and relforcerowsecurity) as ok from pg_class where relnamespace='studio_collab_private'::regnamespace and relkind='r'")).rows[0].ok,true);
 assert.equal((await admin.query("select not exists(select from studio_collab_private.organizations o where o.revision<>(select count(*) from studio_collab_private.audit a where a.org_id=o.id)) as ok")).rows[0].ok,true);
 assert.equal((await admin.query("select count(*)=0 as ok from studio_repo_private.repositories")).rows[0].ok,true);
 console.log('PASS FORCE RLS and least-privilege catalog, direct table/role denial, audit continuity and unrelated repository preservation');

 for(const user of users)Object.assign(user,{mfaAt:Date.now(),expiresAt:Date.now()+240000});
 await collaborationBrowserAcceptance({store,users,active});
 const counts=(await admin.query("select (select count(*) from studio_collab_private.organizations)::int as organizations,(select count(*) from studio_collab_private.audit)::int as audit")).rows[0];
 const disabled=createCollaborationApp();
 for(const path of ['/organizations','/collaboration.js','/collaboration.css','/api/collaboration'])
  assert.equal((await disabled(new Request('https://studio.veyrost.com'+path))).status,503);
 await pool.end();pool=null;
 await admin.query('alter role studio_collab_runtime_backend nologin');
 const refused=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:secret,max:1,connectionTimeoutMillis:3000});
 try{await assert.rejects(()=>refused.query('select 1'),{code:'28000'})}finally{await refused.end()}
 assert.deepEqual((await admin.query("select (select count(*) from studio_collab_private.organizations)::int as organizations,(select count(*) from studio_collab_private.audit)::int as audit")).rows[0],counts);
 console.log('PASS rollback rehearsal: disabled routes, drained pool, NOLOGIN denial and retained records');
 console.log('PASS collaboration source acceptance; no production data, invitations or provider writes');
}finally{await pool?.end();await admin.end()}
