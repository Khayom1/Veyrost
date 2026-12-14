import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createDiscussionStore} from '../studio/discussion-store.mjs';
import {createProjectStore} from '../studio/project-store.mjs';
import {createInboxStore} from '../studio/inbox-store.mjs';
import {createStudioInboxBackend} from '../studio/inbox-app.mjs';
import {inboxBrowserAcceptance} from './studio-inbox-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-inbox-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') name")).rows[0].name,'studio-inbox-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});let pool;
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 for(const name of ['collaboration','project','discussion','inbox'])await admin.query(readFileSync('studio/'+name+'-schema.sql','utf8'));
 const secret=randomBytes(32).toString('hex');
 await admin.query("alter role studio_collab_runtime_backend login password '"+secret+"'");
 const poolConfig={...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:secret,max:2,enableChannelBinding:true,
  connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'};
 pool=new Pool(poolConfig);
 const makeUser=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=makeUser(),b=makeUser(),c=makeUser(),users=[a,b,c],active=new Set(users.map(x=>x.sessionId));
 const issuer='https://inbox-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const user of users)await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 const verify=async(conn,identity)=>active.has(identity.sessionId)&&(await conn.query("select current_setting('studio_repo.owner_id',true)=$1 as bound",[identity.ownerId])).rows[0].bound===true;
 const organizations=createCollaborationStore({pool,verifyLiveSession:verify}),discussions=createDiscussionStore({pool,verifyLiveSession:verify}),
  projects=createProjectStore({pool,verifyLiveSession:verify}),store=createInboxStore({pool,verifyLiveSession:verify});
 const org=(who,value)=>organizations.run(who,value),discuss=(who,value)=>discussions.run(who,value),project=(who,value)=>projects.run(who,value),
  inbox=(who,value)=>store.run(who,value);
 const getOrg=(who,id)=>org(who,{action:'get',orgId:id});
 const orgEdit=async(who,id,action,value={})=>org(who,{action,orgId:id,revision:(await getOrg(who,id)).organization.revision,...value});
 const alpha=(await org(a,{action:'create',slug:'alpha-inbox',name:'Alpha',description:''})).orgId;
 const beta=(await org(c,{action:'create',slug:'beta-inbox',name:'Beta',description:''})).orgId;
 const invite=async(recipient,role)=>{
  const made=await orgEdit(a,alpha,'invite',{recipient:recipient.ownerId,role,hours:24});
  await org(recipient,{action:'accept',token:made.token});
 };
 await invite(b,'developer');await invite(c,'reviewer');
 const team=(await orgEdit(a,alpha,'create_team',{slug:'private-team',name:'Private team'})).teamId;
 await orgEdit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'developer'});
 const channel=async(who,orgId,teamId,slug,name)=>(await discuss(who,{action:'create_channel',orgId,teamId,slug,name})).channelId;
 const general=await channel(a,alpha,null,'general-inbox','General <img src=x onerror=window.inboxXss=1>'),
  privateChannel=await channel(a,alpha,team,'private-inbox','Private team metadata'),
  betaChannel=await channel(c,beta,null,'beta-inbox','Beta secret metadata');
 const post=(who,channelId,body,parentId=null)=>discuss(who,{action:'post',channelId,parentId,body,idempotencyKey:randomUUID()});
 const first=await post(b,general,'BODY NEVER IN INBOX '+randomUUID()),second=await post(c,general,'SECOND PRIVATE BODY',first.messageId),
  privatePost=await post(b,privateChannel,'TEAM PRIVATE BODY'),foreignPost=await post(c,betaChannel,'BETA PRIVATE BODY');
 const projectId=(await project(a,{action:'create',orgId:alpha,name:'Shared inbox project',description:'Private project description'})).projectId;
 const board=who=>project(who,{action:'board',orgId:alpha,projectId,after:0,query:'',status:''});
 const edit=async(who,action,value={})=>project(who,{action,orgId:alpha,projectId,revision:(await board(who)).project.revision,...value});
 const issue=(await edit(b,'create_issue',{title:'Inbox issue <svg onload=window.inboxXss=1>',body:'ISSUE BODY NOT INCLUDED',
  status:'backlog',priority:'normal',assignee:null,milestoneId:null,labelIds:[]})).issueId;
 await edit(c,'comment',{issueId:issue,body:'COMMENT BODY NOT INCLUDED'});
 const list=(who,values={})=>inbox(who,{action:'list',orgId:alpha,kind:'all',query:'',unreadOnly:false,cursor:null,...values});
 const mark=(who,kind,sourceId,position,values={})=>inbox(who,{action:'mark',orgId:alpha,kind,sourceId,position,expectedSubject:who.ownerId,...values});
 const deny=work=>assert.rejects(work,{code:'ACCESS_DENIED'});
 assert.deepEqual((await inbox(a,{action:'organizations'})).organizations.map(x=>x.id),[alpha]);
 await deny(()=>list(a,{orgId:beta}));await deny(()=>mark(a,'discussion',betaChannel,foreignPost.seq,{orgId:beta}));
 let view=await list(a);assert.equal(view.items.length,5);assert.equal(view.unreadCount,5);
 assert.ok(view.items.some(x=>x.sourceId===privateChannel));assert.ok(!JSON.stringify(view).includes('PRIVATE BODY'));
 for(const forbidden of ['ISSUE BODY','COMMENT BODY',b.ownerId,c.ownerId,'description','author','email'])assert.ok(!JSON.stringify(view).includes(forbidden),forbidden);
 const reviewerView=await list(c);assert.ok(!reviewerView.items.some(x=>x.sourceId===privateChannel));
 assert.equal((await list(c,{query:'Private team metadata'})).items.length,0);
 await deny(()=>mark(c,'discussion',privateChannel,privatePost.seq));
 await deny(()=>mark(a,'discussion',general,128));await deny(()=>mark(a,'project',projectId,1));
 console.log('PASS inbox metadata persistence, three identities/two organizations, private-team filtering and body/profile/author omission');

 await mark(a,'discussion',general,first.seq);
 const initialReceipt=(await admin.query('select * from studio_inbox_private.first_reads where subject_id=$1 and source_id=$2',[a.ownerId,general])).rows[0];
 const races=await Promise.all([mark(a,'discussion',general,second.seq),mark(a,'discussion',general,first.seq)]);
 assert.ok(races.every(x=>x.position>=first.seq));
 const state=(await admin.query('select * from studio_inbox_private.read_state where subject_id=$1 and source_id=$2',[a.ownerId,general])).rows[0];
 assert.equal(state.position,second.seq);assert.equal(state.revision,2);assert.equal((await list(a)).unreadCount,3);
 assert.deepEqual((await admin.query('select * from studio_inbox_private.first_reads where subject_id=$1 and source_id=$2',[a.ownerId,general])).rows,[initialReceipt]);
 await assert.rejects(()=>mark(b,'discussion',general,second.seq,{expectedSubject:a.ownerId}),{code:'CONFLICT'});
 assert.equal((await admin.query('select count(*)::int n from studio_inbox_private.read_state where subject_id=$1',[b.ownerId])).rows[0].n,0);
 const readItems=(await list(a,{unreadOnly:true})).items;assert.ok(readItems.every(x=>!x.read));
 await admin.query('begin');
 try{
  await assert.rejects(()=>admin.query('update studio_inbox_private.first_reads set initial_position=2 where subject_id=$1',[a.ownerId]),{code:'42501'});
 }finally{await admin.query('rollback')}
 await assert.rejects(()=>admin.query('update studio_inbox_private.read_state set position=1,revision=3 where subject_id=$1',[a.ownerId]),{code:'42501'});
 console.log('PASS monotonic concurrent and repeated acknowledgements, immutable first receipt, unread counts and stale-account comparison');

 await discuss(a,{action:'block',orgId:alpha,subjectId:b.ownerId});
 let muted=await list(a);assert.ok(!muted.items.some(x=>x.sourceId===privateChannel||x.targetId===first.messageId||x.action==='create_issue'));
 assert.equal((await list(a,{query:'Inbox issue'})).items.length,1); // C comment remains, B issue creation is hidden.
 await deny(()=>mark(a,'discussion',privateChannel,privatePost.seq));
 await discuss(a,{action:'unblock',orgId:alpha,subjectId:b.ownerId});
 await orgEdit(a,alpha,'remove_team_member',{teamId:team,subjectId:b.ownerId});
 assert.equal((await list(b,{query:'Private team metadata'})).items.length,0);
 await deny(()=>mark(b,'discussion',privateChannel,privatePost.seq));
 await orgEdit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'developer'});
 // Deleted messages disappear from activity rows, search and counts, while read
 // evidence is retained. Reply visibility follows existing per-author hiding.
 await discuss(b,{action:'tombstone',channelId:privateChannel,messageId:privatePost.messageId,revision:1});
 assert.ok(!(await list(a)).items.some(x=>x.targetId===privatePost.messageId));
 assert.equal((await list(a,{query:'Private team metadata'})).unreadCount,(await list(a)).unreadCount);
 const privateSecond=await post(a,privateChannel,'Only team members may see this activity');
 assert.ok((await list(b)).items.some(x=>x.targetId===privateSecond.messageId));
 assert.ok(!(await list(c)).items.some(x=>x.targetId===privateSecond.messageId));
 console.log('PASS current author hiding, current team membership, tombstone suppression and private counts');

 // Synthetic historical rows keep producer spam budgets intact while exercising
 // a full page with maximum escaped titles and microsecond cursor ties.
 const escaped='"'.repeat(40)+'\\'.repeat(40);
 await admin.query('update studio_discussion_private.channels set name=$1,next_seq=32 where id=$2',[escaped,general]);
 await admin.query("insert into studio_discussion_private.messages(org_id,channel_id,seq,author,request_key,request_hash,body,created_at) select $1,$2,n,$3,gen_random_uuid(),repeat('a',64),'PERSISTED BODY NOT INCLUDED','2026-12-14T12:00:00.123456Z'::timestamptz from generate_series(3,32) n",[alpha,general,b.ownerId]);
 const seen=new Set();let cursor=null,pageCount=0;
 do{
  const page=await list(a,{kind:'discussion',cursor});assert.ok(Buffer.byteLength(JSON.stringify(page))<65536);assert.ok(page.items.length<=20);
  for(const item of page.items){const key=item.kind+':'+item.sourceId+':'+item.position;assert.ok(!seen.has(key));seen.add(key);assert.match(item.at,/Z$/)}
  cursor=page.nextCursor;pageCount++;assert.ok(pageCount<5);
 }while(cursor);
 assert.equal([...seen].filter(x=>x.startsWith('discussion:'+general+':')).length,32);assert.equal(pageCount,2);
 assert.equal((await list(a,{query:'.*%literal'})).items.length,0);
 await admin.query("update studio_discussion_private.channels set name='General <img src=x onerror=window.inboxXss=1>' where id=$1",[general]);
 console.log('PASS bounded complete keyset pages, exact microsecond ties, literal search and worst escaped title response');

 let proofs=0;
 const finalDenied=createInboxStore({pool,verifyLiveSession:async(conn,i)=>{proofs++;return proofs===1&&verify(conn,i)}});
 const prior=(await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n;
 await deny(()=>finalDenied.run(a,{action:'mark',orgId:alpha,kind:'project',sourceId:projectId,position:2,expectedSubject:a.ownerId}));
 assert.equal((await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n,prior);
 active.delete(a.sessionId);await deny(()=>list(a));active.add(a.sessionId);
 await deny(()=>inbox({...a,expiresAt:Date.now()-1},{action:'organizations'}));
 console.log('PASS expired/revoked sessions and final-live-proof rollback preserve private state');

 // The two-connection database role limit remains unchanged. Exercise each
 // independent writer while an admitted inbox read holds its final proof.
 async function orderedWriter(label,lockId,write){
  let entered,release,calls=0,done=false;
  const atProof=new Promise(resolve=>{entered=resolve}),gate=new Promise(resolve=>{release=resolve});
  const held=createInboxStore({pool,verifyLiveSession:async(conn,i)=>{
   if(++calls===2){
    const locks=(await conn.query("select classid::bigint n,mode from pg_locks where pid=pg_backend_pid() and locktype='advisory' and granted")).rows;
    for(const n of [87125904,87125906,87125905,87125916])assert.ok(locks.some(x=>Number(x.n)===n&&x.mode==='ShareLock'),label+' lock '+n);
    entered();await gate;
   }
   return verify(conn,i);
  }});
  const reading=held.run(a,{action:'list',orgId:alpha,kind:'all',query:'',unreadOnly:false,cursor:null});
  await atProof;
  const writing=write().then(value=>{done=true;return value});
  let waiting=false;
  for(let n=0;n<50;n++){
   waiting=(await admin.query("select exists(select from pg_locks where locktype='advisory' and classid::bigint=$1 and not granted) waiting",[lockId])).rows[0].waiting;
   if(waiting)break;await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(waiting,true,label+' must wait on its shared source lock');assert.equal(done,false);
  release();const before=await reading;await writing;assert.equal(done,true);return before;
 }
 await orderedWriter('membership',87125904,()=>orgEdit(a,alpha,'remove_member',{subjectId:b.ownerId}));
 await deny(()=>list(b));await deny(()=>mark(b,'discussion',general,second.seq));
 await invite(b,'developer');await orgEdit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'developer'});
 const beforeMute=await orderedWriter('author hiding',87125906,()=>discuss(a,{action:'block',orgId:alpha,subjectId:c.ownerId}));
 assert.equal((await list(a)).unreadCount,beforeMute.unreadCount-1);
 assert.ok(!(await list(a,{kind:'project'})).items.some(x=>x.action==='comment'));
 await discuss(a,{action:'unblock',orgId:alpha,subjectId:c.ownerId});
 const beforeProject=await orderedWriter('project event',87125905,()=>edit(b,'comment',{issueId:issue,body:'Ordered project body stays private'}));
 const projectPosition=(await board(a)).project.revision;
 assert.ok(!beforeProject.items.some(x=>x.kind==='project'&&x.position===projectPosition));
 assert.ok((await list(a,{kind:'project'})).items.some(x=>x.position===projectPosition));
 assert.equal((await list(a)).unreadCount,beforeProject.unreadCount+1);
 await orderedWriter('read watermark',87125916,()=>mark(a,'discussion',general,32));
 assert.ok(!(await list(a,{unreadOnly:true})).items.some(x=>x.sourceId===general));
 console.log('PASS collaboration-first lock order and actual membership/mute/project/read-state races finish without deadlock or stale authorization');

 const connection=await pool.connect();
 try{
  await connection.query('begin');await connection.query('set local role studio_collab_runtime');
  await assert.rejects(()=>connection.query('select * from studio_inbox_private.read_state'),{code:'42501'});
  await connection.query('rollback');
 }finally{connection.release()}
 await admin.query('grant select(position) on studio_inbox_private.read_state to studio_collab_runtime');
 await deny(()=>list(a));await admin.query('revoke select(position) on studio_inbox_private.read_state from studio_collab_runtime');
 await admin.query('grant execute on function studio_inbox_private.visible_events(uuid,uuid,text) to studio_collab_runtime_backend');
 await deny(()=>list(a));await admin.query('revoke execute on function studio_inbox_private.visible_events(uuid,uuid,text) from studio_collab_runtime_backend');
 for(const relation of ['studio_inbox_private.read_state','studio_project_private.issues','studio_discussion_private.messages']){
  await admin.query('alter table '+relation+' no force row level security');await deny(()=>list(a));
  await admin.query('alter table '+relation+' force row level security');
 }
 assert.equal((await admin.query("select count(*)::int n,bool_and(relrowsecurity and relforcerowsecurity) safe from pg_class where relnamespace='studio_inbox_private'::regnamespace and relkind='r'")).rows[0].n,2);
 assert.equal((await admin.query("select bool_and(relrowsecurity and relforcerowsecurity) safe from pg_class where relnamespace='studio_inbox_private'::regnamespace and relkind='r'")).rows[0].safe,true);
 console.log('PASS two FORCE RLS tables, runtime direct-table denial and source/column/helper grant drift gates');

 // Direct function calls must reject discussion positions beyond128, even
 // when the JavaScript validator is deliberately bypassed by this fixture.
 for(const value of [
  {action:'mark',orgId:alpha,kind:'discussion',sourceId:general,position:129,expectedSubject:a.ownerId},
  {action:'list',orgId:alpha,kind:'all',query:'',unreadOnly:false,cursor:{at:'2026-12-14T12:00:00.123456Z',kind:'discussion',sourceId:general,position:129}}
 ]){
  const raw=await pool.connect();
  try{
   await raw.query('begin');await raw.query('set local role studio_collab_runtime');
   await raw.query("select set_config('studio_collab.subject_id',$1,true),set_config('studio_repo.owner_id',$1,true),set_config('studio_collab.session_id',$2,true),set_config('studio_collab.expires_at',$3,true),set_config('studio_collab.mfa_at',$4,true)",
    [a.ownerId,a.sessionId,String(a.expiresAt),String(a.mfaAt)]);
   const {action,...input}=value;
   await assert.rejects(()=>raw.query('select studio_inbox_private.command($1,$2::jsonb)',[action,JSON.stringify(input)]),{code:'22023'});
  }finally{await raw.query('rollback');raw.release()}
 }
 let getterCalls=0;
 for(const error of [{code:'constructor'},{code:'__proto__'},Object.create({code:'ACCESS_DENIED'}),
  Object.defineProperty({},'code',{get(){getterCalls++;throw Error('Private callback details')}}),
  new Proxy({},{getOwnPropertyDescriptor(){throw Error('Private callback details')}})]){
  const throwing=createInboxStore({pool,verifyLiveSession:async()=>{throw error}});
  await assert.rejects(()=>throwing.run(a,{action:'organizations'}),{code:'UNAVAILABLE'});
 }
 assert.equal(getterCalls,0);
 console.log('PASS direct SQL discussion bounds and safe own-string errors reject accessor/prototype traps');

 const resumptions=[],lateChecks=[];
 const hanging=createInboxStore({pool,verifyLiveSession:async conn=>{
  await new Promise(resolve=>{resumptions.push(resolve)});
  let rejected=false;try{await conn.query('select 1')}catch{rejected=true}lateChecks.push(rejected);return true;
 }});
 const hungBatch=()=>[hanging.run(a,{action:'organizations'}),hanging.run(b,{action:'organizations'})];
 for(let n=0;n<2;n++){
  const results=await Promise.allSettled(hungBatch());
  assert.equal(results.filter(x=>x.status==='rejected'&&x.reason.code==='UNAVAILABLE').length,2);
  assert.equal(hanging.activeCommands,0);assert.equal(hanging.pendingHostWork,(n+1)*2);
 }
 await assert.rejects(()=>hanging.run(a,{action:'organizations'}),{code:'CAPACITY'});
 assert.equal(resumptions.length,4);hanging.stop();assert.equal(hanging.pendingHostWork,4);
 for(const resume of resumptions)resume();
 for(let n=0;n<100&&hanging.pendingHostWork;n++)await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(hanging.pendingHostWork,0);assert.deepEqual(lateChecks,[true,true,true,true]);
 await assert.rejects(()=>hanging.run(a,{action:'organizations'}),{code:'UNAVAILABLE'});
 console.log('PASS four retained timed-out live proofs block further callbacks and late continuations cannot reuse destroyed connections');

 let atFinal,releaseFinal,stopProofs=0;
 const finalEntered=new Promise(resolve=>{atFinal=resolve}),finalGate=new Promise(resolve=>{releaseFinal=resolve});
 const stopping=createStudioInboxBackend({enabled:true,pool,admit:async()=>true,gateway:{
  verifyBrowserSession:async()=>a,verifyLiveSession:async(conn,i)=>{if(++stopProofs===2){atFinal();await finalGate}return verify(conn,i)}
 }});
 const rowsBeforeStop=(await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n;
 const stopRequest=stopping.fetch(new Request('https://studio.veyrost.com/api/inbox',{method:'POST',
  headers:{Origin:'https://studio.veyrost.com','Content-Type':'application/json'},
  body:JSON.stringify({action:'mark',orgId:alpha,kind:'project',sourceId:projectId,position:2,expectedSubject:a.ownerId})}));
 await finalEntered;assert.equal(stopping.activeRequests,1);assert.equal(stopping.activeStoreCommands,1);assert.equal(stopping.pendingHostWork,1);
 stopping.stop();assert.equal((await stopping.fetch(new Request('https://studio.veyrost.com/inbox'))).status,503);
 assert.equal(stopping.pendingHostWork,1);releaseFinal();assert.equal((await stopRequest).status,403);
 assert.equal(stopping.activeRequests,0);assert.equal(stopping.activeStoreCommands,0);assert.equal(stopping.pendingHostWork,0);
 assert.equal((await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n,rowsBeforeStop);
 console.log('PASS one-way factory stop reaches admitted SQL final proof, rolls back marks and reports real drain counters');

 for(const user of users){user.mfaAt=Date.now();user.expiresAt=Date.now()+240000}
 const browserPost=await post(c,general,'Browser body is never an inbox payload');
 await inboxBrowserAcceptance({store,organizations,discussions,projects,users,active,alpha,beta,team,general,privateChannel,projectId,issue,browserPost,orgEdit,post});

 // Saturate retained global read receipts using synthetic existing metadata.
 // The fixture respects 100 organizations, 128 members/org, 32 memberships/user,
 // 8 channels/org and 256 global channels. No product quota or policy is changed.
 const capacityProject=(await project(a,{action:'create',orgId:alpha,name:'Capacity reserve source',description:''})).projectId;
 const capacityIssue=(await project(b,{action:'create_issue',orgId:alpha,projectId:capacityProject,revision:1,title:'Capacity target',body:'',
  status:'backlog',priority:'normal',assignee:null,milestoneId:null,labelIds:[]})).issueId;
 assert.ok(capacityIssue);
 const fixtureSubjects=[...users.map(x=>x.ownerId),...Array.from({length:125},()=>randomUUID())];
 await admin.query('insert into studio_identity_private.subjects(id,issuer) select unnest($1::uuid[]),$2 on conflict do nothing',[fixtureSubjects,issuer]);
 const fixtureOrgs=[alpha,beta,...Array.from({length:30},()=>randomUUID())];
 await admin.query("insert into studio_collab_private.organizations(id,slug,name,created_by) select x,'inbox-quota-'||n,'Retained inbox capacity source',($2::uuid[])[n] from unnest($1::uuid[]) with ordinality t(x,n)",[fixtureOrgs.slice(2),fixtureSubjects]);
 await admin.query("insert into studio_collab_private.memberships(org_id,subject_id,role,state) select o,s,'readonly','active' from unnest($1::uuid[]) o cross join unnest($2::uuid[]) s on conflict(org_id,subject_id) do nothing",[fixtureOrgs,fixtureSubjects]);
 // Give each extra organization one owner, distributed below the eight-owner cap.
 await admin.query("update studio_collab_private.memberships m set role='owner' from unnest($1::uuid[]) with ordinality t(o,n) where m.org_id=t.o and m.subject_id=($2::uuid[])[n]",[fixtureOrgs.slice(2),fixtureSubjects]);
 for(const orgId of fixtureOrgs){
  const count=(await admin.query('select count(*)::int n from studio_discussion_private.channels where org_id=$1',[orgId])).rows[0].n;
  await admin.query("insert into studio_discussion_private.channels(org_id,slug,name,created_by,next_seq) select $1,'inbox-seed-'||n,'Retained channel source',$2,2 from generate_series($3::int,7) n",[orgId,a.ownerId,count]);
 }
 assert.equal((await admin.query('select count(*)::int n from studio_discussion_private.channels')).rows[0].n,256);
 // Historical source rows are real persisted messages. Both A and B authors
 // permit distinct viewers to have legitimate retained read positions.
 await admin.query("insert into studio_discussion_private.messages(org_id,channel_id,seq,author,request_key,request_hash,body,created_at) select d.org_id,d.id,n,case when n=1 then $1::uuid else $2::uuid end,gen_random_uuid(),repeat('b',64),'Historical bounded source',clock_timestamp()-interval '2 days' from studio_discussion_private.channels d cross join generate_series(1,2) n where not exists(select from studio_discussion_private.messages m where m.channel_id=d.id and m.seq=n)",[a.ownerId,b.ownerId]);
 const existing=(await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n;
 await admin.query("insert into studio_inbox_private.read_state(org_id,subject_id,kind,source_id,position) select d.org_id,s,'discussion',d.id,case when s=$2::uuid then 1 else 2 end from unnest($1::uuid[]) s cross join studio_discussion_private.channels d where not exists(select from studio_inbox_private.read_state r where r.subject_id=s and r.kind='discussion' and r.source_id=d.id) order by s,d.id limit $3",[fixtureSubjects,b.ownerId,32768-existing]);
 await admin.query('insert into studio_inbox_private.first_reads(org_id,subject_id,kind,source_id,initial_position) select r.org_id,r.subject_id,r.kind,r.source_id,r.position from studio_inbox_private.read_state r where not exists(select from studio_inbox_private.first_reads f where f.subject_id=r.subject_id and f.kind=r.kind and f.source_id=r.source_id)');
 assert.equal((await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n,32768);
 assert.equal((await admin.query('select count(*)::int n from studio_inbox_private.first_reads')).rows[0].n,32768);
 await assert.rejects(()=>mark(a,'project',capacityProject,2),{code:'CAPACITY'});
 const originalReceipt=(await admin.query('select * from studio_inbox_private.first_reads where subject_id=$1 and source_id=$2',[a.ownerId,general])).rows[0];
 await admin.query('update studio_discussion_private.channels set next_seq=128 where id=$1',[general]);
 await admin.query("insert into studio_discussion_private.messages(org_id,channel_id,seq,author,request_key,request_hash,body) values($1,$2,128,$3,gen_random_uuid(),repeat('c',64),'Capacity-control target')",[alpha,general,b.ownerId]);
 assert.equal((await mark(a,'discussion',general,128)).position,128);
 assert.equal((await mark(a,'discussion',general,128)).position,128);
 assert.equal((await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows[0].n,32768);
 assert.deepEqual((await admin.query('select * from studio_inbox_private.first_reads where subject_id=$1 and source_id=$2',[a.ownerId,general])).rows,[originalReceipt]);
 console.log('PASS actual 32768-source global capacity denies new receipts but retains idempotent advancement and immutable first acknowledgements');

 const beforeRollback=(await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows;
 await pool.end();pool=null;await admin.query('alter role studio_collab_runtime_backend nologin');
 const locked=new Pool({...poolConfig,max:1,connectionTimeoutMillis:2000});
 try{await assert.rejects(()=>locked.query('select 1'))}finally{await locked.end()}
 assert.equal((await createStudioInboxBackend().fetch(new Request('https://studio.veyrost.com/inbox'))).status,503);
 assert.deepEqual((await admin.query('select count(*)::int n from studio_inbox_private.read_state')).rows,beforeRollback);
 console.log('PASS disabled-route/NOLOGIN rollback retains source data and private read evidence; no production connection');
}finally{await pool?.end();await admin.end()}
