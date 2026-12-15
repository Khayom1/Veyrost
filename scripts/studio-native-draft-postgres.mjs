import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {createServer} from 'node:https';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createCollaborativeNativeGitStore} from '../studio/native-git-collaboration-store.mjs';
import {createNativeGitDraftStore} from '../studio/native-git-draft-store.mjs';
import {createNativeGitDraftBackend} from '../studio/native-git-draft-app.mjs';
import {createNativeGitGrants,createNativeGitService} from '../studio/native-git-service.mjs';
import {initialGitRepository,nativeGitDraft} from '../studio/native-git-process.mjs';
import {draftBrowserAcceptance} from './studio-native-draft-browser.mjs';
import {canonicalBranchAcceptance} from './studio-native-git-branch-acceptance.mjs';
const {Pool}=createRequire(import.meta.url)('pg'),[root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-native-draft-pg\.[A-Za-z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const cert=readFileSync(root+'/data/server.crt'),base={host:'127.0.0.1',port:Number(port),ssl:{ca:cert,rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-native-draft-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end();}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});
let pool,orgPool,server,clientRoot,app;
function run(file,args,{cwd,env}={}){
 return new Promise((resolve,reject)=>execFile(file,args,{cwd,env,timeout:20000,maxBuffer:8*1024*1024,encoding:'buffer'},
  (error,stdout,stderr)=>error?reject(Error('Synthetic '+file+' failed: '+stderr.toString().slice(0,600))):resolve(stdout)));
}
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 for(const name of ['native-git-storage','native-git-review','native-git-lifecycle','collaboration-schema',
  'project-schema','discussion-schema','profile-schema','native-git-collaboration','native-git-draft','native-git-branch'])
  await admin.query(readFileSync('studio/'+name+'.sql','utf8'));
 assert.equal((await admin.query("select count(*)::int n from pg_roles where rolname like 'studio_%' and rolcanlogin")).rows[0].n,0);
 const passwords={native:randomBytes(32).toString('hex'),org:randomBytes(32).toString('hex')};
 await admin.query("alter role studio_git_runtime_backend login password '"+passwords.native+"'");
 await admin.query("alter role studio_collab_runtime_backend login password '"+passwords.org+"'");
 const config={...base,database:'veyrost_studio',max:2,connectionTimeoutMillis:5000,query_timeout:6500,
  statement_timeout:5000,enableChannelBinding:true,options:'-c search_path=pg_catalog'};
 pool=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.native});
 orgPool=new Pool({...config,user:'studio_collab_runtime_backend',password:passwords.org});
 const debug={options:pool.options,async connect(){const c=await pool.connect(),query=c.query.bind(c);
  return {connection:c.connection,ssl:c.ssl,connectionParameters:c.connectionParameters,release:v=>c.release(v),
   async query(...args){try{return await query(...args)}catch(e){console.error('Fixture SQL:',e.code,e.message);throw e;}}};}};
 const make=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=make(),b=make(),c=make(),users={a,b,c},active=new Set(Object.values(users).map(v=>v.sessionId));
 const issuer='https://draft-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const user of Object.values(users))await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 const verify=async(connection,user)=>active.has(user.sessionId)&&
  (await connection.query("select current_setting('studio_repo.owner_id',true)=$1 as bound",[user.ownerId])).rows[0].bound===true;
 const native=createCollaborativeNativeGitStore({pool:debug,verifyLiveSession:verify}),draft=createNativeGitDraftStore({pool:debug,verifyLiveSession:verify});
 const org=createCollaborationStore({pool:orgPool,verifyLiveSession:verify});
 const orgGet=(user,id)=>org.run(user,{action:'get',orgId:id});
 const orgEdit=async(user,id,action,data={})=>org.run(user,{action,orgId:id,revision:(await orgGet(user,id)).organization.revision,...data});
 const alpha=(await org.run(a,{action:'create',slug:'draft-alpha',name:'Draft alpha',description:''})).orgId;
 const beta=(await org.run(c,{action:'create',slug:'draft-beta',name:'Draft beta',description:''})).orgId;
 const invite=await orgEdit(a,alpha,'invite',{recipient:b.ownerId,role:'developer',hours:1});await org.run(b,{action:'accept',token:invite.token});
 const team=(await orgEdit(a,alpha,'create_team',{slug:'draft-developers',name:'Draft developers'})).teamId;
 await orgEdit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'developer'});
 await assert.rejects(()=>orgGet(b,beta),{code:'ACCESS_DENIED'});
 const gateway={verifyBrowserSession:async header=>{
  const user=users[/^fixture=(a|b|c)$/.exec(header||'')?.[1]];return user&&active.has(user.sessionId)?user:null;
 },verifyLiveSession:verify};
 app=createNativeGitDraftBackend({enabled:true,isolated:true,pool:debug,gateway,admit:async()=>true});
 const request=(who,data,headers={})=>new Request('https://studio.veyrost.com/api/native-draft',{method:'POST',
  headers:{Origin:'https://studio.veyrost.com','Content-Type':'application/json',cookie:'fixture='+who,...headers},body:JSON.stringify(data)});
 async function api(who,data,status=200){const r=await app.fetch(request(who,data)),value=await r.json();
  assert.equal(r.status,status,'Draft API '+who+' '+data.action+' '+(value.error||''));return value;}
 const raw=(kind,path,content=null,target=null)=>({id:randomUUID(),kind,path,target,content});
 const open=async(who,id,ref='refs/heads/work')=>{
  const repo=await native.get(users[who],id);return api(who,{action:'open',repositoryId:id,revision:repo.revision,ref,oid:repo.refs[ref]});
 };
 const get=(who,id)=>api(who,{action:'get',draftId:id});
 const edit=async(who,id,changes)=>{const saved=await get(who,id);return api(who,{action:'save',draftId:id,revision:saved.draft.revision,changes});};
 const stage=async(who,id,changeId,staged=true)=>{const saved=await get(who,id);return api(who,{action:'stage',draftId:id,revision:saved.draft.revision,changeId,staged});};
 const acl=async(action,repositoryId,extra={})=>{
  const value=await native.collaborate(a,{action:'accessView',repositoryId},()=>true);
  return native.collaborate(a,{action,repositoryId,accessRevision:value.access.accessRevision,...extra},()=>true);
 };
 clientRoot=await mkdtemp('/tmp/studio-native-draft-client-');let gitHandler;
 server=createServer({key:readFileSync(root+'/data/server.key'),cert},async(req,res)=>{
  try{const chunks=[];let bytes=0;for await(const chunk of req){if((bytes+=chunk.length)>8388608){res.writeHead(413).end();return;}chunks.push(chunk);}
   const response=await gitHandler(new Request(gitOrigin+req.url,{method:req.method,headers:req.headers,
    ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(503).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const gitOrigin='https://127.0.0.1:'+server.address().port,broker=createNativeGitGrants({store:native});
 gitHandler=createNativeGitService({enabled:true,isolated:true,origin:gitOrigin,store:native,broker,admit:async()=>true});
 const git=async(cwd,args,ticket)=>{
  const env={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
   GIT_AUTHOR_NAME:'Synthetic Git draft',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'Synthetic Git draft',GIT_COMMITTER_EMAIL:'fixture@example.invalid'};
  if(ticket){env.GIT_CONFIG_COUNT='1';env.GIT_CONFIG_KEY_0='http.extraHeader';env.GIT_CONFIG_VALUE_0='Authorization: Basic '+Buffer.from('studio:'+ticket.secret).toString('base64');}
  return run('git',['-c','credential.helper=','-c','core.hooksPath=/dev/null','-c','http.sslCAInfo='+root+'/data/server.crt',...args],{cwd,env});
 };
 const repositoryId=(await native.create(a,'Canonical editor fixture',await initialGitRepository())).repositoryId;
 const remote=gitOrigin+'/git/'+repositoryId+'.git',client=clientRoot+'/writer';
 await git(clientRoot,['clone','--quiet',remote,client],await broker.issue(a,repositoryId,'read'));
 await git(client,['checkout','--quiet','-b','work']);
 const originalBinary=Buffer.from([0,255,1,2,128,0]);await writeFile(client+'/binary.bin',originalBinary);
 await writeFile(client+'/keep.txt','Retained canonical file\n');await git(client,['add','.']);await git(client,['commit','--quiet','-m','Prepare actual editor branch']);
 const initialOid=(await git(client,['rev-parse','HEAD'])).toString().trim();
 await git(client,['push','--quiet',remote,'HEAD:refs/heads/work'],await broker.issue(a,repositoryId,'write','refs/heads/work'));
 await git(client,['push','--quiet',remote,'HEAD:refs/heads/release'],await broker.issue(a,repositoryId,'write','refs/heads/release'));
 let repo=await native.get(a,repositoryId);
 await native.collaborate(a,{action:'accessAdopt',repositoryId,revision:repo.revision,accessRevision:0,orgId:alpha,confirmation:repo.name},()=>true);
 await acl('accessGrant',repositoryId,{kind:'team',target:team,role:'developer'});
 await acl('accessSettings',repositoryId,{requiredApprovals:1,protectedRefs:['refs/heads/main','refs/heads/release']});
 const privateB=await open('b',repositoryId),id=privateB.draft.draftId,privateA=await open('a',repositoryId);
 await api('a',{action:'get',draftId:id},403);await api('c',{action:'get',draftId:id},403);
 repo=await native.get(b,repositoryId);
 await api('c',{action:'open',repositoryId,revision:repo.revision,ref:'refs/heads/work',oid:repo.refs['refs/heads/work']},403);
 await api('b',{action:'open',repositoryId,revision:repo.revision,ref:'refs/heads/release',oid:repo.refs['refs/heads/release']},403);
 assert.equal((await api('b',{action:'list'})).drafts.length,1);
 const binaryView=await api('b',{action:'file',draftId:id,path:'binary.bin'});
 assert.equal(binaryView.editable,false);assert.equal(binaryView.text,null);
 const sqlRename={id:randomUUID(),kind:'rename',path:'binary.bin',target:'typed-target.bin',content:null,
  mode:binaryView.entry.mode,baseOid:binaryView.entry.oid,staged:false};
 const sqlShape=async value=>(await admin.query('select studio_git_draft_private.changes_ok($1::jsonb) as valid',[JSON.stringify([value])])).rows[0].valid;
 assert.equal(await sqlShape(sqlRename),true);
 for(const target of [123,true,{},[],null])assert.equal(await sqlShape({...sqlRename,target}),false);

 const race=await Promise.all([
  app.fetch(request('b',{action:'save',draftId:id,revision:1,changes:[raw('create','race.txt','First CAS\n')]})),
  app.fetch(request('b',{action:'save',draftId:id,revision:1,changes:[raw('create','race.txt','Second CAS\n')]}))
 ]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 let saved=await get('b',id);assert.equal(saved.draft.revision,2);assert.equal((await native.get(b,repositoryId)).refs['refs/heads/work'],initialOid);
 const plan=[raw('write','README.md','# Browser canonical edit\n<script>window.bad=true</script>\n'),
  raw('rename','binary.bin',null,'renamed.bin'),raw('create','unstaged-secret.txt','Private unfinished draft\n')];
 saved=await edit('b',id,plan);await stage('b',id,plan[0].id);saved=await stage('b',id,plan[1].id);
 const beforeCommit=saved.draft.revision;
 const committed=await api('b',{action:'commit',draftId:id,revision:beforeCommit,message:'Commit browser draft through canonical Git'});
 assert.equal(committed.draft.changes.length,1);assert.equal(committed.draft.changes[0].path,'unstaged-secret.txt');
 const reader=clientRoot+'/reader';await git(clientRoot,['clone','--quiet',remote,reader],await broker.issue(b,repositoryId,'read'));
 assert.equal((await git(reader,['show',committed.committedOid+':README.md'])).toString(),plan[0].content);
 assert.deepEqual(await git(reader,['show',committed.committedOid+':renamed.bin']),originalBinary);
 assert.equal((await git(reader,['rev-parse',committed.committedOid+':renamed.bin'])).toString(),(await git(reader,['rev-parse',initialOid+':binary.bin'])).toString());
 await assert.rejects(()=>git(reader,['show',committed.committedOid+':unstaged-secret.txt']));
 const unfinished=Buffer.from(plan[2].content),unfinishedOid=createHash('sha1').update('blob '+unfinished.length+'\0').update(unfinished).digest('hex');
 await assert.rejects(()=>git(reader,['cat-file','-e',unfinishedOid]));
 await git(reader,['fsck','--strict']);
 assert.equal(JSON.stringify(committed.draft.audit).includes('Private unfinished'),false);
 console.log('PASS real PostgreSQL/CAS with three Account identities and two organizations; protected branches/private drafts reject cross-user access; actual HTTPS clone preserves binary OIDs and excludes unstaged objects');

 saved=await stage('b',id,plan[2].id);
 const before=await native.get(b,repositoryId),candidate=await nativeGitDraft(before,{ref:saved.draft.ref,oid:saved.draft.baseOid,changes:saved.draft.changes,message:'Candidate requiring final live proof'});
 const evidence=async()=>(await admin.query("select (select digest from studio_git_private.repositories where repository_id=$1) digest,(select row_to_json(b) from studio_git_draft_private.budget b) budget,(select count(*)::int from studio_git_draft_private.events) events,(select changes from studio_git_draft_private.drafts where id=$2) changes",[repositoryId,id])).rows[0];
 const retained=await evidence();let checks=0;
 const refusing=createNativeGitDraftStore({pool:debug,verifyLiveSession:async(connection,user)=>{
  const ok=await verify(connection,user);checks++;return ok&&checks!==2;
 }});
 await assert.rejects(()=>refusing.publish(b,id,saved.draft.revision,candidate,()=>true),{code:'ACCESS_DENIED'});
 assert.deepEqual(await evidence(),retained);
 const winners=await Promise.allSettled([
  draft.publish(b,id,saved.draft.revision,candidate,()=>true),draft.publish(b,id,saved.draft.revision,candidate,()=>true)
 ]);
 assert.equal(winners.filter(v=>v.status==='fulfilled').length,1);assert.equal(winners.find(v=>v.status==='rejected').reason.code,'CONFLICT');
 assert.equal((await get('b',id)).draft.changes.length,0);
 await acl('accessSettings',repositoryId,{requiredApprovals:2,protectedRefs:['refs/heads/main','refs/heads/release']});
 saved=await get('b',id);assert.equal(saved.draft.stale,true);
 await api('b',{action:'save',draftId:id,revision:saved.draft.revision,changes:[]},409);
 saved=await api('b',{action:'refresh',draftId:id,revision:saved.draft.revision});assert.equal(saved.draft.stale,false);
 assert.equal((await get('a',privateA.draft.draftId)).draft.stale,true);
 await api('a',{action:'refresh',draftId:privateA.draft.draftId,revision:privateA.draft.revision},409);
 await api('a',{action:'discard',draftId:privateA.draft.draftId,revision:privateA.draft.revision});
 console.log('PASS final Account proof failure rolls back canonical bundle/draft/budget/audit atomically; concurrent commit has one winner; explicit authority refresh only accepts unchanged branch OID');

 const browserRepositoryId=(await native.create(a,'Browser branch fixture',await initialGitRepository())).repositoryId;
 const browserCommit=await draftBrowserAcceptance({app,users,active,repositoryId,browserRepositoryId,draftId:id,api,native});
 await git(reader,['fetch','--quiet','origin'],await broker.issue(b,repositoryId,'read'));
 assert.equal((await git(reader,['show',browserCommit.oid+':README.md'])).toString(),browserCommit.readme);
 assert.equal((await git(reader,['show',browserCommit.oid+':browser-renamed.txt'])).toString(),browserCommit.text);
 await assert.rejects(()=>git(reader,['show',browserCommit.oid+':keep.txt']));await git(reader,['fsck','--strict']);
 const browserReader=clientRoot+'/browser-branch';
 await git(clientRoot,['clone','--quiet',gitOrigin+'/git/'+browserRepositoryId+'.git',browserReader],await broker.issue(a,browserRepositoryId,'read'));
 assert.equal((await git(browserReader,['show',browserCommit.createdOid+':README.md'])).toString(),browserCommit.createdText);
 assert.equal((await git(browserReader,['show','-s','--format=%an <%ae>;%cn <%ce>',browserCommit.createdOid])).toString().trim(),'VEYROST Studio <review@studio.veyrost.invalid>;VEYROST Studio <review@studio.veyrost.invalid>');
 for(const user of Object.values(users))assert.equal((await git(browserReader,['cat-file','commit',browserCommit.createdOid])).toString().includes(user.ownerId),false);
 await git(browserReader,['fsck','--strict']);
 // A revoked team permission affects both the old Git grant and private draft
 // reads. Its former owner can erase the draft without retrieving source.
 const oldGrant=await broker.issue(b,repositoryId,'read');
 saved=await get('b',id);
 await orgEdit(a,alpha,'remove_team_member',{teamId:team,subjectId:b.ownerId});
 await api('b',{action:'get',draftId:id},403);
 const oldReq=new Request(remote+'/info/refs?service=git-upload-pack',{headers:{authorization:'Basic '+Buffer.from('studio:'+oldGrant.secret).toString('base64')}});
 assert.equal((await gitHandler(oldReq)).status,403);
 await api('b',{action:'discard',draftId:id,revision:saved.draft.revision});
 assert.equal((await admin.query('select state,bytes,changes from studio_git_draft_private.drafts where id=$1',[id])).rows[0].state,'discarded');
 await orgEdit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'developer'});
 await api('b',{action:'get',draftId:id},403);
 console.log('PASS revoked membership/grants deny old Git and draft access; owner-only discard clears private bytes without leaking repository content or reviving the draft');

 const secondId=(await native.create(a,'Second quota repository',await initialGitRepository())).repositoryId;
 const secondRemote=gitOrigin+'/git/'+secondId+'.git',secondClient=clientRoot+'/second';
 await git(clientRoot,['clone','--quiet',secondRemote,secondClient],await broker.issue(a,secondId,'read'));
 const secondInitial=await native.get(a,secondId),branchRequest={action:'createBranch',repositoryId:secondId,revision:secondInitial.revision,baseRef:'refs/heads/main',baseOid:secondInitial.refs['refs/heads/main'],ref:'refs/heads/work'};
 const branchRace=await Promise.all([app.fetch(request('a',branchRequest)),app.fetch(request('a',branchRequest))]);
 assert.deepEqual(branchRace.map(r=>r.status).sort(),[200,409]);
 assert.equal((await native.get(a,secondId)).refs['refs/heads/main'],secondInitial.refs['refs/heads/main']);
 const one=await open('b',repositoryId),two=await open('a',secondId);
 const quota1=raw('create','quota.txt','🙂'.repeat(2048)),quota2=raw('create','quota.txt','🙂'.repeat(2048));
 const normalized=(await nativeGitDraft(await native.get(b,repositoryId),{ref:one.draft.ref,oid:one.draft.baseOid,changes:[quota1]})).changes;
 const charge=(await admin.query('select octet_length($1::jsonb::text)::int n',[JSON.stringify(normalized)])).rows[0].n;
 // Deliberate synthetic boundary injection avoids manufacturing megabytes of
 // unrelated customer-shaped rows. Real functions/locks arbitrate two repos.
 await admin.query('update studio_git_draft_private.budget set bytes=$1',[2097152-charge]);
 const quotaRace=await Promise.all([
  app.fetch(request('b',{action:'save',draftId:one.draft.draftId,revision:1,changes:[quota1]})),
  app.fetch(request('a',{action:'save',draftId:two.draft.draftId,revision:1,changes:[quota2]}))
 ]);
 assert.deepEqual(quotaRace.map(r=>r.status).sort(),[200,413]);
 assert.equal((await admin.query('select bytes from studio_git_draft_private.budget')).rows[0].bytes,2097152);
 assert.equal((await admin.query("select count(*)::int n from studio_git_draft_private.drafts where id=any($1::uuid[]) and revision=2",[[one.draft.draftId,two.draft.draftId]])).rows[0].n,1);
 await admin.query("update studio_git_draft_private.budget set bytes=(select coalesce(sum(bytes),0) from studio_git_draft_private.drafts)");
 const privileged=await pool.connect();
 try{
  await privileged.query('set role studio_git_runtime');
  await assert.rejects(()=>privileged.query('select * from studio_git_draft_private.drafts'),{code:'42501'});
  await assert.rejects(()=>privileged.query("update studio_git_draft_private.budget set bytes=0"),{code:'42501'});
  await assert.rejects(()=>privileged.query("select studio_git_draft_private.emit($1,'discard','{}')",[one.draft.draftId]),{code:'42501'});
 }finally{privileged.release(true);}
 for(const [bad,repair]of [
  ["alter table studio_git_draft_private.drafts no force row level security","alter table studio_git_draft_private.drafts force row level security"],
  ["grant execute on function studio_git_draft_private.command(text,jsonb) to public","revoke execute on function studio_git_draft_private.command(text,jsonb) from public"],
  ["grant update on studio_git_draft_private.drafts to studio_git_runtime","revoke update on studio_git_draft_private.drafts from studio_git_runtime"],
  ["grant execute on function studio_git_draft_private.emit(uuid,text,jsonb) to studio_git_runtime_backend","revoke execute on function studio_git_draft_private.emit(uuid,text,jsonb) from studio_git_runtime_backend"]
 ]){
  await admin.query(bad);await assert.rejects(()=>draft.get(b,one.draft.draftId,()=>true),{code:'ACCESS_DENIED'});await admin.query(repair);
 }
 const invalidUtf8=new Request('https://studio.veyrost.com/api/native-draft',{method:'POST',headers:{origin:'https://studio.veyrost.com','content-type':'application/json',cookie:'fixture=b'},body:Uint8Array.from([123,34,255,34,125])});
 assert.equal((await app.fetch(invalidUtf8)).status,400);
 active.delete(b.sessionId);await api('b',{action:'get',draftId:one.draft.draftId},401);active.add(b.sessionId);
 console.log('PASS actual two-repository UTF-8 quota race, direct-SQL denial, FORCE RLS/function/column privilege drift, malformed UTF-8 and revoked sessions fail closed');

 // Normal audit exhaustion cannot silently omit an event. Security discard
 // retains reserved capacity and the final draft revision.
 const current=await get('b',one.draft.draftId),beforeAudit=await evidence();
 await admin.query('update studio_git_draft_private.budget set events=4096,event_bytes=1048576');
 const journalCount=(await admin.query('select count(*)::int n from studio_git_draft_private.events')).rows[0].n;
 await api('b',{action:'save',draftId:one.draft.draftId,revision:current.draft.revision,changes:[quota1]},413);
 assert.equal((await get('b',one.draft.draftId)).draft.revision,current.draft.revision);
 assert.equal((await admin.query('select count(*)::int n from studio_git_draft_private.events')).rows[0].n,journalCount);
 await admin.query('update studio_git_draft_private.drafts set revision=255 where id=$1',[one.draft.draftId]);
 await api('b',{action:'discard',draftId:one.draft.draftId,revision:255});
 assert.deepEqual((await admin.query('select revision,state,bytes from studio_git_draft_private.drafts where id=$1',[one.draft.draftId])).rows[0],{revision:256,state:'discarded',bytes:0});
 assert.equal((await admin.query('select count(*)::int n from studio_git_draft_private.events')).rows[0].n,journalCount+1);
 assert.equal((await evidence()).digest,beforeAudit.digest);
 console.log('PASS normal audit saturation rolls back mutations without skipped evidence; reserved discard works at revision255 and retains canonical Git');

 // Restore only the deliberately injected audit boundary after every assertion
 // above has proved reserved discard. Keep the real event and discarded draft;
 // no product TTL/MFA rule or retained record is changed by this fixture repair.
 const repairedEvent=await admin.query("update studio_git_draft_private.events set sequence=$1 where sequence=4097 and draft_id=$2 and action='discard'",[journalCount+1,one.draft.draftId]);
 assert.equal(repairedEvent.rowCount,1);
 await admin.query("update studio_git_draft_private.budget set events=(select count(*) from studio_git_draft_private.events),event_bytes=(select coalesce(sum(octet_length(jsonb_build_object('actor',actor,'action',action,'draft',draft_id,'details',details)::text)),0) from studio_git_draft_private.events)");
 const repairedCounters=(await admin.query("select b.events,b.event_bytes,(select count(*)::int from studio_git_draft_private.events) as actual_events,(select coalesce(sum(octet_length(jsonb_build_object('actor',actor,'action',action,'draft',draft_id,'details',details)::text)),0)::int from studio_git_draft_private.events) as actual_bytes,(select max(sequence) from studio_git_draft_private.events) as last_sequence from studio_git_draft_private.budget b")).rows[0];
 assert.equal(repairedCounters.events,repairedCounters.actual_events);
 assert.equal(repairedCounters.event_bytes,repairedCounters.actual_bytes);
 assert.equal(repairedCounters.last_sequence,repairedCounters.actual_events);
 assert.equal((await admin.query('select revision from studio_git_draft_private.drafts where id=$1',[one.draft.draftId])).rows[0].revision,256);
 console.log('PASS fixture-only boundary restoration retains the actual reserved event and discarded revision256; counters equal journal rows');

 // Fresh synthetic branch identities start after the last authenticated legacy
 // check. Both phases use unchanged real MFA/expiry rules and the same isolated
 // TLS pools, native Git service and Chromium image.
 await canonicalBranchAcceptance({admin,pool:debug,orgPool,native,org,broker,verify,active,issuer,
  git,gitOrigin,clientRoot,fixtureRoot:root});

 const snapshot=async()=>(await admin.query("select (select jsonb_agg(jsonb_build_object('id',repository_id,'digest',digest) order by repository_id) from studio_git_private.repositories) repositories,(select count(*)::int from studio_git_draft_private.drafts) drafts,(select count(*)::int from studio_git_draft_private.events) events")).rows[0];
 const retention=await snapshot();app.stop();assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
 assert.equal((await app.fetch(request('a',{action:'list'}))).status,503);
 await pool.end();pool=null;await orgPool.end();orgPool=null;
 await admin.query('alter role studio_git_runtime_backend nologin');await admin.query('alter role studio_collab_runtime_backend nologin');
 const refused=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.native,max:1});
 try{await assert.rejects(()=>refused.query('select 1'),{code:'28000'});}finally{await refused.end();}
 assert.deepEqual(await snapshot(),retention);
 console.log('PASS draft rollback stops routes, drains pools, restores NOLOGIN and retains real canonical bundle digests, private drafts and audit; no production data or resource changed');
}finally{
 app?.stop();if(server)await new Promise(resolve=>server.close(resolve));
 await pool?.end();await orgPool?.end();await admin.end();if(clientRoot)await rm(clientRoot,{recursive:true,force:true});
}
