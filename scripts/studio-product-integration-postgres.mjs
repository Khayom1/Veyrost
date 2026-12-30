import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {createServer} from 'node:https';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createStudioProductBackend} from '../studio/product-backend.mjs';
import {productIntegrationBrowserAcceptance} from './studio-product-integration-browser.mjs';
import {verifyStudioCompanyJourney} from './studio-company-journey-browser.mjs';
import {exerciseProductRestore} from './studio-product-integration-restore.mjs';
import {verifyStudioOnboarding} from './studio-workspace-onboarding-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg'),[root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-product-pg\.[A-Za-z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const ca=readFileSync(root+'/data/server.crt','utf8');
const base={host:'127.0.0.1',port:Number(port),ssl:{ca,rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') name")).rows[0].name,'studio-product-integration-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end();}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});
let sharedPool,nativePool,publicPool,server,clientRoot,backend,published;
function run(file,args,{cwd,env}={}){
 return new Promise((resolve,reject)=>execFile(file,args,{cwd,env,timeout:20000,maxBuffer:8*1024*1024,encoding:'buffer'},
  (error,out,stderr)=>error?reject(Error('Synthetic '+file+' command failed: '+stderr.toString().slice(0,600))):resolve(out)));
}
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 const migrations=['native-git-storage','native-git-review','native-git-lifecycle','collaboration-schema',
  'project-schema','discussion-schema','profile-schema','native-git-collaboration','native-git-draft','native-git-public-schema','inbox-schema','native-git-import'];
 for(const name of migrations)await admin.query(readFileSync('studio/'+name+'.sql','utf8'));
 const tables=(await admin.query("select n.nspname schema,count(*)::int tables,bool_and(c.relrowsecurity and c.relforcerowsecurity) protected from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname like 'studio_%_private' and c.relkind in('r','p') group by n.nspname order by n.nspname")).rows;
 for(const schema of ['studio_identity_private','studio_repo_private','studio_git_private','studio_collab_private','studio_project_private','studio_discussion_private','studio_profile_private','studio_git_collab_private','studio_git_draft_private','studio_git_public_private','studio_inbox_private','studio_git_import_private']){
  assert.ok(tables.some(row=>row.schema===schema&&row.protected===true),schema);
 }
 assert.equal((await admin.query("select count(*)::int n from pg_roles where rolname like 'studio_%' and rolcanlogin")).rows[0].n,0);
 const passwords={shared:randomBytes(32).toString('hex'),native:randomBytes(32).toString('hex'),public:randomBytes(32).toString('hex')};
 await admin.query("alter role studio_collab_runtime_backend login password '"+passwords.shared+"'");
 await admin.query("alter role studio_git_runtime_backend login password '"+passwords.native+"'");
 await admin.query("alter role studio_git_public_reader_backend login password '"+passwords.public+"'");
 const config={...base,database:'veyrost_studio',max:2,enableChannelBinding:true,connectionTimeoutMillis:5000,
  statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'};
 sharedPool=new Pool({...config,user:'studio_collab_runtime_backend',password:passwords.shared});
 nativePool=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.native});
 publicPool=new Pool({...config,user:'studio_git_public_reader_backend',password:passwords.public});
 const make=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const users=[make(),make(),make()],tokens=users.map(()=>randomBytes(32).toString('base64url')),active=new Set(users.map(u=>u.sessionId));
 const onboardingUsers=[make(),make()],onboardingTokens=onboardingUsers.map(()=>randomBytes(32).toString('base64url'));
 const sessions=new Map(tokens.map((token,i)=>[token,users[i]])),issuer='https://combined-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const u of [...users,...onboardingUsers])await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[u.ownerId,issuer]);
 for(const [i,u] of onboardingUsers.entries()){active.add(u.sessionId);sessions.set(onboardingTokens[i],u);}
 let checks=0,admitted=true;
 const lookup=header=>sessions.get(/^__Host-studio-session=([A-Za-z0-9_-]{43})$/.exec(header||'')?.[1]);
 const gateway={
  revocation:Object.freeze({fixturePrivateBinding:true}),
  verifyBrowserSession:async header=>{const u=lookup(header);return u&&active.has(u.sessionId)?u:null;},
  verifyLiveSession:async(c,u)=>{
   checks++;return active.has(u.sessionId)&&(await c.query("select current_setting('studio_repo.owner_id',true)=$1 bound",[u.ownerId])).rows[0].bound===true;
  },
  async auth(req){
   const url=new URL(req.url);
   if(url.pathname!=='/auth/logout'||req.method!=='POST'||req.headers.get('origin')!==url.origin)return new Response(null,{status:403});
   const u=lookup(req.headers.get('cookie'));if(u)active.delete(u.sessionId);
   return new Response(null,{status:u?204:401,headers:{'Cache-Control':'private, no-store',
    'Set-Cookie':'__Host-studio-session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0'}});
  }
 };
 clientRoot=await mkdtemp('/tmp/studio-product-git-');
 server=createServer({key:readFileSync(root+'/data/server.key'),cert:ca},async(req,res)=>{
  try{
   const chunks=[];let bytes=0;for await(const chunk of req){if((bytes+=chunk.length)>131072){res.writeHead(413).end();return;}chunks.push(chunk);}
   const serving=req.url.startsWith('/public/')?published:backend;
   const response=await serving.gitFetch(new Request(gitOrigin+req.url,{method:req.method,headers:req.headers,
    ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(503).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const gitOrigin='https://127.0.0.1:'+server.address().port,origin='https://studio.veyrost.com';
 const options={enabled:true,isolatedGit:true,gitImport:true,gitOrigin,collaborationPool:sharedPool,nativePool,publicGitPool:publicPool,gateway,
  admit:async()=>admitted,gitAdmit:async()=>admitted};
 backend=createStudioProductBackend(options);
 assert.equal((await backend.fetch(new Request(origin+'/workspace-start'))).status,404);
 const onboarding=createStudioProductBackend({...options,workspaceOnboarding:true});
 try{
  await verifyStudioOnboarding({backend:onboarding,tokens:onboardingTokens,users:onboardingUsers,active,admin});
  const participants=[make(),make(),make()], keys=participants.map(()=>randomBytes(32).toString('base64url'));
  for(const [i,u] of participants.entries()){
   await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[u.ownerId,issuer]);
   active.add(u.sessionId);sessions.set(keys[i],u);
  }
  try{await verifyStudioCompanyJourney({backend:onboarding,tokens:keys,users:participants,admin});}
  finally{for(const [i,u] of participants.entries()){active.delete(u.sessionId);sessions.delete(keys[i]);}}
 }
 finally{onboarding.stop();}
 const importDisabled=createStudioProductBackend({...options,gitImport:false});
 for(const path of ['/git-import','/native-import.js','/native-import.css','/api/native-import'])
  assert.equal((await importDisabled.fetch(new Request(origin+path))).status,503);
 assert.equal((await(await importDisabled.fetch(new Request(origin+'/'))).text()).includes('href="/git-import"'),false);
 importDisabled.stop();
 const request=(index,path,data,extra={})=>new Request(origin+path,{method:'POST',headers:{origin,'Content-Type':'application/json',
  cookie:'__Host-studio-session='+tokens[index],...extra},body:JSON.stringify(data)});
 async function api(index,path,data,status=200,app=backend){
  const response=await app.fetch(request(index,path,data));assert.equal(response.status,status,path+' '+data.action);
  if(status!==200)return null;return response.json();
 }
 const org=(i,v,s)=>api(i,'/api/collaboration',v,s),native=(i,v,s)=>api(i,'/api/native-git',v,s);
 const projects=(i,v,s)=>api(i,'/api/projects',v,s),chat=(i,v,s)=>api(i,'/api/discussions',v,s),profile=(i,v,s,app)=>api(i,'/api/profile',v,s,app);
 const editor=(i,v,s)=>api(i,'/api/native-draft',v,s),inbox=(i,v,s)=>api(i,'/api/inbox',v,s);
 const publication=(i,v,s,app=backend)=>api(i,'/api/git-publication',v,s,app);
 async function importApi(index,data,bundle=Buffer.alloc(0),status=200){
  const metadata=Buffer.from(JSON.stringify(data)),length=Buffer.alloc(4);length.writeUInt32BE(metadata.length);
  const response=await backend.fetch(new Request(origin+'/api/native-import',{method:'POST',headers:{origin,
   'Content-Type':'application/vnd.veyrost.git-import',cookie:'__Host-studio-session='+tokens[index]},
   body:Buffer.concat([length,metadata,bundle])}));
  assert.equal(response.status,status,'composed native import '+data.action);
  return status===200?response.json():null;
 }
 const orgEdit=async(i,id,action,v={})=>org(i,{action,orgId:id,revision:(await org(i,{action:'get',orgId:id})).organization.revision,...v});
 const alpha=(await org(0,{action:'create',slug:'combined-alpha',name:'Combined Alpha',description:'Shared fixture'})).orgId;
 const beta=(await org(2,{action:'create',slug:'combined-beta',name:'Combined Beta',description:'Separate fixture'})).orgId;
 async function invite(index,role){
  const v=await orgEdit(0,alpha,'invite',{recipient:users[index].ownerId,role,hours:1});await org(index,{action:'accept',token:v.token});
 }
 await invite(1,'developer');
 const team=(await orgEdit(0,alpha,'create_team',{slug:'combined-builders',name:'Combined builders'})).teamId;
 await orgEdit(0,alpha,'team_member',{teamId:team,subjectId:users[1].ownerId,role:'developer'});
 const projectId=(await projects(0,{action:'create',orgId:alpha,name:'Combined project',description:'Actual integrated persistence'})).projectId;
 const issueId=(await projects(1,{action:'create_issue',orgId:alpha,projectId,revision:1,title:'Combined issue',body:'Shared project and Git authority',
  status:'active',priority:'high',assignee:users[1].ownerId,milestoneId:null,labelIds:[]})).issueId;
 assert.equal((await projects(0,{action:'issue',orgId:alpha,projectId,issueId,after:0})).issue.title,'Combined issue');
 await projects(2,{action:'list',orgId:alpha},403);
 await org(0,{action:'get',orgId:beta},403);
 const channelId=(await chat(0,{action:'create_channel',orgId:alpha,teamId:null,slug:'combined-chat',name:'Combined discussion'})).channelId;
 const teamChannel=(await chat(0,{action:'create_channel',orgId:alpha,teamId:team,slug:'combined-team',name:'Combined team channel'})).channelId;
 const message=await chat(1,{action:'post',channelId,parentId:null,body:'Actual combined channel message',idempotencyKey:randomUUID()});
 assert.equal((await chat(0,{action:'messages',channelId,cursor:0,threadId:null})).messages[0].id,message.messageId);
 await chat(2,{action:'messages',channelId,cursor:0,threadId:null},403);
 await profile(0,{action:'create',username:'combined-developer',displayName:'Combined developer',biography:'Private unpublished profile'});
 assert.equal((await profile(0,{action:'get'})).profile.username,'combined-developer');
 assert.equal((await profile(1,{action:'get'})).profile,null);
 assert.equal((await backend.fetch(new Request(origin+'/api/developers/combined-developer'))).status,503);
 await profile(0,{action:'publish',revision:1,confirmation:'PUBLISH combined-developer'},503);
 const feed=await inbox(0,{action:'list',orgId:alpha,kind:'all',query:'',unreadOnly:false,cursor:null});
 assert.ok(feed.items.some(item=>item.kind==='discussion'&&item.targetId===message.messageId));
 assert.ok(feed.items.some(item=>item.kind==='project'&&item.targetId===issueId));
 for(const marker of ['Actual combined channel message','Shared project and Git authority',users[1].ownerId])
  assert.equal(JSON.stringify(feed).includes(marker),false);
 const notice=feed.items.find(item=>item.kind==='discussion');
 await inbox(0,{action:'mark',orgId:alpha,kind:notice.kind,sourceId:notice.sourceId,position:notice.position,expectedSubject:users[0].ownerId});
 await inbox(1,{action:'mark',orgId:alpha,kind:notice.kind,sourceId:notice.sourceId,position:notice.position,expectedSubject:users[0].ownerId},409);
 await inbox(2,{action:'list',orgId:alpha,kind:'all',query:'',unreadOnly:false,cursor:null},403);
 assert.equal((await backend.fetch(new Request(origin+'/public-repositories'))).status,503);
 assert.equal((await backend.gitFetch(new Request(gitOrigin+'/public/combined-developer/combined-release.git/info/refs?service=git-upload-pack'))).status,503);
 console.log('PASS all optional schemas together: real shared source metadata reaches a private inbox; actor comparisons and cross-organization denial remain enforced');

 await exerciseProductRestore({root,port,Pool,config,options,backend,api,alpha,beta,team,users,projectId,issueId,channelId,message});

 const repositoryId=(await native(0,{action:'create',name:'Combined canonical repository'})).repositoryId;
 await native(0,{action:'accessAdopt',repositoryId,revision:1,accessRevision:0,orgId:alpha,confirmation:'Combined canonical repository'});
 let access=(await native(0,{action:'accessView',repositoryId})).access;
 await native(0,{action:'accessGrant',repositoryId,accessRevision:access.accessRevision,kind:'team',target:team,role:'developer'});
 await native(2,{action:'accessView',repositoryId},403);
 await invite(2,'reviewer');
 access=(await native(0,{action:'accessView',repositoryId})).access;
 await native(0,{action:'accessGrant',repositoryId,accessRevision:access.accessRevision,kind:'subject',target:users[2].ownerId,role:'reviewer'});
 await chat(2,{action:'messages',channelId:teamChannel,cursor:0,threadId:null},403);
 let repo=(await native(1,{action:'list'})).repositories.find(r=>r.repositoryId===repositoryId);
 assert.ok(repo.permissions.includes('write'));assert.equal(repo.permissions.includes('review'),false);
 const tree=await native(1,{action:'workspaceRead',repositoryId,revision:repo.revision,ref:'refs/heads/main',oid:repo.refs['refs/heads/main'],operation:'tree',path:'',offset:0});
 assert.ok(tree.entries.length>0);
 const ticket=await native(1,{action:'grant',repositoryId,scope:'read',ref:null});
 const remote=gitOrigin+'/git/'+repositoryId+'.git',cloneRoot=clientRoot+'/clone';
 const gitEnv={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
  GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.extraHeader',GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('studio:'+ticket.secret).toString('base64')};
 const gitArgs=['-c','credential.helper=','-c','core.hooksPath=/dev/null','-c','protocol.file.allow=never','-c','protocol.ext.allow=never',
  '-c','http.sslCAInfo='+root+'/data/server.crt'];
 await run('git',[...gitArgs,'clone','--quiet',remote,cloneRoot],{cwd:clientRoot,env:gitEnv});
 assert.equal((await run('git',['rev-parse','HEAD'],{cwd:cloneRoot,env:gitEnv})).toString().trim(),repo.refs['refs/heads/main']);
 await run('git',['fsck','--strict'],{cwd:cloneRoot,env:gitEnv});
 assert.equal((await backend.fetch(new Request(origin+'/git/'+repositoryId+'.git/info/refs?service=git-upload-pack'))).status,404);
 assert.equal((await backend.gitFetch(new Request(remote+'/info/refs?service=git-upload-pack',{headers:{cookie:'forbidden=1'}}))).status,404);
 await editor(1,{action:'createBranch',repositoryId,revision:repo.revision,baseRef:'refs/heads/main',baseOid:repo.refs['refs/heads/main'],ref:'refs/heads/browser-work'});
 repo=(await native(1,{action:'list'})).repositories.find(r=>r.repositoryId===repositoryId);
 let ownDraft=await editor(1,{action:'open',repositoryId,revision:repo.revision,ref:'refs/heads/browser-work',oid:repo.refs['refs/heads/browser-work']});
 const privateDraftId=ownDraft.draft.draftId;
 await editor(0,{action:'get',draftId:privateDraftId},403);
 const editId=randomUUID(),canonicalText="# Composed canonical draft\nVerified source from shared native authorization.\n";
 ownDraft=await editor(1,{action:'save',draftId:privateDraftId,revision:ownDraft.draft.revision,changes:[
  {id:editId,kind:'write',path:'README.md',target:null,content:canonicalText}]});
 ownDraft=await editor(1,{action:'stage',draftId:privateDraftId,revision:ownDraft.draft.revision,changeId:editId,staged:true});
 const firstCommit=await editor(1,{action:'commit',draftId:privateDraftId,revision:ownDraft.draft.revision,message:'Composed private canonical commit'});
 assert.notEqual(firstCommit.committedOid,repo.refs['refs/heads/main']);
 const freshGrant=await native(1,{action:'grant',repositoryId,scope:'read',ref:null});
 const freshGitEnv={...gitEnv,GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('studio:'+freshGrant.secret).toString('base64')};
 await run('git',[...gitArgs,'fetch','--quiet','origin'],{cwd:cloneRoot,env:freshGitEnv});
 assert.equal((await run('git',['show',firstCommit.committedOid+':README.md'],{cwd:cloneRoot,env:freshGitEnv})).toString(),canonicalText);
 await run('git',['fsck','--strict'],{cwd:cloneRoot,env:freshGitEnv});
 console.log('PASS composed editor creates an explicit branch, persists actor-private drafts and commits through native authorization; real private clone/fetch verifies the exact new object');


 // Create a local synthetic full-history bundle using the real Git clone.
 // Its incompressible binary exceeds the common JSON response budget: the
 // composed import route must retain its own bounded binary envelope reader.
 await run('git',['checkout','-b','fixture-import',firstCommit.committedOid],{cwd:cloneRoot,env:gitEnv});
 const importBinary=randomBytes(96*1024);await writeFile(cloneRoot+'/fixture.bin',importBinary);
 await run('git',['add','--','fixture.bin'],{cwd:cloneRoot,env:gitEnv});
 await run('git',['-c','user.name=Combined Import Fixture','-c','user.email=fixture@example.invalid',
  '-c','core.hooksPath=/dev/null','commit','--quiet','-m','Retained original binary import history'],{cwd:cloneRoot,env:gitEnv});
 const importOid=(await run('git',['rev-parse','HEAD'],{cwd:cloneRoot,env:gitEnv})).toString().trim();
 const importFile=clientRoot+'/original.bundle';
 await run('git',['bundle','create',importFile,'refs/heads/main','refs/heads/fixture-import'],{cwd:cloneRoot,env:gitEnv});
 const importBundle=await readFile(importFile);assert.ok(importBundle.length>65536);
 const inspected=(await importApi(0,{action:'inspect'},importBundle)).candidate;
 assert.equal(inspected.subjectId,users[0].ownerId);
 assert.equal(inspected.refs['refs/heads/fixture-import'],importOid);
 const importData={action:'create',requestId:randomUUID(),expectedSubject:inspected.subjectId,name:'Composed private import',
  digest:inspected.digest,confirmation:'IMPORT PRIVATE Composed private import'};
 const imported=(await importApi(0,importData,importBundle)).import;
 const replay=await importApi(0,importData,importBundle);assert.equal(replay.replayed,true);
 assert.equal(replay.import.repositoryId,imported.repositoryId);
 await importApi(1,importData,importBundle,409);
 assert.deepEqual((await importApi(1,{action:'list'})).imports,[]);
 await native(1,{action:'accessView',repositoryId:imported.repositoryId},403);
 const importedStored=(await admin.query('select bundle,refs from studio_git_private.repositories where repository_id=$1',[imported.repositoryId])).rows[0];
 assert.deepEqual(importedStored.bundle,importBundle);assert.deepEqual(importedStored.refs,inspected.refs);
 const importGrant=await native(0,{action:'grant',repositoryId:imported.repositoryId,scope:'read',ref:null});
 const importEnv={...gitEnv,GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('studio:'+importGrant.secret).toString('base64')};
 const importClone=clientRoot+'/import-clone';
 await run('git',[...gitArgs,'clone','--quiet',gitOrigin+'/git/'+imported.repositoryId+'.git',importClone],{cwd:clientRoot,env:importEnv});
 assert.deepEqual(await run('git',['show',importOid+':fixture.bin'],{cwd:importClone,env:importEnv}),importBinary);
 await run('git',['fsck','--strict'],{cwd:importClone,env:importEnv});
 console.log('PASS separately enabled composed binary import retains original bytes/history/OIDs; exact replay, actor switch and private clone boundaries enforced');

 published=createStudioProductBackend({...options,publicProfiles:true,publicGit:true});
 await profile(0,{action:'publish',revision:1,confirmation:'PUBLISH combined-developer'},200,published);
 const beforePublic=checks,publicResponse=await published.fetch(new Request(origin+'/api/developers/combined-developer',
  {headers:{cookie:'__Host-studio-session='+tokens[1]}}));
 assert.equal(publicResponse.status,200);
 const exposed=(await publicResponse.json()).profile;
 assert.deepEqual(Object.keys(exposed).sort(),['biography','displayName','username']);assert.equal(checks,beforePublic);
 for(const u of users)assert.equal(JSON.stringify(exposed).includes(u.ownerId),false);
 const own=(await profile(0,{action:'get'})).profile;
 await profile(0,{action:'withdraw',revision:own.revision,expectedUsername:own.username});
 assert.equal((await published.fetch(new Request(origin+'/api/developers/combined-developer'))).status,404);
 assert.equal((await backend.fetch(new Request(origin+'/developers'))).status,503);
 console.log('PASS explicit public-profile gate shares no private Account/org fields; withdrawal works through default private backend');

 const prepared=await publication(0,{action:'prepare',repositoryId});
 assert.deepEqual(prepared.scan.findings,[]);
 const publicationPayload={action:'publish',repositoryId,revision:prepared.revision,authority:prepared.authority,digest:prepared.digest,
  namespace:'combined-developer',slug:'combined-release',title:'Explicit combined public snapshot',publicationRevision:0,
  confirmation:'PUBLISH ALL HISTORY combined-developer/combined-release'};
 await publication(0,publicationPayload,503);
 await publication(1,{action:'prepare',repositoryId},403,published);
 const publicSnapshot=(await publication(0,publicationPayload,200,published)).publication;
 const publicPath='/api/public-git/combined-developer/combined-release',publicRemote=gitOrigin+'/public/combined-developer/combined-release.git';
 const anonResponse=await published.fetch(new Request(origin+publicPath));assert.equal(anonResponse.status,200);
 const anonymous=await anonResponse.json(),publicMetadata=JSON.stringify(anonymous);
 for(const marker of [repositoryId,alpha,beta,...users.map(u=>u.ownerId),'Private unpublished profile'])
  assert.equal(publicMetadata.includes(marker),false);
 assert.equal(anonymous.refs['refs/heads/browser-work'],firstCommit.committedOid);
 const publicClone=clientRoot+'/anonymous',anonymousEnv={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0'};
 await run('git',[...gitArgs,'clone','--quiet',publicRemote,publicClone],{cwd:clientRoot,env:anonymousEnv});
 assert.equal((await run('git',['show',firstCommit.committedOid+':README.md'],{cwd:publicClone,env:anonymousEnv})).toString(),canonicalText);
 await run('git',['fsck','--strict'],{cwd:publicClone,env:anonymousEnv});
 const browserResult=await productIntegrationBrowserAcceptance({backend,published,users,tokens,active,alpha,projectId,repositoryId,privateDraftId,publicPath,importBundle});
 const browserImported=(await admin.query('select owner_id,bundle,refs from studio_git_private.repositories where repository_id=$1',[browserResult.importBrowserId])).rows[0];
 assert.equal(browserImported.owner_id,users[1].ownerId);assert.deepEqual(browserImported.bundle,importBundle);assert.deepEqual(browserImported.refs,inspected.refs);
 await native(0,{action:'accessView',repositoryId:browserResult.importBrowserId},403);
 const laterRepo=(await native(1,{action:'list'})).repositories.find(r=>r.repositoryId===repositoryId);
 assert.notEqual(laterRepo.refs['refs/heads/browser-work'],firstCommit.committedOid);
 const laterPublic=await(await published.fetch(new Request(origin+publicPath))).json();
 assert.equal(laterPublic.repository.digest,prepared.digest);
 assert.equal(laterPublic.refs['refs/heads/browser-work'],firstCommit.committedOid);
 const latestGrant=await native(1,{action:'grant',repositoryId,scope:'read',ref:null});
 await run('git',[...gitArgs,'fetch','--quiet','origin'],{cwd:cloneRoot,env:{...gitEnv,GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('studio:'+latestGrant.secret).toString('base64')}});
 assert.equal((await run('git',['show',laterRepo.refs['refs/heads/browser-work']+':README.md'],{cwd:cloneRoot,env:anonymousEnv})).toString(),browserResult.canonicalText);
 await assert.rejects(()=>run('git',['cat-file','-e',laterRepo.refs['refs/heads/browser-work']],{cwd:publicClone,env:anonymousEnv}));
 console.log('PASS explicit owner publication uses a separate anonymous pool; actual clone is immutable while a later browser commit stays private');
 // Use one organization mutation to revoke every subsequent shared module read.
 await orgEdit(0,alpha,'remove_member',{subjectId:users[1].ownerId});
 await projects(1,{action:'issue',orgId:alpha,projectId,issueId,after:0},403);
 await chat(1,{action:'messages',channelId,cursor:0,threadId:null},403);
 await native(1,{action:'accessView',repositoryId},403);
 await editor(1,{action:'get',draftId:privateDraftId},403);
 await inbox(1,{action:'list',orgId:alpha,kind:'all',query:'',unreadOnly:false,cursor:null},403);
 const stillPublished=await published.fetch(new Request(origin+publicPath));assert.equal(stillPublished.status,200);
 await publication(0,{action:'withdraw',publicationId:publicSnapshot.publicationId,revision:publicSnapshot.revision});
 assert.equal((await published.fetch(new Request(origin+publicPath))).status,404);
 assert.equal((await backend.fetch(new Request(origin+publicPath))).status,503);
 await assert.rejects(()=>run('git',[...gitArgs,'ls-remote',publicRemote],{cwd:clientRoot,env:anonymousEnv}));
 await native(1,{action:'workspaceRead',repositoryId,revision:repo.revision,ref:'refs/heads/main',oid:repo.refs['refs/heads/main'],operation:'tree',path:'',offset:0},403);
 await assert.rejects(()=>run('git',[...gitArgs,'ls-remote',remote],{cwd:clientRoot,env:gitEnv}));
 await profile(1,{action:'get'});
 active.delete(users[2].sessionId);
 for(const path of ['/api/collaboration','/api/projects','/api/discussions','/api/profile','/api/native-git','/api/native-draft','/api/inbox','/api/git-publication']){
  const value=path==='/api/projects'?{action:'list',orgId:alpha}:path==='/api/discussions'?{action:'channels',orgId:alpha}:path==='/api/profile'?{action:'get'}:path==='/api/inbox'?{action:'organizations'}:{action:'list'};
  await api(2,path,value,401);
 }
 await importApi(2,{action:'list'},Buffer.alloc(0),401);
 active.add(users[2].sessionId);
 admitted=false;await profile(0,{action:'get'},429);admitted=true;
 console.log('PASS one membership removal revokes project, discussion and canonical Git including old broker grant; identity-owned profile stays separate and session revocation denies all modules');

 const counts=async()=>(await admin.query("select (select count(*) from studio_project_private.issues)::int issues,(select count(*) from studio_discussion_private.messages)::int messages,(select count(*) from studio_profile_private.profiles)::int profiles,(select count(*) from studio_inbox_private.read_state)::int inbox,(select count(*) from studio_git_draft_private.drafts)::int drafts,(select count(*) from studio_git_import_private.receipts)::int imports,(select jsonb_agg(jsonb_build_object('id',id,'digest',digest) order by id) from studio_git_public_private.snapshots) snapshots,(select jsonb_agg(jsonb_build_object('id',repository_id,'digest',digest) order by repository_id) from studio_git_private.repositories) git")).rows[0];
 const retained=await counts();backend.stop();published.stop();
 assert.equal(backend.activeRequests,0);assert.equal(published.activeRequests,0);
 assert.equal(backend.pendingHostWork,0);assert.equal(published.pendingHostWork,0);
 for(const path of ['/','/auth/start','/api/projects','/api/profile','/git-workspace','/git-editor','/git-import','/api/native-import','/inbox','/git-publication','/public-repositories'])
  assert.equal((await backend.fetch(new Request(origin+path))).status,503);
 assert.equal((await backend.gitFetch(new Request(remote+'/info/refs?service=git-upload-pack'))).status,503);
 await sharedPool.end();sharedPool=null;await nativePool.end();nativePool=null;await publicPool.end();publicPool=null;
 await admin.query('alter role studio_collab_runtime_backend nologin');await admin.query('alter role studio_git_runtime_backend nologin');await admin.query('alter role studio_git_public_reader_backend nologin');
 for(const [user,password]of [['studio_collab_runtime_backend',passwords.shared],['studio_git_runtime_backend',passwords.native],['studio_git_public_reader_backend',passwords.public]]){
  const refused=new Pool({...config,user,password,max:1});
  try{await assert.rejects(()=>refused.query('select 1'),{code:'28000'});}finally{await refused.end();}
 }
 assert.deepEqual(await counts(),retained);
 console.log('PASS combined rollback stops both origins, drains all three pools, restores NOLOGIN and preserves actual records and canonical Git digests');
 console.log('PASS combined FORCE RLS catalog: '+tables.map(r=>r.schema+'='+r.tables).join(', '));
 console.log('PASS isolated composition only; no real customer data, production login, provider deployment, OAuth registration or paid resource');
}finally{
 backend?.stop();published?.stop();
 if(server)await new Promise(resolve=>server.close(resolve));
 if(clientRoot)await rm(clientRoot,{recursive:true,force:true});
 await sharedPool?.end();await nativePool?.end();await publicPool?.end();await admin.end();
}
