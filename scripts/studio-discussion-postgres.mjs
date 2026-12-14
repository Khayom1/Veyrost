import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createDiscussionStore} from '../studio/discussion-store.mjs';
import {createDiscussionApp} from '../studio/discussion-app.mjs';
import {discussionBrowserAcceptance} from './studio-discussion-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-discussion-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-discussion-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});let pool;
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 await admin.query(readFileSync('studio/collaboration-schema.sql','utf8'));
 await admin.query(readFileSync('studio/discussion-schema.sql','utf8'));
 const secret=randomBytes(32).toString('hex');
 await admin.query("alter role studio_collab_runtime_backend login password '"+secret+"'");
 pool=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:secret,max:2,
  enableChannelBinding:true,connectionTimeoutMillis:5000,query_timeout:6500,options:'-c search_path=pg_catalog'});
 const makeUser=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=makeUser(),b=makeUser(),c=makeUser(),users=[a,b,c],active=new Set(users.map(x=>x.sessionId));
 const issuer='https://discussion-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const user of users)await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 const verify=async(conn,i)=>active.has(i.sessionId)&&(await conn.query("select current_setting('studio_repo.owner_id',true)=$1 as bound",[i.ownerId])).rows[0].bound===true;
 const organizations=createCollaborationStore({pool,verifyLiveSession:verify}),store=createDiscussionStore({pool,verifyLiveSession:verify});
 const run=(who,v)=>store.run(who,v),org=(who,v)=>organizations.run(who,v);
 const getOrg=(who,id)=>org(who,{action:'get',orgId:id});
 const editOrg=async(who,id,action,values={})=>org(who,{action,orgId:id,revision:(await getOrg(who,id)).organization.revision,...values});
 const join=async(owner,orgId,recipient,role='developer')=>{
  const invitation=await editOrg(owner,orgId,'invite',{recipient:recipient.ownerId,role,hours:24});
  return org(recipient,{action:'accept',token:invitation.token});
 };
 const denied=fn=>assert.rejects(fn,{code:'ACCESS_DENIED'});
 const alpha=(await org(a,{action:'create',slug:'discussion-alpha',name:'Alpha',description:'Synthetic discussion fixture'})).orgId;
 const beta=(await org(c,{action:'create',slug:'discussion-beta',name:'Beta',description:'Independent organization'})).orgId;
 await join(a,alpha,b);await join(a,alpha,c,'reviewer');
 const team=(await editOrg(a,alpha,'create_team',{slug:'discussion-team',name:'Private team'})).teamId;
 await editOrg(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'maintainer'});
 const channel=async(who,orgId,slug,teamId=null)=>(await run(who,{action:'create_channel',orgId,teamId,slug,name:slug})).channelId;
 const general=await channel(a,alpha,'general-chat'),privateTeam=await channel(b,alpha,'team-chat',team),foreign=await channel(c,beta,'beta-chat');
 const list=(who,id)=>run(who,{action:'channels',orgId:id});
 const feed=(who,id,cursor=0,threadId=null)=>run(who,{action:'messages',channelId:id,cursor,threadId});
 const post=(who,id,body,parentId=null,key=randomUUID())=>run(who,{action:'post',channelId:id,parentId,body,idempotencyKey:key});
 await denied(()=>list(a,beta));await denied(()=>feed(b,foreign));await denied(()=>feed(c,privateTeam));
 assert.equal((await list(c,alpha)).channels.some(x=>x.id===privateTeam),false);
 assert.equal((await list(a,alpha)).channels.some(x=>x.id===privateTeam),true);
 await denied(()=>channel(c,alpha,'foreign-team',team));
 console.log('PASS three identities, two organizations, explicit administrator moderation and current team-channel boundaries');

 const requestKey=randomUUID(),rootMessage=await post(a,general,'Root message',null,requestKey);
 const ownerAudit=await run(a,{action:'audit',channelId:general});
 assert.ok(ownerAudit.audit.some(e=>e.action==='post'&&e.target===rootMessage.messageId));
 assert.equal(JSON.stringify(ownerAudit).includes('Root message'),false);
 const duplicate=await Promise.all([post(a,general,'Root message',null,requestKey),post(a,general,'Root message',null,requestKey)]);
 assert.ok(duplicate.every(x=>x.messageId===rootMessage.messageId));assert.equal((await feed(a,general)).messages.length,1);
 await assert.rejects(()=>post(a,general,'Different payload',null,requestKey),{code:'CONFLICT'});
 const reply=await post(b,general,'Reply from second identity',rootMessage.messageId);
 await post(b,privateTeam,'Private team content');await post(c,foreign,'Private beta content');
 await denied(()=>post(c,foreign,'Wrong parent',rootMessage.messageId));
 await denied(()=>post(b,general,'Nested reply',reply.messageId));
 assert.equal((await feed(b,general,0,rootMessage.messageId)).messages.length,2);
 assert.equal((await run(b,{action:'search',channelId:general,cursor:0,query:'second'})).messages[0].id,reply.messageId);
 await denied(()=>run(c,{action:'search',channelId:privateTeam,cursor:0,query:'Private'}));
 assert.equal((await list(a,alpha)).channels.find(x=>x.id===general).unread,1);
 await run(a,{action:'mark_read',channelId:general,cursor:reply.seq});
 await run(a,{action:'mark_read',channelId:general,cursor:0});
 assert.equal((await list(a,alpha)).channels.find(x=>x.id===general).unread,0);
 await assert.rejects(()=>run(a,{action:'mark_read',channelId:general,cursor:128}),{code:'INVALID_ARGUMENTS'});
 console.log('PASS durable one-use post idempotency, thread isolation, plain search and monotonic private unread cursor');

 const edits=await Promise.allSettled([
  run(a,{action:'edit',channelId:general,messageId:rootMessage.messageId,revision:1,body:'Edited one'}),
  run(a,{action:'edit',channelId:general,messageId:rootMessage.messageId,revision:1,body:'Edited two'})
 ]);
 assert.equal(edits.filter(x=>x.status==='fulfilled').length,1);assert.equal(edits.find(x=>x.status==='rejected').reason.code,'CONFLICT');
 await denied(()=>run(a,{action:'edit',channelId:general,messageId:reply.messageId,revision:1,body:'Owner cannot rewrite another author'}));
 await denied(()=>run(c,{action:'tombstone',channelId:general,messageId:reply.messageId,revision:1}));
 await run(a,{action:'tombstone',channelId:general,messageId:rootMessage.messageId,revision:2});
 const removed=(await feed(a,general)).messages[0];assert.equal(removed.body,null);assert.equal(removed.deleted,true);
 const retry=await post(a,general,'Root message',null,requestKey);assert.equal(retry.deleted,true);assert.equal(retry.messageId,rootMessage.messageId);
 assert.match((await admin.query('select body from studio_discussion_private.messages where id=$1',[rootMessage.messageId])).rows[0].body,/^Edited/);
 console.log('PASS author-only concurrent edit, explicit moderator deletion, retained tombstone and no resurrection on replay');

 const report=await run(c,{action:'report',channelId:general,messageId:reply.messageId,reason:'spam'});
 assert.equal((await run(c,{action:'report',channelId:general,messageId:reply.messageId,reason:'spam'})).reportId,report.reportId);
 assert.equal((await run(b,{action:'reports',channelId:general,cursor:0})).reports.length,0);
 assert.equal((await run(a,{action:'reports',channelId:general,cursor:0})).reports.length,1);
 await denied(()=>run(b,{action:'resolve_report',channelId:general,reportId:report.reportId,state:'resolved'}));
 await run(a,{action:'resolve_report',channelId:general,reportId:report.reportId,state:'resolved'});
 assert.equal((await run(c,{action:'reports',channelId:general,cursor:0})).reports[0].state,'resolved');
 await run(a,{action:'block',orgId:alpha,subjectId:b.ownerId});
 assert.equal((await feed(a,general)).messages.some(x=>x.author===b.ownerId),false);
 const hiddenSearch=await run(a,{action:'search',channelId:general,cursor:0,query:'second'});assert.equal(hiddenSearch.messages.length,0);assert.equal(hiddenSearch.nextCursor,hiddenSearch.latestSeq);
 assert.equal((await feed(c,general)).messages.some(x=>x.author===b.ownerId),true);
 await run(a,{action:'unblock',orgId:alpha,subjectId:b.ownerId});
 assert.equal((await feed(a,general)).messages.some(x=>x.author===b.ownerId),true);
 await denied(()=>run(b,{action:'audit',channelId:general}));
 console.log('PASS persisted private author hiding, report idempotency, moderator-only closure and metadata audit');

 await editOrg(a,alpha,'member_role',{subjectId:b.ownerId,role:'readonly',confirmation:'discussion-alpha'});
 await denied(()=>post(b,general,'Read-only denied'));
 await denied(()=>channel(b,alpha,'readonly-team',team));
 await denied(()=>run(b,{action:'edit',channelId:general,messageId:reply.messageId,revision:1,body:'Read-only edit denied'}));
 await editOrg(a,alpha,'member_role',{subjectId:b.ownerId,role:'developer',confirmation:'discussion-alpha'});
 await editOrg(a,alpha,'remove_team_member',{teamId:team,subjectId:b.ownerId});
 await denied(()=>feed(b,privateTeam));await denied(()=>run(b,{action:'search',channelId:privateTeam,cursor:0,query:'Private'}));
 assert.equal((await list(b,alpha)).channels.some(x=>x.id===privateTeam),false);
 await editOrg(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'maintainer'});
 await editOrg(a,alpha,'remove_member',{subjectId:b.ownerId});
 for(const value of [{action:'channels',orgId:alpha},{action:'messages',channelId:general,cursor:1,threadId:rootMessage.messageId},
  {action:'search',channelId:general,cursor:0,query:'Reply'},{action:'mark_read',channelId:general,cursor:2},
  {action:'reports',channelId:general,cursor:0}])await denied(()=>run(b,value));
 await join(a,alpha,b);
 await editOrg(a,alpha,'delete_team',{teamId:team});
 assert.equal((await list(b,alpha)).channels.some(x=>x.id===privateTeam),false);
 assert.equal((await list(c,alpha)).channels.some(x=>x.id===privateTeam),false);
 assert.equal((await feed(a,privateTeam)).messages[0].body,'Private team content');
 console.log('PASS read-only restriction, immediate team/membership revocation, search/thread pagination denial and no team declassification');

 let firstCheck,releaseRead,checks=0;
 const atFinal=new Promise(resolve=>{firstCheck=resolve}),release=new Promise(resolve=>{releaseRead=resolve});
 const held=createDiscussionStore({pool,verifyLiveSession:async(conn,i)=>{if(++checks===2){firstCheck();await release}return verify(conn,i)}});
 const reading=held.run(b,{action:'messages',channelId:general,cursor:0,threadId:null});await atFinal;
 let revoked=false;const removing=editOrg(a,alpha,'remove_member',{subjectId:b.ownerId}).then(v=>{revoked=true;return v});
 try{
  let waiting=false;
  for(let i=0;i<30&&!waiting;i++){
   waiting=(await admin.query("select exists(select from pg_stat_activity where usename='studio_collab_runtime_backend' and wait_event_type='Lock') as ok")).rows[0].ok;
   if(!waiting)await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(waiting,true);assert.equal(revoked,false);
 }finally{releaseRead()}
 assert.ok((await reading).messages.length);await removing;await denied(()=>feed(b,general));await join(a,alpha,b);
 let checksLate=0;const late=createDiscussionStore({pool,verifyLiveSession:async(conn,i)=>(++checksLate===1)&&await verify(conn,i)});
 const before=Number((await admin.query('select count(*) as n from studio_discussion_private.messages')).rows[0].n);
 await denied(()=>late.run(a,{action:'post',channelId:general,parentId:null,body:'Must roll back',idempotencyKey:randomUUID()}));
 assert.equal(Number((await admin.query('select count(*) as n from studio_discussion_private.messages')).rows[0].n),before);
 active.delete(b.sessionId);await denied(()=>feed(b,general));active.add(b.sessionId);
 await denied(()=>run({...a,mfaAt:Date.now()-300001},{action:'channels',orgId:alpha}));
 console.log('PASS SQL membership read ordering across connections, final live-session rollback and revoked or stale-MFA denial');

 await admin.query("update studio_discussion_private.messages set created_at=clock_timestamp()-interval '2 days'");
 const spam=await channel(a,alpha,'spam-budget');
 for(let i=0;i<6;i++)await post(a,spam,'Rate fixture '+i);
 await assert.rejects(()=>post(a,spam,'Seventh post denied'),{code:'CAPACITY'});
 await admin.query("update studio_discussion_private.messages set created_at=clock_timestamp()-interval '2 days'");
 const worstBody=('"\n\\').repeat(682)+'XY';assert.equal(Buffer.byteLength(worstBody),2048);
 const pages=await channel(a,alpha,'pagination');
 for(let i=0;i<32;i++){
  if(i%6===0)await admin.query("update studio_discussion_private.messages set created_at=clock_timestamp()-interval '2 days'");
  await post(a,pages,worstBody);
 }
 const firstPage=await feed(b,pages),secondPage=await feed(b,pages,firstPage.nextCursor);
 assert.equal(firstPage.messages.length,20);assert.equal(secondPage.messages.length,12);
 assert.ok(Buffer.byteLength(JSON.stringify(firstPage))<=131072);assert.ok(Buffer.byteLength(JSON.stringify(secondPage))<=131072);
 assert.equal(new Set([...firstPage.messages,...secondPage.messages].map(x=>x.id)).size,32);
 assert.equal((await feed(b,pages,secondPage.nextCursor)).messages.length,0);
 const pageInfo=(await list(a,alpha)).channels.find(x=>x.id===pages);
 await run(a,{action:'channel_settings',channelId:pages,revision:pageInfo.revision,name:'Pagination archived',archived:true});
 await denied(()=>post(a,pages,'Archived denied'));
 assert.equal((await feed(b,pages)).messages.length,20);
 console.log('PASS real post spam limit, bounded no-duplicate pagination and archived-channel read-only behavior');

 await join(c,beta,a);await join(c,beta,b);
 const reported=await channel(c,beta,'report-pages');
 for(let i=0;i<64;i++){
  if(i%6===0)await admin.query("update studio_discussion_private.messages set created_at=clock_timestamp()-interval '2 days'");
  if(i%8===0)await admin.query("update studio_discussion_private.reports set created_at=clock_timestamp()-interval '2 days'");
  const message=await post(c,reported,worstBody);
  await run(a,{action:'report',channelId:reported,messageId:message.messageId,reason:'other'});
  await run(b,{action:'report',channelId:reported,messageId:message.messageId,reason:'other'});
 }
 const moderatorCases=[],ownCases=[];
 for(const [actor,output,expected] of [[c,moderatorCases,128],[a,ownCases,64]]){
  let cursor=0,more=true;
  while(more){
   const page=await run(actor,{action:'reports',channelId:reported,cursor});
   assert.ok(page.reports.length<=20);assert.ok(Buffer.byteLength(JSON.stringify(page))<=131072);
   output.push(...page.reports);assert.ok(page.nextCursor>cursor||!page.more);cursor=page.nextCursor;more=page.more;
  }
  assert.equal(output.length,expected);assert.equal(new Set(output.map(x=>x.id)).size,expected);
 }
 assert.ok(ownCases.every(x=>x.reporter===a.ownerId));
 assert.equal((await run(b,{action:'reports',channelId:reported,cursor:0})).reports.every(x=>x.reporter===b.ownerId),true);
 console.log('PASS worst escaped UTF-8 message pages and 128 full-size reports stay within 128 KiB with complete owner/reporter pagination');


 const raw=await pool.connect();
 try{
  await raw.query('begin');await raw.query('set local role studio_collab_runtime');
  await assert.rejects(()=>raw.query('select body from studio_discussion_private.messages'),{code:'42501'});await raw.query('rollback');
  await raw.query('begin');await raw.query('set local role studio_collab_runtime');
  await assert.rejects(()=>raw.query('set local role studio_collab_owner'),{code:'42501'});await raw.query('rollback');
 }finally{raw.release()}
 for(const [introduce,restore] of [
  ['alter table studio_discussion_private.messages no force row level security','alter table studio_discussion_private.messages force row level security'],
  ['grant select on studio_discussion_private.messages to studio_collab_runtime','revoke select on studio_discussion_private.messages from studio_collab_runtime'],
  ['grant execute on function studio_discussion_private.command(text,jsonb) to public','revoke execute on function studio_discussion_private.command(text,jsonb) from public']
 ]){
  await admin.query(introduce);await denied(()=>feed(a,general));await admin.query(restore);
 }
 assert.equal((await admin.query("select count(*)=6 and bool_and(relrowsecurity and relforcerowsecurity) as ok from pg_class where relnamespace='studio_discussion_private'::regnamespace and relkind='r'")).rows[0].ok,true);
 console.log('PASS real TLS/SCRAM restricted roles, all six FORCE RLS tables, direct SQL denial and catalog drift rejection');

 await admin.query("update studio_discussion_private.messages set created_at=clock_timestamp()-interval '2 days'");
 for(const user of users)Object.assign(user,{mfaAt:Date.now(),expiresAt:Date.now()+240000});
 await discussionBrowserAcceptance({store,organizations,users,active,orgId:alpha});

 const keep=await post(a,general,'Capacity cancellation fixture');
 const reserveReport=await run(c,{action:'report',channelId:general,messageId:keep.messageId,reason:'other'});
 const count=Number((await admin.query('select count(*) as n from studio_discussion_private.audit where org_id=$1',[alpha])).rows[0].n);
 await admin.query("insert into studio_discussion_private.audit(org_id,actor,action) select $1,$2,'post' from generate_series($3::int,2048)",[alpha,a.ownerId,count+1]);
 await assert.rejects(()=>post(a,general,'Ordinary history full'),{code:'CAPACITY'});
 await run(a,{action:'tombstone',channelId:general,messageId:keep.messageId,revision:1});
 assert.equal((await feed(a,general)).messages.find(x=>x.id===keep.messageId).deleted,true);
 await run(a,{action:'block',orgId:alpha,subjectId:c.ownerId});
 await run(a,{action:'unblock',orgId:alpha,subjectId:c.ownerId});
 const archiveInfo=(await list(a,alpha)).channels.find(x=>x.id===general);
 await run(a,{action:'channel_settings',channelId:general,revision:archiveInfo.revision,name:archiveInfo.name,archived:true});
 assert.equal((await list(a,alpha)).channels.find(x=>x.id===general).archived,true);
 await run(a,{action:'resolve_report',channelId:general,reportId:reserveReport.reportId,state:'resolved'});
 assert.equal((await run(c,{action:'reports',channelId:general,cursor:0})).reports.find(x=>x.id===reserveReport.reportId).state,'resolved');
 assert.equal((await admin.query('select count(*)::int as n from studio_discussion_private.audit where org_id=$1',[alpha])).rows[0].n,2053);
 const totals=(await admin.query("select (select count(*) from studio_discussion_private.messages)::int as messages,(select count(*) from studio_discussion_private.audit)::int as audit")).rows[0];
 const disabled=createDiscussionApp();
 for(const path of ['/discussions','/discussion.js','/discussion.css','/api/discussions'])assert.equal((await disabled(new Request('https://studio.veyrost.com'+path))).status,503);
 await pool.end();pool=null;await admin.query('alter role studio_collab_runtime_backend nologin');
 const refused=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:secret,max:1,connectionTimeoutMillis:3000});
 try{await assert.rejects(()=>refused.query('select 1'),{code:'28000'})}finally{await refused.end()}
 assert.deepEqual((await admin.query("select (select count(*) from studio_discussion_private.messages)::int as messages,(select count(*) from studio_discussion_private.audit)::int as audit")).rows[0],totals);
 console.log('PASS ordinary history capacity preserves tombstones, mute/unmute, archive and report closure; disabled-route/drained-pool/NOLOGIN rollback retains records');
 console.log('PASS discussion source acceptance; no real conversations, provider writes, production activation or outbound delivery');
}finally{await pool?.end();await admin.end()}
