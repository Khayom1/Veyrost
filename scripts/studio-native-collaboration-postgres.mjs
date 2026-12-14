import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {userInfo,tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {createServer} from 'node:https';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createNativeGitStore} from '../studio/native-git-store.mjs';
import {createCollaborativeNativeGitStore} from '../studio/native-git-collaboration-store.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createNativeGitGrants,createNativeGitService} from '../studio/native-git-service.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
import {initialGitRepository,nativeGitMerge} from '../studio/native-git-process.mjs';
import {gitLimits} from '../studio/native-git-pack.mjs';
import {nativeGitSmoke} from './studio-native-git-smoke.mjs';
import {nativeCollaborationBrowserAcceptance} from './studio-native-collaboration-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-native-collab-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-native-collaboration-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});
let nativePool,orgPool,server,fixtureRoot;
function command(file,args,{cwd,env,input}={}){
 return new Promise((resolve,reject)=>{
  const child=execFile(file,args,{cwd,env,encoding:'buffer',timeout:20000,maxBuffer:8*1024*1024},
   (error,out,stderr)=>error?reject(Error('Synthetic command rejected: '+file+' '+args.filter(v=>!v.startsWith('http.')).join(' ')+' '+stderr.toString().slice(0,1000))):resolve(out));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 for(const name of ['native-git-storage','native-git-review','native-git-lifecycle','collaboration-schema','native-git-collaboration'])
  await admin.query(readFileSync('studio/'+name+'.sql','utf8'));
 const passwords={git:randomBytes(32).toString('hex'),org:randomBytes(32).toString('hex')};
 await admin.query("alter role studio_git_runtime_backend login password '"+passwords.git+"'");
 await admin.query("alter role studio_collab_runtime_backend login password '"+passwords.org+"'");
 const config={...base,database:'veyrost_studio',max:2,enableChannelBinding:true,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'};
 nativePool=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.git});
 orgPool=new Pool({...config,user:'studio_collab_runtime_backend',password:passwords.org});
 // Synthetic fixture only: report SQL error code/message, never query inputs.
 const debugPool={options:nativePool.options,async connect(){
  const c=await nativePool.connect(),query=c.query.bind(c);
  return {connection:c.connection,ssl:c.ssl,connectionParameters:c.connectionParameters,release:bad=>c.release(bad),
   async query(...args){try{return await query(...args)}catch(e){console.error('Fixture SQL:',e.code,e.message);throw e;}}};
 }};
 const make=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const a=make(),b=make(),c=make(),users={a,b,c},active=new Set(Object.values(users).map(v=>v.sessionId));
 const issuer='https://native-collaboration-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const i of Object.values(users))await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[i.ownerId,issuer]);
 let verifierHook;const proofs=[];
 const verify=async(conn,i)=>{
  const binding=(await conn.query("select current_setting('studio_repo.owner_id',true)=$1 as ok,current_setting('studio_git.owner_id',true) as actor",[i.ownerId])).rows[0];
  proofs.push({subject:i.ownerId,actor:binding.actor,bound:binding.ok});
  if(verifierHook)await verifierHook(conn,i);
  return active.has(i.sessionId)&&binding.ok===true;
 };
 const store=createCollaborativeNativeGitStore({pool:debugPool,verifyLiveSession:verify});
 const legacy=createNativeGitStore({pool:debugPool,verifyLiveSession:verify});
 const org=createCollaborationStore({pool:orgPool,verifyLiveSession:verify});
 const legacyResult=await nativeGitSmoke({store:legacy,a,b,active,report:v=>console.log(v)});
 const original=await legacy.get(a,legacyResult.repositoryId);
 assert.deepEqual((await store.get(a,legacyResult.repositoryId)).refs,original.refs);
 assert.deepEqual((await store.get(a,legacyResult.repositoryId)).bundle,original.bundle);
 console.log('PASS optional ACL migration preserves original owner-only native Git, OIDs, bytes and reviewed lifecycle');

 const orgGet=(user,id)=>org.run(user,{action:'get',orgId:id});
 const orgEdit=async(user,id,action,data={})=>org.run(user,{action,orgId:id,revision:(await orgGet(user,id)).organization.revision,...data});
 const invite=async(owner,id,user,role)=>{
  const invitation=await orgEdit(owner,id,'invite',{recipient:user.ownerId,role,hours:1});
  await org.run(user,{action:'accept',token:invitation.token});
 };
 const alpha=(await org.run(a,{action:'create',slug:'native-alpha',name:'Native alpha',description:''})).orgId;
 const beta=(await org.run(c,{action:'create',slug:'native-beta',name:'Native beta',description:''})).orgId;
 await invite(a,alpha,b,'developer');await invite(a,alpha,c,'reviewer');
 const team=(await orgEdit(a,alpha,'create_team',{slug:'native-builders',name:'Native builders'})).teamId;
 await orgEdit(a,alpha,'team_member',{teamId:team,subjectId:b.ownerId,role:'developer'});
 const foreignTeam=(await orgEdit(c,beta,'create_team',{slug:'native-foreign',name:'Native foreign'})).teamId;
 fixtureRoot=await mkdtemp(join(tmpdir(),'native-collaboration-'));
 await command('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-keyout',join(fixtureRoot,'key'),'-out',join(fixtureRoot,'cert'),'-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1']);
 const [key,cert]=await Promise.all([readFile(join(fixtureRoot,'key')),readFile(join(fixtureRoot,'cert'))]);
 let handler;
 server=createServer({key,cert},async(req,res)=>{
  try{
   const chunks=[];let size=0;for await(const chunk of req){if((size+=chunk.length)>gitLimits.input){res.writeHead(413).end();return;}chunks.push(chunk);}
   const response=await handler(new Request(origin+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(503).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='https://127.0.0.1:'+server.address().port,broker=createNativeGitGrants({store});
 handler=createNativeGitService({enabled:true,isolated:true,origin,store,broker,admit:async()=>true});
 const options={enabled:true,origin,store,broker,admit:async()=>true,verifyBrowserSession:async cookie=>{
  const i=Object.entries(users).find(([key])=>cookie==='fixture='+key)?.[1];return i&&active.has(i.sessionId)?i:null;
 }};
 const app=createNativeGitApp(options);
 const request=(who,data)=>new Request('https://studio.veyrost.com/api/native-git',{method:'POST',headers:{origin:'https://studio.veyrost.com','content-type':'application/json',cookie:'fixture='+who},body:JSON.stringify(data)});
 const call=async(who,data,status=200)=>{
  const response=await app(request(who,data));assert.equal(response.status,status,'API '+who+' '+data.action);return status===200?response.json():null;
 };
 const newRepo=await call('a',{action:'create',name:'Shared canonical fixture'}),id=newRepo.repositoryId;
 const remote=origin+'/git/'+id+'.git',client=join(fixtureRoot,'writer'),reader=join(fixtureRoot,'reader');
 const git=async(cwd,args,secret)=>{
  const env={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
   GIT_AUTHOR_NAME:'Synthetic developer',GIT_AUTHOR_EMAIL:'synthetic@example.invalid',GIT_COMMITTER_NAME:'Synthetic developer',GIT_COMMITTER_EMAIL:'synthetic@example.invalid'};
  if(secret){env.GIT_CONFIG_COUNT='1';env.GIT_CONFIG_KEY_0='http.extraHeader';env.GIT_CONFIG_VALUE_0='Authorization: Basic '+Buffer.from('studio:'+secret).toString('base64');}
  return command('git',['-c','credential.helper=','-c','core.hooksPath=/dev/null','-c','http.sslCAInfo='+join(fixtureRoot,'cert'),...args],{cwd,env});
 };
 const grant=(who,scope,ref=null)=>call(who,{action:'grant',repositoryId:id,scope,ref});
 const acl=async(who,action,data={})=>{
  const access=(await call(who,{action:'accessView',repositoryId:id})).access;
  return call(who,{action,repositoryId:id,accessRevision:access.accessRevision,...data});
 };
 const oldBroker=createNativeGitGrants({store:legacy}),oldGrant=await oldBroker.issue(a,id,'read');
 const oldService=createNativeGitService({enabled:true,isolated:true,origin,store:legacy,broker:oldBroker,admit:async()=>true});
 const oldRequest=()=>new Request(remote+'/info/refs?service=git-upload-pack',{headers:{authorization:'Basic '+Buffer.from('studio:'+oldGrant.secret).toString('base64')}});
 await call('a',{action:'accessEnable',repositoryId:id,revision:1,confirmation:'Wrong confirmation'},409);
 await call('a',{action:'accessEnable',repositoryId:id,revision:1,confirmation:'Shared canonical fixture'});
 await assert.rejects(()=>legacy.get(a,id),{code:'ACCESS_DENIED'});
 assert.equal((await oldService(oldRequest())).status,403);
 await acl('a','accessGrant',{kind:'subject',target:b.ownerId,role:'developer'});
 await acl('a','accessGrant',{kind:'subject',target:c.ownerId,role:'reviewer'});
 await call('b',{action:'accessGrant',repositoryId:id,accessRevision:(await store.get(b,id)).accessRevision,kind:'subject',target:b.ownerId,role:'maintainer'},403);
 await call('c',{action:'grant',repositoryId:id,scope:'write',ref:'refs/heads/work'},403);
 const beforePushRead=await grant('b','read');
 await git(fixtureRoot,['clone','--quiet',remote,client],beforePushRead.secret);
 await git(client,['checkout','-b','work']);
 const bytes=Buffer.from([0,255,1,2,3,0,128]);await writeFile(join(client,'shared.bin'),bytes);
 await git(client,['add','shared.bin']);await git(client,['commit','-m','Shared original binary']);
 await git(client,['checkout','-b','topic','main']);await writeFile(join(client,'shared-topic.txt'),'Independent original branch\n');
 await git(client,['add','shared-topic.txt']);await git(client,['commit','-m','Shared independent topic']);
 await git(client,['checkout','work']);await git(client,['merge','--no-ff','topic','-m','Retain original two-parent merge']);
 const originalOid=(await git(client,['rev-parse','HEAD'])).toString().trim();
 await git(client,['push',remote,'HEAD:refs/heads/work'],(await grant('b','write','refs/heads/work')).secret);
 await assert.rejects(()=>git(client,['ls-remote',remote],beforePushRead.secret));
 assert.equal((await store.get(b,id)).refs['refs/heads/work'],originalOid);
 await git(fixtureRoot,['clone','--quiet',remote,reader],(await grant('c','read')).secret);
 assert.deepEqual(await git(reader,['show',originalOid+':shared.bin']),bytes);await git(reader,['fsck','--strict']);
 await acl('a','accessSettings',{requiredApprovals:2,protectedRefs:['refs/heads/main','refs/heads/release']});
 await call('b',{action:'grant',repositoryId:id,scope:'write',ref:'refs/heads/release'},403);
 const repoAtOpen=await store.get(b,id);
 const opened=await call('b',{action:'pullOpen',repositoryId:id,revision:repoAtOpen.revision,sourceRef:'refs/heads/work',title:'Independent shared review'});
 let pull=(await store.getPull(a,id,opened.pullId)).pull;
 assert.equal(pull.authorId,b.ownerId);
 await call('b',{action:'pullApprove',repositoryId:id,pullId:pull.pullId,sourceOid:pull.sourceOid,targetOid:pull.targetOid},403);
 await call('a',{action:'reviewAssign',repositoryId:id,pullId:pull.pullId,reviewEpoch:pull.reviewEpoch,reviewers:[a.ownerId,c.ownerId]});
 pull=(await store.getPull(a,id,pull.pullId)).pull;
 await call('b',{action:'reviewAssign',repositoryId:id,pullId:pull.pullId,reviewEpoch:pull.reviewEpoch,reviewers:[b.ownerId]},403);
 const comment=await call('c',{action:'reviewComment',repositoryId:id,pullId:pull.pullId,parentId:null,body:'<img src=x onerror=alert(1)> Review this binary'});
 const reply=await call('b',{action:'reviewComment',repositoryId:id,pullId:pull.pullId,parentId:comment.commentId,body:'Confirmed original bytes'});
 await call('b',{action:'reviewDeleteComment',repositoryId:id,pullId:pull.pullId,commentId:comment.commentId,commentRevision:2},403);
 const approve=who=>call(who,{action:'pullApprove',repositoryId:id,pullId:pull.pullId,sourceOid:pull.sourceOid,targetOid:pull.targetOid});
 await approve('a');await approve('c');
 const merge=()=>call('a',{action:'pullMerge',repositoryId:id,pullId:pull.pullId,revision:repoAtOpen.revision,sourceOid:pull.sourceOid,targetOid:pull.targetOid},403);
 await merge();
 await call('c',{action:'reviewResolve',repositoryId:id,pullId:pull.pullId,commentId:comment.commentId,commentRevision:2,resolved:true});
 await call('b',{action:'reviewEditComment',repositoryId:id,pullId:pull.pullId,commentId:reply.commentId,commentRevision:1,body:'Rechecked bytes'});
 assert.equal((await store.getPull(a,id,pull.pullId)).comments.find(x=>x.id===comment.commentId).resolved,false);
 await call('b',{action:'reviewEditComment',repositoryId:id,pullId:pull.pullId,commentId:reply.commentId,commentRevision:1,body:'Stale overwrite'},409);
 await call('c',{action:'reviewResolve',repositoryId:id,pullId:pull.pullId,commentId:comment.commentId,commentRevision:4,resolved:true});
 await call('b',{action:'pullMerge',repositoryId:id,pullId:pull.pullId,revision:repoAtOpen.revision,sourceOid:pull.sourceOid,targetOid:pull.targetOid},403);
 await call('c',{action:'pullMerge',repositoryId:id,pullId:pull.pullId,revision:repoAtOpen.revision,sourceOid:pull.sourceOid,targetOid:pull.targetOid},403);
 const budgetBefore=(await admin.query('select bytes from studio_git_private.global_budget')).rows[0].bytes;
 active.delete(c.sessionId);await merge();active.add(c.sessionId);
 assert.equal((await store.get(a,id)).revision,repoAtOpen.revision);
 assert.equal((await admin.query('select bytes from studio_git_private.global_budget')).rows[0].bytes,budgetBefore);
 assert.ok(proofs.some(v=>v.subject===c.ownerId&&v.actor===a.ownerId&&v.bound),'Actual reviewer proof preserves actual merger SQL actor');
 console.log('PASS actual Git TLS collaboration, canonical binary OIDs, independent assigned reviewers, conversations and revoked reviewer rollback');

 // A push to even an unrelated branch invalidates approval revision pins.
 await git(client,['push',remote,'HEAD:refs/heads/side'],(await grant('b','write','refs/heads/side')).secret);
 assert.equal((await store.getPull(a,id,pull.pullId)).pull.status,'open');
 await approve('a');await approve('c');
 const aclStaleRead=await grant('c','read');
 await acl('a','accessGrant',{kind:'subject',target:c.ownerId,role:'reviewer'});
 await assert.rejects(()=>git(reader,['ls-remote',remote],aclStaleRead.secret));
 assert.equal((await store.getPull(a,id,pull.pullId)).pull.status,'open');
 await approve('a');await approve('c');
 const ready=await store.getPull(a,id,pull.pullId),candidate=await nativeGitMerge(ready.repository,ready.pull);
 candidate.authority=ready.repository.authority;
 const merged=await Promise.allSettled([
  store.mergePull(a,id,pull.pullId,ready.repository.revision,pull.sourceOid,pull.targetOid,candidate,()=>true),
  store.mergePull(a,id,pull.pullId,ready.repository.revision,pull.sourceOid,pull.targetOid,candidate,()=>true)
 ]);
 assert.equal(merged.filter(v=>v.status==='fulfilled').length,1);assert.equal(merged.filter(v=>v.status==='rejected').length,1);
 const afterMerge=await store.get(a,id);
 await git(reader,['fetch',remote,'refs/heads/main'],(await grant('c','read')).secret);
 const mergeOid=(await git(reader,['rev-parse','FETCH_HEAD'])).toString().trim();
 assert.equal(mergeOid,afterMerge.refs['refs/heads/main']);
 assert.equal((await git(reader,['cat-file','commit',mergeOid])).toString().split('\n').filter(x=>x.startsWith('parent ')).length,2);
 await git(reader,['fsck','--strict']);
 assert.equal((await admin.query('select count(*)::int n from studio_git_collab_private.events where repository_id=$1 and action=$2',[id,'merge'])).rows[0].n,1);
 console.log('PASS new Git revisions and ACL changes invalidate approvals/read grants; concurrent atomic merge has one winner');

 const beforeAdoption=await store.get(a,id),personalGrant=await grant('b','read');
 await acl('a','accessAdopt',{orgId:alpha,revision:beforeAdoption.revision,confirmation:beforeAdoption.name});
 assert.deepEqual((await store.get(a,id)).bundle,beforeAdoption.bundle);
 await assert.rejects(()=>store.get(b,id),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>git(client,['ls-remote',remote],personalGrant.secret));
 await call('a',{action:'accessGrant',repositoryId:id,accessRevision:(await store.get(a,id)).accessRevision,kind:'team',target:foreignTeam,role:'maintainer'},403);
 await acl('a','accessGrant',{kind:'team',target:team,role:'maintainer'});
 await acl('a','accessGrant',{kind:'subject',target:c.ownerId,role:'reviewer'});
 assert.deepEqual((await store.get(b,id)).permissions,['read','write']);
 await call('b',{action:'repositoryArchive',repositoryId:id,revision:(await store.get(b,id)).revision},403);
 const secondRepo=await call('c',{action:'create',name:'Beta isolated'});
 await call('c',{action:'accessAdopt',repositoryId:secondRepo.repositoryId,revision:1,accessRevision:0,orgId:beta,confirmation:'Beta isolated'});
 await assert.rejects(()=>store.get(a,secondRepo.repositoryId),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.get(b,secondRepo.repositoryId),{code:'ACCESS_DENIED'});
 await call('a',{action:'accessGrant',repositoryId:id,accessRevision:(await store.get(a,id)).accessRevision,kind:'subject',target:randomUUID(),role:'reviewer'},403);
 const membershipGrant=await grant('b','read');
 await acl('a','accessGrant',{kind:'subject',target:b.ownerId,role:'developer'});
 await orgEdit(a,alpha,'remove_member',{subjectId:b.ownerId});
 await assert.rejects(()=>store.get(b,id),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>git(client,['ls-remote',remote],membershipGrant.secret));
 await invite(a,alpha,b,'developer');
 await assert.rejects(()=>store.get(b,id),{code:'ACCESS_DENIED'});
 await acl('a','accessGrant',{kind:'subject',target:b.ownerId,role:'developer'});
 assert.ok((await store.get(b,id)).permissions.includes('write'));
 await assert.rejects(()=>git(client,['ls-remote',remote],membershipGrant.secret));
 await orgEdit(a,alpha,'member_role',{subjectId:b.ownerId,role:'owner',confirmation:'native-alpha'});
 await orgEdit(b,alpha,'remove_member',{subjectId:a.ownerId});
 await assert.rejects(()=>store.get(a,id),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>legacy.get(a,id),{code:'ACCESS_DENIED'});
 assert.equal((await oldService(oldRequest())).status,403);
 assert.ok((await store.get(b,id)).permissions.includes('manage'));
 console.log('PASS two organizations, intersected team grants, cross-org denial, membership generation revocation and no former custodian fallback');

 // Keep a fresh source branch for actual browser review and comments.
 await git(client,['fetch',remote,'refs/heads/main'],(await grant('b','read')).secret);
 await git(client,['checkout','-b','browser-work','FETCH_HEAD']);
 await writeFile(join(client,'browser.txt'),'Actual browser review fixture\n');await git(client,['add','browser.txt']);await git(client,['commit','-m','Browser review source']);
 await git(client,['push',remote,'HEAD:refs/heads/browser-work'],(await grant('b','write','refs/heads/browser-work')).secret);
 await acl('b','accessSettings',{requiredApprovals:1,protectedRefs:['refs/heads/main','refs/heads/release']});
 await nativeCollaborationBrowserAcceptance({app,store,users,active,id,secondId:secondRepo.repositoryId});


 // Independent repositories contend for one finite comment/audit budget.
 await git(client,['fetch',remote,'refs/heads/main'],(await grant('b','read')).secret);
 await git(client,['checkout','-b','quota-work','FETCH_HEAD']);
 await writeFile(join(client,'quota.txt'),'Bounded native collaboration\n');await git(client,['add','quota.txt']);await git(client,['commit','-m','Quota review fixture']);
 await git(client,['push',remote,'HEAD:refs/heads/quota-work'],(await grant('b','write','refs/heads/quota-work')).secret);
 const quotaRepo=await store.get(b,id);
 const quotaPull=await call('b',{action:'pullOpen',repositoryId:id,revision:quotaRepo.revision,sourceRef:'refs/heads/quota-work',title:'Quota and pagination review'});
 const betaRemote=origin+'/git/'+secondRepo.repositoryId+'.git',betaClient=join(fixtureRoot,'beta-writer');
 const betaRead=await call('c',{action:'grant',repositoryId:secondRepo.repositoryId,scope:'read',ref:null});
 await git(fixtureRoot,['clone','--quiet',betaRemote,betaClient],betaRead.secret);
 await git(betaClient,['checkout','-b','quota-work']);await writeFile(join(betaClient,'quota.txt'),'Independent repository capacity\n');
 await git(betaClient,['add','quota.txt']);await git(betaClient,['commit','-m','Independent quota fixture']);
 const betaWrite=await call('c',{action:'grant',repositoryId:secondRepo.repositoryId,scope:'write',ref:'refs/heads/quota-work'});
 await git(betaClient,['push',betaRemote,'HEAD:refs/heads/quota-work'],betaWrite.secret);
 const betaCurrent=await store.get(c,secondRepo.repositoryId);
 const betaPull=await call('c',{action:'pullOpen',repositoryId:secondRepo.repositoryId,revision:betaCurrent.revision,sourceRef:'refs/heads/quota-work',title:'Independent quota review'});
 const counts=async()=>(await admin.query('select (select count(*) from studio_git_collab_private.comments)::int comments,(select count(*) from studio_git_collab_private.events)::int events')).rows[0];
 const reconcile=()=>admin.query(`update studio_git_collab_private.budget set
  comments=(select count(*) from studio_git_collab_private.comments),
  comment_bytes=(select coalesce(sum(octet_length(body)),0) from studio_git_collab_private.comments),
  events=(select count(*) from studio_git_collab_private.events),
  event_bytes=(select coalesce(sum(octet_length(jsonb_build_object('actor',actor,'action',action,'target',target,'details',details)::text)),0) from studio_git_collab_private.events)`);
 const quotaComment=(repositoryId,pullId,body)=>({action:'reviewComment',repositoryId,pullId,parentId:null,body});
 let beforeCounts=await counts();
 await admin.query('update studio_git_collab_private.budget set comments=1023,comment_bytes=1048572');
 const capacityRace=await Promise.allSettled([
  store.collaborate(b,quotaComment(id,quotaPull.pullId,'🙂'),()=>true),
  store.collaborate(c,quotaComment(secondRepo.repositoryId,betaPull.pullId,'🙂'),()=>true)
 ]);
 assert.equal(capacityRace.filter(v=>v.status==='fulfilled').length,1);
 assert.equal(capacityRace.filter(v=>v.status==='rejected'&&v.reason.code==='CAPACITY').length,1);
 assert.deepEqual(await counts(),{comments:beforeCounts.comments+1,events:beforeCounts.events+1});
 const charged=(await admin.query('select comments,comment_bytes from studio_git_collab_private.budget')).rows[0];
 assert.equal(charged.comments,1024);assert.equal(Number(charged.comment_bytes),1048576);
 await reconcile();
 beforeCounts=await counts();await admin.query('update studio_git_collab_private.budget set events=8192');
 await assert.rejects(()=>store.collaborate(b,quotaComment(id,quotaPull.pullId,'No unjournaled comment'),()=>true),{code:'CAPACITY'});
 assert.deepEqual(await counts(),beforeCounts,'Audit exhaustion rolls back comment and quota mutations');
 await reconcile();
 await admin.query('update studio_git_collab_private.budget set event_bytes=2097152');
 await assert.rejects(()=>store.collaborate(c,quotaComment(secondRepo.repositoryId,betaPull.pullId,'No oversized journal'),()=>true),{code:'CAPACITY'});
 assert.deepEqual(await counts(),beforeCounts);await reconcile();
 // Legal worst-case JSON escaping remains readable through fixed-size pages.
 const foreignComment=await store.collaborate(c,quotaComment(secondRepo.repositoryId,betaPull.pullId,'Foreign cursor'),()=>true);
 const priorComments=(await store.getPull(b,id,quotaPull.pullId)).comments.length;
 const bodies=Array.from({length:34},(_,n)=>String(n).padStart(2,'0')+'\t'.repeat(1996)+'XY');
 for(const body of bodies)await store.collaborate(b,quotaComment(id,quotaPull.pullId,body),()=>true);
 const firstPage=await call('b',{action:'pullDetail',repositoryId:id,pullId:quotaPull.pullId,cursor:null});
 assert.equal(firstPage.comments.length,32);assert.ok(firstPage.nextCursor);
 assert.ok(Buffer.byteLength(JSON.stringify(firstPage))<262144,'Worst legal escaped page stays below response and browser bounds');
 const secondPage=await call('b',{action:'pullDetail',repositoryId:id,pullId:quotaPull.pullId,cursor:firstPage.nextCursor});
 assert.equal(secondPage.nextCursor,null);
 const all=[...firstPage.comments,...secondPage.comments];assert.equal(all.length,priorComments+34);
 assert.equal(new Set(all.map(v=>v.id)).size,all.length);
 for(const body of bodies)assert.ok(all.some(v=>v.body===body));
 await call('b',{action:'pullDetail',repositoryId:id,pullId:quotaPull.pullId,cursor:foreignComment.commentId},403);
 await call('b',{action:'pullDetail',repositoryId:id,pullId:quotaPull.pullId,cursor:randomUUID()},403);
 console.log('PASS global UTF-8 comment capacity has one winner across two repositories; journal exhaustion is atomic; worst legal comment pages are bounded and cursor-isolated');

 // A stalled live verifier loses its connection and locks within the deadline.
 const hanging=createCollaborativeNativeGitStore({pool:debugPool,verifyLiveSession:async()=>new Promise(()=>{})});
 const began=performance.now();await assert.rejects(()=>hanging.get(b,id),{code:'ACCESS_DENIED'});
 assert.ok(performance.now()-began<6500,'Live verifier deadline retires its private connection');
 assert.equal((await store.get(b,id)).repositoryId,id);
 console.log('PASS bounded private pool and stalled live verifier fail closed without retaining PostgreSQL locks');

 const drift=async(sql,undo)=>{
  await admin.query(sql);try{await assert.rejects(()=>store.list(b),{code:'ACCESS_DENIED'});}finally{await admin.query(undo);}
  assert.ok((await store.list(b)).some(v=>v.repositoryId===id));
 };
 await drift('alter table studio_git_collab_private.grants no force row level security','alter table studio_git_collab_private.grants force row level security');
 await drift('grant select on studio_git_collab_private.approvals to studio_git_runtime','revoke select on studio_git_collab_private.approvals from studio_git_runtime');
 await drift('grant execute on function studio_git_collab_private.authority(uuid,uuid) to studio_git_runtime_backend','revoke execute on function studio_git_collab_private.authority(uuid,uuid) from studio_git_runtime_backend');
 await drift('alter role studio_git_collab_owner bypassrls','alter role studio_git_collab_owner nobypassrls');
 await drift("alter policy owner_boundary on studio_git_private.repositories using(owner_id=studio_git_private.owner_id())",
  "alter policy owner_boundary on studio_git_private.repositories using(owner_id=studio_git_private.owner_id() and studio_git_collab_private.personal_access(repository_id,owner_id))");
 const conn=await nativePool.connect();
 try{
  await conn.query('begin');await conn.query('set local role studio_git_runtime');await conn.query("select set_config('studio_git.owner_id',$1,true)",[a.ownerId]);
  assert.equal((await conn.query('select repository_id from studio_git_private.repositories where repository_id=$1',[id])).rows.length,0);
  await assert.rejects(()=>conn.query('select * from studio_git_collab_private.approvals'));await conn.query('rollback');
  await assert.rejects(()=>conn.query('set role studio_git_collab_owner'));
 }finally{conn.release(true);}
 assert.equal((await admin.query("select (select bytes from studio_git_private.global_budget)=sum(octet_length(bundle)) ok from studio_git_private.repositories")).rows[0].ok,true);
 assert.equal((await admin.query("select not exists(select from studio_git_private.repositories r where r.revision<>(select count(*) from studio_git_private.audit a where a.owner_id=r.owner_id and a.repository_id=r.repository_id)) ok")).rows[0].ok,true);
 console.log('PASS FORCE RLS, role/function/policy drift rejection, no direct ACL SQL, exact bundle quota and audit continuity');


 // Old personal reads keep their policy's shared lock through final live proof;
 // a concurrent adoption must wait and cannot leave an owner fallback.
 const raceRepo=await store.create(a,'Adoption ordering fixture',await initialGitRepository());
 let readChecks=0,readAtFinal,releaseRead;
 const readingFinal=new Promise(resolve=>{readAtFinal=resolve}),releaseReading=new Promise(resolve=>{releaseRead=resolve});
 const heldPersonal=createNativeGitStore({pool:debugPool,verifyLiveSession:async(conn,i)=>{
  if(++readChecks===2){readAtFinal();await releaseReading;}return verify(conn,i);
 }});
 const reading=heldPersonal.get(a,raceRepo.repositoryId);await readingFinal;
 const adopting=store.collaborate(a,{action:'accessEnable',repositoryId:raceRepo.repositoryId,revision:1,confirmation:'Adoption ordering fixture'},()=>true);
 let waits=false;
 try{
  for(let attempt=0;attempt<100;attempt++){
   waits=(await admin.query("select exists(select from pg_locks where locktype='advisory' and classid=87125904 and objid=1 and mode='ExclusiveLock' and not granted) ok")).rows[0].ok;
   if(waits)break;await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(waits,true,'Adoption waits for old personal read final proof');
 }finally{releaseRead();}
 assert.equal((await reading).repositoryId,raceRepo.repositoryId);await adopting;
 await assert.rejects(()=>legacy.get(a,raceRepo.repositoryId),{code:'ACCESS_DENIED'});
 await store.collaborate(a,{action:'accessGrant',repositoryId:raceRepo.repositoryId,accessRevision:1,kind:'subject',target:c.ownerId,role:'readonly'},()=>true);
 await admin.query('update studio_git_collab_private.resources set revision=256,event_count=2048 where repository_id=$1',[raceRepo.repositoryId]);
 await assert.rejects(()=>store.collaborate(a,{action:'accessGrant',repositoryId:raceRepo.repositoryId,accessRevision:256,kind:'subject',target:b.ownerId,role:'readonly'},()=>true),{code:'CAPACITY'});
 await admin.query('update studio_git_collab_private.budget set events=12288,event_bytes=4194304');
 await store.collaborate(a,{action:'accessRevoke',repositoryId:raceRepo.repositoryId,accessRevision:256,kind:'subject',target:c.ownerId},()=>true);
 assert.equal((await admin.query('select events from studio_git_collab_private.budget')).rows[0].events,12289);
 await reconcile();
 await assert.rejects(()=>store.get(c,raceRepo.repositoryId),{code:'ACCESS_DENIED'});
 console.log('PASS real advisory-lock adoption race and revoke-only global reserve after ordinary ACL and cleanup/audit limits');


 // Legacy creation must wait at the advisory boundary before locking byte
 // budgets; otherwise an adoption waiter can invert its original reserve order.
 const initialForLock=await initialGitRepository();
 await admin.query('begin');await admin.query('select pg_advisory_xact_lock(87125904,1)');
 const creating=legacy.create(a,'Legacy creation lock order',initialForLock);
 try{
  let waiting;
  for(let attempt=0;attempt<100;attempt++){
   waiting=(await admin.query("select pid from pg_locks where locktype='advisory' and classid=87125904 and objid=1 and mode='ShareLock' and not granted")).rows[0]?.pid;
   if(waiting)break;await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.ok(waiting,'Legacy creation waits at the common advisory boundary');
  assert.equal((await admin.query("select exists(select from pg_locks where pid=$1 and relation='studio_git_private.global_budget'::regclass and mode='RowExclusiveLock' and granted) ok",[waiting])).rows[0].ok,false);
 }finally{await admin.query('rollback');}
 assert.ok((await creating).repositoryId);
 console.log('PASS legacy creation acquires advisory before native byte budgets, preventing lock-order inversion');

 const preserve=(await admin.query('select repository_id,digest from studio_git_private.repositories order by repository_id')).rows;
 assert.equal((await createNativeGitApp({...options,enabled:false})(new Request('https://studio.veyrost.com/git-collaboration'))).status,503);
 await nativePool.end();nativePool=null;await orgPool.end();orgPool=null;
 await admin.query('alter role studio_git_runtime_backend nologin');await admin.query('alter role studio_collab_runtime_backend nologin');
 const rejected=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.git,max:1});
 try{await assert.rejects(()=>rejected.query('select 1'));}finally{await rejected.end();}
 assert.deepEqual((await admin.query('select repository_id,digest from studio_git_private.repositories order by repository_id')).rows,preserve);
 assert.equal((await admin.query('select count(*)::int n from studio_git_collab_private.resources')).rows[0].n,3);
 console.log('PASS rollback disables routes, drains pools and disables login while retaining Git bytes, ACL barriers and audit');
}finally{
 if(server)await new Promise(resolve=>server.close(resolve));
 if(fixtureRoot)await rm(fixtureRoot,{recursive:true,force:true});
 await nativePool?.end();await orgPool?.end();await admin.end();
}
