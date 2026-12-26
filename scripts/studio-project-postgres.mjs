import {readFileSync} from 'node:fs';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createStudioProjectBackend,createProjectApp} from '../studio/project-app.mjs';
import {createProjectStore} from '../studio/project-store.mjs';
import {projectBrowserAcceptance} from './studio-project-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-project-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-project-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});let pool;
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 await admin.query(readFileSync('studio/collaboration-schema.sql','utf8'));
 await admin.query(readFileSync('studio/project-schema.sql','utf8'));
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

 const projects=createProjectStore({pool,verifyLiveSession:verify});
 const org=(who,value)=>store.run(who,value),run=(who,value)=>projects.run(who,value);
 const getOrg=(who,id)=>org(who,{action:'get',orgId:id});
 const orgEdit=async(who,id,action,values={})=>org(who,{action,orgId:id,revision:(await getOrg(who,id)).organization.revision,...values});
 const alpha=(await org(a,{action:'create',slug:'alpha-projects',name:'Alpha',description:''})).orgId;
 const beta=(await org(c,{action:'create',slug:'beta-projects',name:'Beta',description:''})).orgId;
 async function inviteMember(who,id,recipient,role){
  const invited=await orgEdit(who,id,'invite',{recipient:recipient.ownerId,role,hours:24});
  await org(recipient,{action:'accept',token:invited.token});
 }
 await inviteMember(a,alpha,b,'developer');
 const make=async(who,orgId,name)=>(await run(who,{action:'create',orgId,name,description:'Shared work'})).projectId;
 const first=await make(a,alpha,'Real collaboration'),other=await make(c,beta,'Isolated beta');
 const board=(who,orgId=alpha,projectId=first,values={})=>run(who,{action:'board',orgId,projectId,after:0,query:'',status:'',...values});
 const edit=async(who,action,values={},orgId=alpha,projectId=first)=>run(who,{action,orgId,projectId,revision:(await board(who,orgId,projectId)).project.revision,...values});
 const issueValues=(values={})=>({title:'Fix bounds <img src=x onerror=alert(1)>',body:'literal needle.*\n<script>throw new Error("xss")</script>',
  status:'backlog',priority:'high',assignee:b.ownerId,milestoneId:null,labelIds:[],...values});
 const deny=fn=>assert.rejects(fn,{code:'ACCESS_DENIED'});
 await deny(()=>board(c));await deny(()=>board(a,beta,other));
 await deny(()=>run(b,{action:'create',orgId:alpha,name:'Forged manager',description:''}));
 const label=(await edit(a,'label',{labelId:null,name:'Security',color:'#3344aa'})).id;
 const milestone=(await edit(a,'milestone',{milestoneId:null,title:'First milestone',dueOn:'2027-01-10',closed:false})).id;
 const betaLabel=(await edit(c,'label',{labelId:null,name:'Secret beta',color:'#ab2345'},beta,other)).id;
 const betaMilestone=(await edit(c,'milestone',{milestoneId:null,title:'Private beta',dueOn:null,closed:false},beta,other)).id;
 await deny(()=>edit(b,'label',{labelId:null,name:'Forge',color:'#334455'}));
 await deny(()=>edit(b,'create_issue',issueValues({labelIds:[betaLabel]})));
 await deny(()=>edit(b,'create_issue',issueValues({milestoneId:betaMilestone})));
 await deny(()=>edit(b,'create_issue',issueValues({assignee:c.ownerId})));
 const created=await edit(b,'create_issue',issueValues({labelIds:[label],milestoneId:milestone})),issueId=created.issueId;
 const getIssue=(who,id=issueId,values={})=>run(who,{action:'issue',orgId:alpha,projectId:first,issueId:id,after:0,...values});
 assert.equal((await getIssue(a)).issue.author,b.ownerId);
 assert.equal((await board(a)).issues[0].id,issueId);
 assert.equal((await board(a,alpha,first,{query:'needle.*'})).issues.length,1);
 assert.equal((await board(a,alpha,first,{query:'.*not-regex'})).issues.length,0);
 assert.equal((await board(a,alpha,first,{status:'done'})).issues.length,0);
 const filters=(assignment='',priority='',labelId=null,milestoneId=null)=>({assignment,priority,labelId,milestoneId});
 const filtered=(who,values={},options={})=>board(who,alpha,first,{filters:values,...options});
 assert.deepEqual((await filtered(b,filters('mine','high',label,milestone),{status:'backlog',query:'needle.*'})).issues.map(i=>i.id),[issueId]);
 assert.equal((await filtered(a,filters('mine','high',label,milestone))).issues.length,0);
 assert.equal((await filtered(b,filters('mine','urgent',label,milestone))).issues.length,0);
 assert.equal((await filtered(b,filters('mine','high',betaLabel,milestone))).issues.length,0);
 assert.equal((await filtered(b,filters('mine','high',label,betaMilestone))).issues.length,0);
 await deny(()=>filtered(c,filters('mine','high',label,milestone)));
 await deny(()=>board(a,beta,other,{filters:filters('', '',betaLabel,betaMilestone)}));
 await deny(()=>run(a,{action:'issue',orgId:alpha,projectId:other,issueId,after:0}));
 console.log('PASS shared PG persistence, role boundaries, literal search, cross-org/project/label/milestone/assignee denial');

 const snapshot=(await getIssue(b)).issue,rev=(await board(b)).project.revision;
 const concurrent=await Promise.allSettled([
  run(a,{action:'edit_issue',orgId:alpha,projectId:first,revision:rev,issueId,issueRevision:snapshot.revision,...issueValues({title:'Winner A',status:'active'})}),
  run(b,{action:'edit_issue',orgId:alpha,projectId:first,revision:rev,issueId,issueRevision:snapshot.revision,...issueValues({title:'Winner B',status:'review'})})
 ]);
 assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(concurrent.find(x=>x.status==='rejected').reason.code,'CONFLICT');
 await assert.rejects(()=>edit(b,'edit_issue',{issueId,issueRevision:snapshot.revision,...issueValues()}),{code:'CONFLICT'});
 await edit(b,'comment',{issueId,body:'First shared comment'});
 await deny(()=>edit(a,'edit_comment',{issueId,number:1,commentRevision:1,body:'Impersonation'}));
 await edit(b,'edit_comment',{issueId,number:1,commentRevision:1,body:'Edited by actual author'});
 await assert.rejects(()=>edit(b,'edit_comment',{issueId,number:1,commentRevision:1,body:'Stale'}),{code:'CONFLICT'});
 assert.equal((await getIssue(a)).comments[0].body,'Edited by actual author');
 await inviteMember(a,alpha,c,'readonly');
 await deny(()=>edit(c,'comment',{issueId,body:'Read-only write'}));
 await deny(()=>edit(c,'create_issue',issueValues()));
 await orgEdit(a,alpha,'member_role',{subjectId:c.ownerId,role:'reviewer',confirmation:'alpha-projects'});
 await edit(c,'comment',{issueId,body:'Independent review'});
 await deny(async()=>edit(c,'edit_issue',{issueId,issueRevision:(await getIssue(c)).issue.revision,...issueValues()}));
 console.log('PASS concurrent issue CAS, own-comment editing, readonly rejection and independent reviewer comments');

 // Bounded keyset pages return one look-ahead row; query applies before page.
 for(let n=0;n<34;n++)await edit(b,'create_issue',issueValues({title:'Paging '+String(n).padStart(2,'0'),body:'Page fixture',assignee:null}));
 const page1=await board(a);assert.equal(page1.issues.length,33);
 const page2=await board(a,alpha,first,{after:page1.issues[31].number});
 assert.equal(page2.issues.length,3);assert.equal(new Set([...page1.issues.slice(0,32),...page2.issues].map(i=>i.id)).size,35);
 await edit(b,'create_issue',issueValues({title:'Unique filtered issue after first page',status:'review',priority:'urgent',assignee:null}));
 const late=await filtered(a,filters('unassigned','urgent'),{status:'review'});
 assert.deepEqual(late.issues.map(i=>i.title),['Unique filtered issue after first page']);
 assert.equal(late.issues[0].number>page1.issues[32].number,true);
 console.log('PASS assignment, priority, label and milestone predicates combine before cursor paging; same actor and tenant are enforced');
 for(let n=0;n<17;n++)await edit(b,'comment',{issueId,body:'Page comment '+n});
 const comments=(await getIssue(a)).comments;assert.equal(comments.length,17);
 assert.equal((await getIssue(a,issueId,{after:comments[15].number})).comments.length,3);
 let checks=0;
 const finalDenied=createProjectStore({pool,verifyLiveSession:async(conn,i)=>++checks===1&&await verify(conn,i)});
 const before=(await board(a)).project.revision;
 await deny(()=>finalDenied.run(a,{action:'comment',orgId:alpha,projectId:first,revision:before,issueId,body:'Must roll back'}));
 assert.equal((await board(a)).project.revision,before);
 active.delete(b.sessionId);await deny(()=>board(b));active.add(b.sessionId);
 await deny(()=>projects.run({...b,mfaAt:Date.now()-300001},{action:'list',orgId:alpha}));
 await deny(()=>projects.run(b,{action:'list',orgId:alpha},()=>false));
 console.log('PASS keyset issue/comment pagination, final-live rollback, revoked session, stale MFA and cancellation');

 // A revocation in another transaction must wait for the admitted operation's
 // final proof, then deny every subsequent request, even using the old identity.
 let enter,release;
 const entered=new Promise(resolve=>{enter=resolve}),gate=new Promise(resolve=>{release=resolve});let calls=0,removed=false;
 const gated=createProjectStore({pool,verifyLiveSession:async(conn,i)=>{if(++calls===2){enter();await gate}return verify(conn,i)}});
 const operation=gated.run(b,{action:'comment',orgId:alpha,projectId:first,revision:(await board(b)).project.revision,issueId,body:'Ordered before revocation'});
 await entered;
 const removing=orgEdit(a,alpha,'remove_member',{subjectId:b.ownerId}).then(()=>{removed=true});
 await new Promise(resolve=>setTimeout(resolve,60));assert.equal(removed,false);
 release();await operation;await removing;await deny(()=>board(b));
 await deny(()=>edit(a,'create_issue',issueValues({assignee:b.ownerId})));
 const historical=(await getIssue(a)).issue;
 await edit(a,'edit_issue',{issueId,issueRevision:historical.revision,...issueValues({title:'Winner with historical assignee'})});
 assert.equal((await getIssue(a)).issue.assignee,b.ownerId);
 const unassigned=(await board(a)).issues.find(i=>i.assignee===null);
 await deny(()=>edit(a,'edit_issue',{issueId:unassigned.id,issueRevision:unassigned.revision,...issueValues({assignee:b.ownerId})}));
 await inviteMember(a,alpha,b,'developer');
 console.log('PASS membership revocation serialization and revoked assignee denial');

 const client=await pool.connect();
 try{
  await client.query('begin');await client.query('set local role studio_collab_runtime');
  await assert.rejects(()=>client.query('select * from studio_project_private.issues'),e=>e.code==='42501');
  await client.query('rollback');
 }finally{client.release()}
 await admin.query('grant select(title) on studio_project_private.issues to studio_collab_runtime');
 await deny(()=>board(a));await admin.query('revoke select(title) on studio_project_private.issues from studio_collab_runtime');
 await admin.query('grant execute on function studio_project_private.text_arg(jsonb,text,integer,integer,boolean) to studio_collab_runtime_backend');
 await deny(()=>board(a));await admin.query('revoke execute on function studio_project_private.text_arg(jsonb,text,integer,integer,boolean) from studio_collab_runtime_backend');
 await admin.query('alter table studio_project_private.issues no force row level security');
 await deny(()=>board(a));await admin.query('alter table studio_project_private.issues force row level security');
 assert.equal((await admin.query("select count(*)::int n,bool_and(relrowsecurity and relforcerowsecurity) safe from pg_class where relnamespace='studio_project_private'::regnamespace and relkind='r'")).rows[0].n,6);
 assert.equal((await admin.query("select bool_and(relrowsecurity and relforcerowsecurity) safe from pg_class where relnamespace='studio_project_private'::regnamespace and relkind='r'")).rows[0].safe,true);
 console.log('PASS actual runtime direct-table denial, column/function grant drift and FORCE RLS gate');

 const quota=await make(a,alpha,'Bounded archive');
 await admin.query('update studio_project_private.projects set revision=4000 where id=$1',[quota]);
 await assert.rejects(()=>edit(a,'create_issue',issueValues(),alpha,quota),{code:'CAPACITY'});
 await edit(a,'settings',{name:'Bounded archive',description:'Shared work',archived:true},alpha,quota);
 assert.equal((await board(a,alpha,quota)).project.archived,true);
 await assert.rejects(()=>edit(a,'settings',{name:'Bounded archive',description:'Shared work',archived:false},alpha,quota),{code:'CAPACITY'});
 const projectState=(await board(a)).project;
 await edit(a,'settings',{name:projectState.name,description:projectState.description,archived:true});
 await deny(()=>edit(b,'comment',{issueId,body:'Archived write'}));
 await edit(a,'settings',{name:projectState.name,description:projectState.description,archived:false});
 const audit=(await admin.query('select p.revision,count(e.*)::int n,min(e.revision) lo,max(e.revision) hi from studio_project_private.projects p join studio_project_private.events e on e.project_id=p.id where p.id=$1 group by p.id',[first])).rows[0];
 assert.equal(audit.revision,audit.n);assert.equal(audit.lo,1);assert.equal(audit.hi,audit.n);
 console.log('PASS bounded security archive reserve, archive/restore and contiguous audit');


 // Global byte accounting is exercised with synthetic historical rows in this
 // disposable database only. Two different project rows race for the same
 // remaining bytes; the losing command must roll back its body, audit and CAS.
 const budgetA=await make(a,alpha,'Budget A'),budgetB=await make(a,alpha,'Budget B');
 const makeBudgetIssue=async projectId=>(await edit(a,'create_issue',issueValues({title:'Budget target',body:'',assignee:null}),alpha,projectId)).issueId;
 const targetA=await makeBudgetIssue(budgetA),targetB=await makeBudgetIssue(budgetB);
 await admin.query("insert into studio_project_private.issues(org_id,project_id,number,title,body,status,priority,author) select $1,$2,n,'Historical budget fixture','','backlog','normal',$3 from generate_series(2,17) n",[alpha,budgetA,a.ownerId]);
 const seedIssues=(await admin.query('select id from studio_project_private.issues where project_id=$1 order by number',[budgetA])).rows.map(x=>x.id);
 const used=async()=>Number((await admin.query('select studio_project_private.stored_bytes() n')).rows[0].n);
 const limit=8388608,fullBody='🧭'.repeat(2000),unitBytes=Buffer.byteLength(fullBody);
 const available=limit-(await used())-3000,count=Math.floor(available/unitBytes);
 assert.ok(count>1000&&count<1088);
 await admin.query("insert into studio_project_private.comments(org_id,project_id,issue_id,number,author,body) select $1,$2,($3::uuid[])[((n-1)/64)+1],((n-1)%64)+1,$4,$5 from generate_series(1,$6::int) n",[alpha,budgetA,seedIssues,a.ownerId,fullBody,count]);
 const remainder=limit-(await used())-3000;
 if(remainder){
  const tail='🧭'.repeat(Math.floor(remainder/4))+['','a','é','€'][remainder%4];
  assert.equal(Buffer.byteLength(tail),remainder);
  await admin.query('insert into studio_project_private.comments(org_id,project_id,issue_id,number,author,body) values($1,$2,$3,$4,$5,$6)',[alpha,budgetA,seedIssues[Math.floor(count/64)],(count%64)+1,a.ownerId,tail]);
 }
 assert.equal(await used(),limit-3000);
 // Budget A's first issue is saturated with historical comments, so a fresh
 // target on the same project leaves both per-issue and global row quotas free.
 const freshTarget=(await admin.query("insert into studio_project_private.issues(org_id,project_id,number,title,body,status,priority,author) values($1,$2,18,'Race','','backlog','normal',$3) returning id",[alpha,budgetA,a.ownerId])).rows[0].id;
 const byteBefore=await used(),aBefore=(await board(a,alpha,budgetA)).project.revision,bBefore=(await board(a,alpha,budgetB)).project.revision;
 const races=await Promise.allSettled([
  run(a,{action:'comment',orgId:alpha,projectId:budgetA,revision:aBefore,issueId:freshTarget,body:'🧭'.repeat(500)}),
  run(b,{action:'comment',orgId:alpha,projectId:budgetB,revision:bBefore,issueId:targetB,body:'🧭'.repeat(500)})
 ]);
 assert.equal(races.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(races.find(x=>x.status==='rejected').reason.code,'CAPACITY');
 assert.equal(await used(),byteBefore+2000);assert.ok(await used()<=limit);
 assert.equal((await board(a,alpha,budgetA)).project.revision+(await board(a,alpha,budgetB)).project.revision,aBefore+bBefore+1);
 const seededProjects=[budgetA,budgetB];
 // Saturate the GLOBAL audit count separately. Archive remains possible after
 // ordinary writes refuse; it retains all issue/comment contents.
 for(let n=0;n<8;n++)seededProjects.push(await make(a,alpha,'Audit fixture '+n));
 const existingEvents=Number((await admin.query('select count(*) n from studio_project_private.events')).rows[0].n);
 const auditProjects=seededProjects.slice(2);
 await admin.query("insert into studio_project_private.events(org_id,project_id,revision,actor,action) select $1,($2::uuid[])[((n-1)/4095)+1],((n-1)%4095)+2,$3,'settings' from generate_series(1,$4::int) n",[alpha,auditProjects,a.ownerId,32768-existingEvents]);
 assert.equal(Number((await admin.query('select count(*) n from studio_project_private.events')).rows[0].n),32768);
 await assert.rejects(()=>edit(a,'label',{labelId:null,name:'Over global audit',color:'#112233'},alpha,budgetB),{code:'CAPACITY'});
 await edit(a,'settings',{name:'Budget B',description:'Shared work',archived:true},alpha,budgetB);
 assert.equal((await board(a,alpha,budgetB)).project.archived,true);
 assert.equal(Number((await admin.query('select count(*) n from studio_project_private.events')).rows[0].n),32769);
 await assert.rejects(()=>edit(a,'settings',{name:'Budget B',description:'Shared work',archived:false},alpha,budgetB),{code:'CAPACITY'});
 for(const table of ['events','comments','issues','labels','milestones'])await admin.query('delete from studio_project_private.'+table+' where project_id=any($1::uuid[])',[seededProjects]);
 await admin.query('delete from studio_project_private.projects where id=any($1::uuid[])',[seededProjects]);
 console.log('PASS global-byte two-project race admits one write, rolls back loser and reserves archive at global audit capacity');

 // The browser uses these actual stores; identity admission alone is synthetic.
 for(const user of users){user.mfaAt=Date.now();user.expiresAt=Date.now()+240000}
 await projectBrowserAcceptance({pool,verify,users,active,alpha,beta,first,other,issueId});
 const beforeRollback=await admin.query('select count(*)::int n from studio_project_private.issues');
 await pool.end();pool=null;
 await admin.query('alter role studio_collab_runtime_backend nologin');
 const locked=new Pool({...base,database:'veyrost_studio',user:'studio_collab_runtime_backend',password:secret,max:1,connectionTimeoutMillis:2000});
 try{await assert.rejects(()=>locked.query('select 1'))}finally{await locked.end()}
 const disabled=createStudioProjectBackend();assert.equal((await disabled.fetch(new Request('https://studio.veyrost.com/projects'))).status,503);
 assert.deepEqual((await admin.query('select count(*)::int n from studio_project_private.issues')).rows,beforeRollback.rows);
 console.log('PASS route/pool/NOLOGIN rollback retains shared records; no production connection');
}finally{
 await pool?.end();await admin.end();
}
