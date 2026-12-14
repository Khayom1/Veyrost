import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {createServer} from 'node:https';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createStudioProductBackend} from '../studio/product-backend.mjs';
import {productIntegrationBrowserAcceptance} from './studio-product-integration-browser.mjs';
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
let sharedPool,nativePool,server,clientRoot,backend,published;
function run(file,args,{cwd,env}={}){
 return new Promise((resolve,reject)=>execFile(file,args,{cwd,env,timeout:20000,maxBuffer:8*1024*1024,encoding:'buffer'},
  (error,out,stderr)=>error?reject(Error('Synthetic '+file+' command failed: '+stderr.toString().slice(0,600))):resolve(out)));
}
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 const migrations=['native-git-storage','native-git-review','native-git-lifecycle','collaboration-schema',
  'project-schema','discussion-schema','profile-schema','native-git-collaboration'];
 for(const name of migrations)await admin.query(readFileSync('studio/'+name+'.sql','utf8'));
 const tables=(await admin.query("select n.nspname schema,count(*)::int tables,bool_and(c.relrowsecurity and c.relforcerowsecurity) protected from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname like 'studio_%_private' and c.relkind in('r','p') group by n.nspname order by n.nspname")).rows;
 for(const schema of ['studio_identity_private','studio_repo_private','studio_git_private','studio_collab_private','studio_project_private','studio_discussion_private','studio_profile_private','studio_git_collab_private']){
  assert.ok(tables.some(row=>row.schema===schema&&row.protected===true),schema);
 }
 assert.equal((await admin.query("select count(*)::int n from pg_roles where rolname like 'studio_%' and rolcanlogin")).rows[0].n,0);
 const passwords={shared:randomBytes(32).toString('hex'),native:randomBytes(32).toString('hex')};
 await admin.query("alter role studio_collab_runtime_backend login password '"+passwords.shared+"'");
 await admin.query("alter role studio_git_runtime_backend login password '"+passwords.native+"'");
 const config={...base,database:'veyrost_studio',max:2,enableChannelBinding:true,connectionTimeoutMillis:5000,
  statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'};
 sharedPool=new Pool({...config,user:'studio_collab_runtime_backend',password:passwords.shared});
 nativePool=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.native});
 const make=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const users=[make(),make(),make()],tokens=users.map(()=>randomBytes(32).toString('base64url')),active=new Set(users.map(u=>u.sessionId));
 const sessions=new Map(tokens.map((token,i)=>[token,users[i]])),issuer='https://combined-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const u of users)await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[u.ownerId,issuer]);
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
   const response=await backend.gitFetch(new Request(gitOrigin+req.url,{method:req.method,headers:req.headers,
    ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(503).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const gitOrigin='https://127.0.0.1:'+server.address().port,origin='https://studio.veyrost.com';
 const options={enabled:true,isolatedGit:true,gitOrigin,collaborationPool:sharedPool,nativePool,gateway,
  admit:async()=>admitted,gitAdmit:async()=>admitted};
 backend=createStudioProductBackend(options);
 const request=(index,path,data,extra={})=>new Request(origin+path,{method:'POST',headers:{origin,'Content-Type':'application/json',
  cookie:'__Host-studio-session='+tokens[index],...extra},body:JSON.stringify(data)});
 async function api(index,path,data,status=200,app=backend){
  const response=await app.fetch(request(index,path,data));assert.equal(response.status,status,path+' '+data.action);
  if(status!==200)return null;return response.json();
 }
 const org=(i,v,s)=>api(i,'/api/collaboration',v,s),native=(i,v,s)=>api(i,'/api/native-git',v,s);
 const projects=(i,v,s)=>api(i,'/api/projects',v,s),chat=(i,v,s)=>api(i,'/api/discussions',v,s),profile=(i,v,s,app)=>api(i,'/api/profile',v,s,app);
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
 console.log('PASS all optional schemas together: real organization/project/discussion/profile stores retain actor, role, private defaults and cross-organization denial');

 const repositoryId=(await native(0,{action:'create',name:'Combined canonical repository'})).repositoryId;
 await native(0,{action:'accessAdopt',repositoryId,revision:1,accessRevision:0,orgId:alpha,confirmation:'Combined canonical repository'});
 let access=(await native(0,{action:'accessView',repositoryId})).access;
 await native(0,{action:'accessGrant',repositoryId,accessRevision:access.accessRevision,kind:'team',target:team,role:'developer'});
 await native(2,{action:'accessView',repositoryId},403);
 await invite(2,'reviewer');
 access=(await native(0,{action:'accessView',repositoryId})).access;
 await native(0,{action:'accessGrant',repositoryId,accessRevision:access.accessRevision,kind:'subject',target:users[2].ownerId,role:'reviewer'});
 await chat(2,{action:'messages',channelId:teamChannel,cursor:0,threadId:null},403);
 const repo=(await native(1,{action:'list'})).repositories.find(r=>r.repositoryId===repositoryId);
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
 console.log('PASS composed Native Git uses separate verified pool/origin; actual HTTPS clone and canonical workspace/OID/fsck work beside every collaboration schema');

 published=createStudioProductBackend({...options,publicProfiles:true});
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

 await productIntegrationBrowserAcceptance({backend,users,tokens,active,alpha,projectId,repositoryId});
 // Use one organization mutation to revoke every subsequent shared module read.
 await orgEdit(0,alpha,'remove_member',{subjectId:users[1].ownerId});
 await projects(1,{action:'issue',orgId:alpha,projectId,issueId,after:0},403);
 await chat(1,{action:'messages',channelId,cursor:0,threadId:null},403);
 await native(1,{action:'accessView',repositoryId},403);
 await native(1,{action:'workspaceRead',repositoryId,revision:repo.revision,ref:'refs/heads/main',oid:repo.refs['refs/heads/main'],operation:'tree',path:'',offset:0},403);
 await assert.rejects(()=>run('git',[...gitArgs,'ls-remote',remote],{cwd:clientRoot,env:gitEnv}));
 await profile(1,{action:'get'});
 active.delete(users[2].sessionId);
 for(const path of ['/api/collaboration','/api/projects','/api/discussions','/api/profile','/api/native-git']){
  const value=path==='/api/projects'?{action:'list',orgId:alpha}:path==='/api/discussions'?{action:'channels',orgId:alpha}:path==='/api/profile'?{action:'get'}:{action:'list'};
  await api(2,path,value,401);
 }
 active.add(users[2].sessionId);
 admitted=false;await profile(0,{action:'get'},429);admitted=true;
 console.log('PASS one membership removal revokes project, discussion and canonical Git including old broker grant; identity-owned profile stays separate and session revocation denies all modules');

 const counts=async()=>(await admin.query("select (select count(*) from studio_project_private.issues)::int issues,(select count(*) from studio_discussion_private.messages)::int messages,(select count(*) from studio_profile_private.profiles)::int profiles,(select jsonb_agg(jsonb_build_object('id',repository_id,'digest',digest) order by repository_id) from studio_git_private.repositories) git")).rows[0];
 const retained=await counts();backend.stop();published.stop();
 assert.equal(backend.activeRequests,0);
 for(const path of ['/','/auth/start','/api/projects','/api/profile','/git-workspace'])
  assert.equal((await backend.fetch(new Request(origin+path))).status,503);
 assert.equal((await backend.gitFetch(new Request(remote+'/info/refs?service=git-upload-pack'))).status,503);
 await sharedPool.end();sharedPool=null;await nativePool.end();nativePool=null;
 await admin.query('alter role studio_collab_runtime_backend nologin');await admin.query('alter role studio_git_runtime_backend nologin');
 for(const [user,password]of [['studio_collab_runtime_backend',passwords.shared],['studio_git_runtime_backend',passwords.native]]){
  const refused=new Pool({...config,user,password,max:1});
  try{await assert.rejects(()=>refused.query('select 1'),{code:'28000'});}finally{await refused.end();}
 }
 assert.deepEqual(await counts(),retained);
 console.log('PASS combined rollback stops both origins, drains both pools, restores NOLOGIN and preserves actual records and canonical Git digests');
 console.log('PASS combined FORCE RLS catalog: '+tables.map(r=>r.schema+'='+r.tables).join(', '));
 console.log('PASS isolated composition only; no real customer data, production login, provider deployment, OAuth registration or paid resource');
}finally{
 backend?.stop();published?.stop();
 if(server)await new Promise(resolve=>server.close(resolve));
 if(clientRoot)await rm(clientRoot,{recursive:true,force:true});
 await sharedPool?.end();await nativePool?.end();await admin.end();
}
