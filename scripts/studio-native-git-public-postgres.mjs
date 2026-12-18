import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {userInfo,tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {createServer} from 'node:https';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createProfileStore} from '../studio/profile-store.mjs';
import {createNativeGitDraftBackend} from '../studio/native-git-draft-app.mjs';
import {createStudioPublicGitBackend} from '../studio/native-git-public-app.mjs';
import {createGitPublicationStore} from '../studio/native-git-public-store.mjs';
import {gitPublicationAction,publicGitReadAction} from '../studio/native-git-public-service.mjs';
import {createNativeGitApi,createNativeGitGrants,createNativeGitService} from '../studio/native-git-service.mjs';
import {publicGitBrowserAcceptance} from './studio-native-git-public-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg');
const [root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-public-git-pg\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const base={host:'127.0.0.1',port:Number(port),ssl:{ca:readFileSync(root+'/data/server.crt'),rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') name")).rows[0].name,'studio-public-git-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);
 await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end()}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1}),pools=[];let server,work;
function command(file,args,{cwd,env,input}={}){
 return new Promise((resolve,reject)=>{
  const child=execFile(file,args,{cwd,env,encoding:'buffer',timeout:20000,maxBuffer:8*1024*1024},
   (error,out,stderr)=>error?reject(Error('Synthetic command rejected: '+file+' '+args.filter(v=>!v.startsWith('http.')).join(' ')+' '+stderr.toString().slice(0,500))):resolve(out));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 for(const schema of ['native-git-storage','native-git-review','native-git-lifecycle','collaboration-schema','native-git-collaboration','profile-schema','native-git-draft','native-git-public-schema'])
  await admin.query(readFileSync('studio/'+schema+'.sql','utf8'));
 const config={...base,database:'veyrost_studio',max:2,enableChannelBinding:true,connectionTimeoutMillis:5000,statement_timeout:5000,query_timeout:6500,options:'-c search_path=pg_catalog'};
 async function poolFor(user){
  const password=randomBytes(32).toString('hex');await admin.query("alter role "+user+" login password '"+password+"'");
  const pool=new Pool({...config,user,password});pools.push(pool);return pool;
 }
 const nativePool=await poolFor('studio_git_runtime_backend'),orgPool=await poolFor('studio_collab_runtime_backend'),readerPool=await poolFor('studio_git_public_reader_backend');
 const debug=pool=>({options:pool.options,async connect(){
  const c=await pool.connect(),query=c.query.bind(c);
  return {connection:c.connection,ssl:c.ssl,connectionParameters:c.connectionParameters,release:bad=>c.release(bad),
   async query(...args){try{return await query(...args)}catch(e){console.error('Fixture SQL:',e.code,e.message);throw e}}};
 }});
 const make=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,aal:'aal2',anonymous:false,revoked:false});
 const users={a:make(),b:make(),c:make()},active=new Set(Object.values(users).map(u=>u.sessionId)),issuer='https://public-git-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const u of Object.values(users))await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[u.ownerId,issuer]);
 const renew=()=>{for(const u of Object.values(users)){u.mfaAt=Date.now();u.expiresAt=Date.now()+240000}};
 const verify=async(c,i)=>active.has(i.sessionId)&&(await c.query("select current_setting('studio_repo.owner_id',true)=$1 bound",[i.ownerId])).rows[0].bound===true;
 const gateway={verifyLiveSession:verify,verifyBrowserSession:async cookie=>{
  const key=/^fixture=([abc])$/.exec(cookie||'')?.[1],u=users[key];return u&&active.has(u.sessionId)?u:null;
 }};
 const org=createCollaborationStore({pool:orgPool,verifyLiveSession:verify}),profile=createProfileStore({pool:orgPool,verifyLiveSession:verify});
 const namespaces={a:'publisher-one',b:'publisher-two',c:'publisher-three'};
 for(const [key,u] of Object.entries(users))await profile.run(u,{action:'create',username:namespaces[key],displayName:'Private '+key,biography:'PRIVATE_PROFILE_ONLY '+u.ownerId});
 const orgGet=(u,id)=>org.run(u,{action:'get',orgId:id});
 const orgEdit=async(u,id,action,data={})=>org.run(u,{action,orgId:id,revision:(await orgGet(u,id)).organization.revision,...data});
 const alpha=(await org.run(users.a,{action:'create',slug:'publish-alpha',name:'PRIVATE_ALPHA',description:''})).orgId;
 const beta=(await org.run(users.c,{action:'create',slug:'publish-beta',name:'PRIVATE_BETA',description:''})).orgId;
 const invitation=await orgEdit(users.a,alpha,'invite',{recipient:users.b.ownerId,role:'administrator',hours:1});
 await org.run(users.b,{action:'accept',token:invitation.token});
 work=await mkdtemp(join(tmpdir(),'public-git-'));
 await command('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-keyout',join(work,'key'),'-out',join(work,'cert'),'-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost,IP:127.0.0.1']);
 let handler;
 server=createServer({key:await readFile(join(work,'key')),cert:await readFile(join(work,'cert'))},async(req,res)=>{
  try{
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4202496){res.writeHead(413).end();return;}chunks.push(chunk);}
   const response=await handler(new Request(gitOrigin+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(503).end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const gitOrigin='https://127.0.0.1:'+server.address().port;
 const backend=createStudioPublicGitBackend({enabled:true,publicEnabled:true,nativePool:debug(nativePool),readerPool:debug(readerPool),
  gateway,admit:async()=>true,gitAdmit:async()=>true,gitOrigin,isolatedGit:true});
 const {store,reader,nativeStore}=backend,broker=createNativeGitGrants({store:nativeStore});
 const privateGit=createNativeGitService({enabled:true,isolated:true,origin:gitOrigin,store:nativeStore,broker,admit:async()=>true});
 handler=request=>new URL(request.url).pathname.startsWith('/public/')?backend.gitFetch(request):privateGit(request);
 const git=(cwd,args,secret)=>command('git',['-c','credential.helper=','-c','core.hooksPath=/dev/null','-c','http.sslCAInfo='+join(work,'cert'),...args],{
  cwd,env:{PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file:https',
   GIT_AUTHOR_NAME:'Synthetic public author',GIT_AUTHOR_EMAIL:'git-author@example.invalid',GIT_COMMITTER_NAME:'Synthetic public author',GIT_COMMITTER_EMAIL:'git-author@example.invalid',
   ...(secret?{GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.extraHeader',GIT_CONFIG_VALUE_0:'Authorization: Basic '+Buffer.from('studio:'+secret).toString('base64')}:{})}});
 const client=join(work,'source');await mkdir(client);await git(client,['init','-q','--initial-branch=main']);
 await writeFile(join(client,'README.md'),'# Public fixture\n\nEarlier README.\n');await writeFile(join(client,'old-history.txt'),'Retained public history\n');
 await git(client,['add','.']);await git(client,['commit','-qm','Original history']);
 const oldOid=(await git(client,['rev-parse','HEAD'])).toString().trim();
 const binary=Buffer.from([0,255,8,7,0,128]);await writeFile(join(client,'binary.dat'),binary);
 await writeFile(join(client,'README.md'),'# Public fixture\n\nLiteral needle.* content.\n<script>window.publicGitXss=1</script>\n');
 await git(client,['rm','old-history.txt']);await git(client,['add','.']);await git(client,['commit','-qm','Original binary and inert README']);
 const canonicalOid=(await git(client,['rev-parse','HEAD'])).toString().trim();
 await git(client,['bundle','create','--version=2',join(work,'initial.bundle'),'--all']);
 const initial={bundle:await readFile(join(work,'initial.bundle')),refs:{'refs/heads/main':canonicalOid}};
 const own=await nativeStore.create(users.a,'PRIVATE_REPOSITORY_NAME',initial),orgRepo=await nativeStore.create(users.b,'PRIVATE_ORG_REPOSITORY',initial);
 const foreign=await nativeStore.create(users.c,'PRIVATE_FOREIGN_REPOSITORY',initial);
 await nativeStore.collaborate(users.b,{action:'accessAdopt',repositoryId:orgRepo.repositoryId,revision:1,accessRevision:0,orgId:alpha,confirmation:'PRIVATE_ORG_REPOSITORY'});
 await nativeStore.collaborate(users.c,{action:'accessAdopt',repositoryId:foreign.repositoryId,revision:1,accessRevision:0,orgId:beta,confirmation:'PRIVATE_FOREIGN_REPOSITORY'});
 const req=(key,data)=>new Request('https://studio.veyrost.com/api/git-publication',{method:'POST',
  headers:{origin:'https://studio.veyrost.com','content-type':'application/json',cookie:'fixture='+key},body:JSON.stringify(data)});
 const call=async(key,data,status=200)=>{
  const response=await backend.fetch(req(key,data));assert.equal(response.status,status,key+' '+data.action);
  return response.headers.get('content-type')?.includes('json')?response.json():null;
 };
 const prepare=(key,id)=>call(key,{action:'prepare',repositoryId:id});
 const payload=(prepared,key,slug,publicationRevision=0)=>({action:'publish',repositoryId:prepared.repositoryId,revision:prepared.revision,authority:prepared.authority,
  digest:prepared.digest,namespace:namespaces[key],slug,title:'Public <img src=x onerror=alert(1)> fixture',publicationRevision,
  confirmation:'PUBLISH ALL HISTORY '+namespaces[key]+'/'+slug});
 const publish=async(key,id,slug,rev=0)=>call(key,payload(await prepare(key,id),key,slug,rev));
 const listing=key=>call(key,{action:'list'});
 const publicRequest=(path,method='GET',data)=>new Request('https://studio.veyrost.com'+path,{method,
  headers:method==='POST'?{origin:'https://studio.veyrost.com','content-type':'application/json'}:{},...(data?{body:JSON.stringify(data)}:{})});

 // A repository-first browser controls flow must exercise the real create
 // endpoint (not the seeded store above). Visibility is a second authorized
 // operation: the same canonical ID remains private, with only a pinned
 // immutable snapshot published under the selected public URL.
 const control=createNativeGitApi({enabled:true,origin:gitOrigin,store:nativeStore,broker,
  verifyBrowserSession:gateway.verifyBrowserSession,admit:async()=>true});
 async function nativeCall(key,data,status=200){
  const response=await control(new Request('https://studio.veyrost.com/api/native-git',{method:'POST',
   headers:{origin:'https://studio.veyrost.com','content-type':'application/json',...(key?{cookie:'fixture='+key}:{})},
   body:JSON.stringify(data)}));
  assert.equal(response.status,status,'repository-first '+(key||'anonymous')+' '+data.action);
  return response.ok?response.json():null;
 }
 await nativeCall(null,{action:'create',name:'Anonymous creation denied'},401);
 await nativeCall('a',{action:'create',name:'Implicit visibility rejected',visibility:'public'},400);
 const privateFirst=await nativeCall('a',{action:'create',name:'Repository-first private'});
 const publicFirst=await nativeCall('a',{action:'create',name:'Repository-first public'});
 assert.notEqual(privateFirst.repositoryId,publicFirst.repositoryId);
 const ref='refs/heads/main';
 function workspaceData(repo,path='README.md',branch=ref){
  return {action:'workspaceRead',repositoryId:repo.repositoryId,revision:repo.revision,ref:branch,
   oid:repo.refs[branch],operation:'file',path};
 }
 for(const firstRepo of [privateFirst,publicFirst]){
  const before=await nativeStore.get(users.a,firstRepo.repositoryId);
  assert.equal(before.revision,1);
  assert.match(before.refs[ref],/^[a-f0-9]{40}$/);
  const command=workspaceData(before);
  assert.equal((await nativeCall('a',command)).oid,before.refs[ref]);
  await nativeCall('b',command,403);
  await nativeCall(null,command,401);
 }
 const discovery='/api/public-git?query=repository-first&after=';
 assert.deepEqual((await (await backend.fetch(publicRequest(discovery))).json()).repositories,[]);
 const publicPath='/api/public-git/'+namespaces.a+'/repository-first-public';
 assert.equal((await backend.fetch(publicRequest(publicPath))).status,404);
 const firstPrepared=await prepare('a',publicFirst.repositoryId);
 await call('a',{...payload(firstPrepared,'a','repository-first-public'),confirmation:'Publish'},400);
 assert.equal((await backend.fetch(publicRequest(publicPath))).status,404);
 const pinned=(await call('a',payload(firstPrepared,'a','repository-first-public'))).publication;
 const anonymousNamed=await (await backend.fetch(publicRequest(discovery))).json();
 assert.deepEqual(anonymousNamed.repositories.map(x=>x.slug),['repository-first-public']);
 assert.equal(JSON.stringify(anonymousNamed).includes(privateFirst.repositoryId),false);
 assert.equal(JSON.stringify(anonymousNamed).includes(publicFirst.repositoryId),false);
 const initialPublic=await (await backend.fetch(publicRequest(publicPath))).json();
 assert.equal(initialPublic.repository.snapshotId,pinned.snapshotId);
 const original=await nativeStore.get(users.a,publicFirst.repositoryId);
 const fork=join(work,'repository-first-edit'),firstRemote=gitOrigin+'/git/'+publicFirst.repositoryId+'.git';
 const readGrant=await broker.issue(users.a,publicFirst.repositoryId,'read',null);
 await git(work,['clone','--quiet',firstRemote,fork],readGrant.secret);
 assert.equal((await git(fork,['rev-parse','HEAD'])).toString().trim(),original.refs[ref]);
 const draftApp=createNativeGitDraftBackend({enabled:true,isolated:true,pool:debug(nativePool),gateway,admit:async()=>true});
 async function draftCall(key,data,status=200){
  const response=await draftApp.fetch(new Request('https://studio.veyrost.com/api/native-draft',{method:'POST',
   headers:{origin:'https://studio.veyrost.com','content-type':'application/json',cookie:'fixture='+key},
   body:JSON.stringify(data)}));
  assert.equal(response.status,status,'repository-first editor '+key+' '+data.action);
  return response.json();
 }
 const workRef='refs/heads/next-revision';
 await draftCall('a',{action:'createBranch',repositoryId:publicFirst.repositoryId,revision:original.revision,
  baseRef:ref,baseOid:original.refs[ref],ref:workRef});
 const withBranch=await nativeStore.get(users.a,publicFirst.repositoryId);
 let out=await draftCall('a',{action:'open',repositoryId:publicFirst.repositoryId,revision:withBranch.revision,
  ref:workRef,oid:withBranch.refs[workRef]});
 const draftId=out.draft.draftId,changeId=randomUUID(),text='Next private version\n';
 await draftCall('b',{action:'get',draftId},403);
 out=await draftCall('a',{action:'save',draftId,revision:out.draft.revision,
  changes:[{id:changeId,kind:'create',path:'WORK.md',target:null,content:text}]});
 out=await draftCall('a',{action:'stage',draftId,revision:out.draft.revision,changeId,staged:true});
 const commit=await draftCall('a',{action:'commit',draftId,revision:out.draft.revision,message:'Work in the same canonical repo'});
 const edited=commit.committedOid;
 assert.match(edited,/^[a-f0-9]{40}$/);
 assert.notEqual(edited,original.refs[ref]);
 draftApp.stop();
 const latestGrant=await broker.issue(users.a,publicFirst.repositoryId,'read',null);
 await git(fork,['fetch','--quiet',firstRemote,workRef],latestGrant.secret);
 assert.equal((await git(fork,['show',edited+':WORK.md'])).toString(),text);
 const current=await nativeStore.get(users.a,publicFirst.repositoryId);
 assert.equal(current.repositoryId,original.repositoryId);
 assert.equal(current.refs[workRef],edited);
 assert.equal(current.refs[ref],original.refs[ref]);
 assert.ok(current.revision>original.revision);
 assert.equal((await nativeCall('a',workspaceData(current,'WORK.md',workRef))).oid,edited);
 await nativeCall('a',workspaceData(original),409);
 const unchangedSnapshot=await (await backend.fetch(publicRequest(publicPath))).json();
 assert.deepEqual(unchangedSnapshot,initialPublic);
 assert.equal(Object.values(unchangedSnapshot.refs).includes(edited),false);
 assert.equal(Object.hasOwn(unchangedSnapshot.refs,workRef),false);
 await call('a',{action:'withdraw',publicationId:pinned.publicationId,revision:pinned.revision});
 assert.equal((await backend.fetch(publicRequest(publicPath))).status,404);
 assert.equal((await nativeCall('a',workspaceData(current,'WORK.md',workRef))).oid,edited);
 assert.deepEqual((await (await backend.fetch(publicRequest(discovery))).json()).repositories,[]);
 console.log('PASS authenticated repository-first API creation, private absence, explicit public discovery, same canonical draft commit and immutable snapshot withdrawal');

 assert.deepEqual((await reader.search('','')).repositories,[]);
 assert.equal(await reader.lookup(namespaces.a,'personal'),null);
 await call('b',{action:'prepare',repositoryId:own.repositoryId},403);
 await call('c',{action:'prepare',repositoryId:orgRepo.repositoryId},403);
 await call('b',{action:'prepare',repositoryId:orgRepo.repositoryId},403);
 assert.equal((await call('b',{action:'status',repositoryId:orgRepo.repositoryId})).canPublish,false);
 const prepared=await prepare('a',own.repositoryId);assert.deepEqual(prepared.scan.findings,[]);
 await call('a',{...payload(prepared,'a','personal'),namespace:namespaces.b,confirmation:'PUBLISH ALL HISTORY '+namespaces.b+'/personal'},403);
 await call('a',{...payload(prepared,'a','personal'),confirmation:'Publish'},400);
 const first=(await call('a',payload(prepared,'a','personal'))).publication;
 await assert.rejects(()=>admin.query('update studio_git_public_private.snapshots set digest=digest where id=$1',[first.snapshotId]),{code:'42501'});
 await assert.rejects(()=>admin.query('update studio_git_public_private.publications set publisher=$1 where id=$2',[users.b.ownerId,first.publicationId]),{code:'42501'});
 let published=await reader.lookup(namespaces.a,'personal');assert.equal(published.metadata.snapshotId,first.snapshotId);
 assert.deepEqual(published.bundle,initial.bundle);assert.deepEqual(published.refs,initial.refs);
 const anonymous=await reader.search('','');assert.equal(anonymous.repositories.length,1);
 const anonText=JSON.stringify(anonymous);
 for(const marker of [users.a.ownerId,users.b.ownerId,users.c.ownerId,own.repositoryId,orgRepo.repositoryId,alpha,beta,'PRIVATE_PROFILE_ONLY','PRIVATE_REPOSITORY_NAME','PRIVATE_ALPHA'])
  assert.equal(anonText.includes(marker),false);
 assert.deepEqual(Object.keys(anonymous.repositories[0]).sort(),['digest','namespace','publicationId','publishedAt','revision','slug','snapshotId','title']);
 assert.equal((await profile.publicRead({action:'lookup',username:namespaces.a})).profile,null);
 console.log('PASS three identities/two organizations, private default, actual owner-only disclosure, namespace anti-squatting and exact anonymous projection');

 const remote=gitOrigin+'/public/'+namespaces.a+'/personal.git',clone=join(work,'anonymous');
 await git(work,['clone','--quiet',remote,clone]);assert.equal((await git(clone,['rev-parse','HEAD'])).toString().trim(),canonicalOid);
 assert.deepEqual(await git(clone,['show',canonicalOid+':binary.dat']),binary);
 assert.equal((await git(clone,['show',oldOid+':old-history.txt'])).toString(),'Retained public history\n');
 await git(clone,['fsck','--strict']);await assert.rejects(()=>git(clone,['push',remote,'HEAD:refs/heads/anonymous-write']));
 await git(client,['checkout','-b','unpublished']);await writeFile(join(client,'PRIVATE_NEW_FILE.txt'),'Private subsequent commit\n');
 await git(client,['add','.']);await git(client,['commit','-qm','Unpublished subsequent commit']);
 const nextOid=(await git(client,['rev-parse','HEAD'])).toString().trim(),grant=await broker.issue(users.a,own.repositoryId,'write','refs/heads/unpublished');
 assert.equal((await git(client,['show',nextOid+':PRIVATE_NEW_FILE.txt'])).toString(),'Private subsequent commit\n');
 await git(client,['push',gitOrigin+'/git/'+own.repositoryId+'.git','HEAD:refs/heads/unpublished'],grant.secret);
 published=await reader.lookup(namespaces.a,'personal');assert.deepEqual(published.refs,initial.refs);assert.deepEqual(published.bundle,initial.bundle);
 assert.equal((await git(clone,['ls-remote',remote])).toString().includes(nextOid),false);
 await call('a',payload(prepared,'a','personal',first.revision),409);
 const next=(await publish('a',own.repositoryId,'personal',first.revision)).publication;
 assert.equal((await reader.lookup(namespaces.a,'personal')).refs['refs/heads/unpublished'],nextOid);
 assert.equal((await git(clone,['ls-remote',remote,'refs/heads/unpublished'])).toString().split(/\s/)[0],nextOid);
 await git(clone,['fetch',remote,'refs/heads/unpublished:refs/remotes/origin/unpublished']);
 assert.equal((await git(clone,['rev-parse','refs/remotes/origin/unpublished'])).toString().trim(),nextOid);
 assert.equal((await git(clone,['show',nextOid+':PRIVATE_NEW_FILE.txt'])).toString(),'Private subsequent commit\n');
 console.log('PASS real TLS anonymous clone/fetch, original OIDs/binary/history, push denial, private-push isolation and explicit pinned republish');

 const unsafe=join(work,'unsafe');await mkdir(unsafe);await git(unsafe,['init','-q','--initial-branch=main']);
 const marker='gh'+'p_'+'Z'.repeat(36);await writeFile(join(unsafe,'removed.txt'),marker);await git(unsafe,['add','.']);await git(unsafe,['commit','-qm','Synthetic historical candidate']);
 await git(unsafe,['rm','removed.txt']);await writeFile(join(unsafe,'README.md'),'Current clean view\n');await git(unsafe,['add','.']);await git(unsafe,['commit','-qm','Remove current candidate']);
 const unsafeOid=(await git(unsafe,['rev-parse','HEAD'])).toString().trim();await git(unsafe,['bundle','create','--version=2',join(work,'unsafe.bundle'),'--all']);
 const unsafeRepo=await nativeStore.create(users.a,'Synthetic rejected history',{bundle:await readFile(join(work,'unsafe.bundle')),refs:{'refs/heads/main':unsafeOid}});
 const unsafePrepared=await prepare('a',unsafeRepo.repositoryId);assert.equal(unsafePrepared.scan.findings[0].kind,'github-token');assert.equal(JSON.stringify(unsafePrepared.scan).includes(marker),false);
 await call('a',payload(unsafePrepared,'a','unsafe-history'),409);assert.equal(await reader.lookup(namespaces.a,'unsafe-history'),null);
 active.delete(users.a.sessionId);await call('a',{action:'prepare',repositoryId:own.repositoryId},401);active.add(users.a.sessionId);
 await assert.rejects(()=>gitPublicationAction({nativeStore,store,session:{...users.a,mfaAt:Date.now()-300001},data:{action:'prepare',repositoryId:own.repositoryId},stillAllowed:()=>true}),{code:'ACCESS_DENIED'});
 console.log('PASS actual deleted-history candidate blocks publication, aggregate-only findings, revoked and expired MFA sessions');

 const orgPublication=(await publish('a',orgRepo.repositoryId,'organization')).publication;
 await orgEdit(users.a,alpha,'member_role',{subjectId:users.b.ownerId,role:'owner',confirmation:'publish-alpha'});
 const bPublication=(await publish('b',orgRepo.repositoryId,'owned-before-removal')).publication;
 await orgEdit(users.a,alpha,'remove_member',{subjectId:users.b.ownerId});
 await call('b',{action:'prepare',repositoryId:orgRepo.repositoryId},403);
 const cleanupOnly=createStudioPublicGitBackend({enabled:true,publicEnabled:false,nativePool,gateway,admit:async()=>true});
 assert.equal((await cleanupOnly.fetch(req('b',{action:'withdraw',publicationId:bPublication.publicationId,revision:bPublication.revision}))).status,200);
 assert.equal(await reader.lookup(namespaces.b,'owned-before-removal'),null);
 await call('c',{action:'withdraw',publicationId:orgPublication.publicationId,revision:orgPublication.revision},403);
 console.log('PASS current organization owner publication and former-publisher cleanup after membership revocation');

 const report={requestId:randomUUID(),reason:'security',message:'\t'.repeat(500)+'bounded'};
 assert.deepEqual(await reader.report(namespaces.a,'personal',report),{accepted:true});
 assert.deepEqual(await reader.report(namespaces.a,'personal',report),{accepted:true});
 await assert.rejects(()=>reader.report(namespaces.a,'personal',{...report,message:'Changed replay'}),{code:'CONFLICT'});
 const detail=await call('a',{action:'reports',publicationId:next.publicationId});assert.equal(detail.reports.length,1);assert.ok(detail.events.some(e=>e.action==='publish'));
 await call('a',{action:'reportReviewed',publicationId:next.publicationId,revision:detail.publication.revision,reportId:detail.reports[0].id});
 await call('b',{action:'reports',publicationId:next.publicationId},403);
 for(let n=0;n<15;n++)await reader.report(namespaces.a,'personal',{requestId:randomUUID(),reason:'other',message:'\t'.repeat(511)+'x'});
 await assert.rejects(()=>reader.report(namespaces.a,'personal',{requestId:randomUUID(),reason:'other',message:'At cap'}),{code:'CAPACITY'});
 const capped=await call('a',{action:'reports',publicationId:next.publicationId});assert.equal(capped.reports.length,16);assert.ok(Buffer.byteLength(JSON.stringify(capped))<131072);
 console.log('PASS persisted private abuse reports, payload-bound idempotency, 16 worst-escaped messages, moderation and bounded audit');

 const access=await readerPool.connect();
 try{
  await assert.rejects(()=>access.query('select * from studio_git_public_private.snapshots'),{code:'42501'});
  await access.query('begin');await access.query('set local role studio_git_public_reader');
  await assert.rejects(()=>access.query('select * from studio_git_private.repositories'),{code:'42501'});
  await access.query('rollback');await assert.rejects(()=>access.query('set role studio_git_public_owner'),{code:'42501'});
 }finally{access.release(true)}
 await admin.query('grant select on studio_git_public_private.snapshots to studio_git_public_reader');
 await assert.rejects(()=>reader.search('',''),{code:'ACCESS_DENIED'});
 await admin.query('revoke select on studio_git_public_private.snapshots from studio_git_public_reader');
 assert.ok((await reader.search('','')).repositories.length>=2);
 const disabled=createStudioPublicGitBackend({enabled:true,publicEnabled:false,nativePool,gateway,admit:async()=>true});
 assert.equal((await disabled.fetch(publicRequest('/public-repositories'))).status,503);
 const p=await prepare('a',orgRepo.repositoryId);
 assert.equal((await disabled.fetch(req('a',payload(p,'a','disabled-gate')))).status,503);
 console.log('PASS separate anonymous function-only pool, direct private/table/owner denial, grant drift fails closed and default-disabled release gate');

 renew();
 await publicGitBrowserAcceptance({backend,users,active,ownId:own.repositoryId,namespaces,publish,listing});
 console.log('PASS actual Chromium three-language publication, anonymous repository, inert README, verified raw/bundle downloads, lifecycle and accessibility');

 // A public projection transaction must finish before a concurrent withdrawal.
 let pub=(await listing('a')).publications.find(p=>p.publicationId===orgPublication.publicationId);
 const holding=await readerPool.connect();let withdrawn=false,withdrawing;
 try{
  await holding.query('begin');await holding.query('set local role studio_git_public_reader');
  assert.equal((await holding.query('select * from studio_git_public_private.public_lookup($1,$2)',[namespaces.a,'organization'])).rowCount,1);
  withdrawing=store.run(users.a,{action:'withdraw',publicationId:pub.publicationId,revision:pub.revision}).then(value=>{withdrawn=true;return value});
  for(let n=0;n<50;n++){
   const wait=(await admin.query("select count(*)::int n from pg_locks where locktype='advisory' and classid=87125908 and objid=1 and not granted")).rows[0].n;
   if(wait)break;await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.equal(withdrawn,false);
  assert.ok((await admin.query("select count(*)::int n from pg_locks where locktype='advisory' and classid=87125908 and objid=1 and not granted")).rows[0].n>=1);
  await holding.query('commit');await withdrawing;
 }finally{try{await holding.query('rollback')}catch{}holding.release()}
 assert.equal(await reader.lookup(namespaces.a,'organization'),null);
 pub=(await listing('a')).publications.find(p=>p.publicationId===next.publicationId);
 let reads=0;const withdrawingReader={async lookup(n,g,alive){
  if(++reads===2)await store.run(users.a,{action:'withdraw',publicationId:pub.publicationId,revision:pub.revision});
  return reader.lookup(n,g,alive);
 }};
 await assert.rejects(()=>publicGitReadAction({reader:withdrawingReader,namespace:namespaces.a,slug:'personal',operation:'workspace',
  data:{revision:pub.revision,ref:'refs/heads/main',oid:canonicalOid,operation:'tree',path:'',offset:0},stillAllowed:()=>true}),{code:'CONFLICT'});
 assert.equal(await reader.lookup(namespaces.a,'personal'),null);
 await assert.rejects(()=>git(clone,['ls-remote',remote]));
 console.log('PASS actual PostgreSQL withdrawal serialization, in-flight Git read suppression and fresh anonymous clone denial');

 const cleanPrepared=await prepare('a',own.repositoryId);
 let checks=0;const lateStore=createGitPublicationStore({pool:nativePool,verifyLiveSession:async(c,i)=>++checks===1&&await verify(c,i)});
 const scan=cleanPrepared.scan,candidate=payload(cleanPrepared,'a','late-proof');
 await assert.rejects(()=>lateStore.publish(users.a,candidate,scan),{code:'ACCESS_DENIED'});
 assert.equal(await reader.lookup(namespaces.a,'late-proof'),null);
 const races=await Promise.allSettled([store.publish(users.a,candidate,scan),store.publish(users.a,candidate,scan)]);
 assert.equal(races.filter(r=>r.status==='fulfilled').length,1);assert.equal(races.find(r=>r.status==='rejected').reason.code,'CONFLICT');
 console.log('PASS final live-proof rollback and one-winner publication CAS');

 // Genuine large Git bundles are retained as synthetic history. A concurrent
 // two-repository publication race has room for exactly one durable bundle.
 renew();
 const large=join(work,'large');await mkdir(large);await git(large,['init','-q','--initial-branch=main']);
 for(let n=0;n<3;n++)await writeFile(join(large,'binary-'+n),randomBytes(900000));
 await git(large,['add','.']);await git(large,['commit','-qm','Synthetic quota objects']);
 const largeOid=(await git(large,['rev-parse','HEAD'])).toString().trim();await git(large,['bundle','create','--version=2',join(work,'large.bundle'),'--all']);
 const largeValue={bundle:await readFile(join(work,'large.bundle')),refs:{'refs/heads/main':largeOid}};
 assert.ok(largeValue.bundle.length>2600000&&largeValue.bundle.length<2900000);
 const largeA=await nativeStore.create(users.a,'Large A',largeValue),largeC=await nativeStore.create(users.c,'Large C',largeValue);
 const seed=(await listing('a')).publications.find(x=>x.slug==='late-proof');
 for(let n=2;n<=6;n++)await admin.query(
  'insert into studio_git_public_private.snapshots(publication_id,number,bundle,refs,digest,source_revision,source_authority,scan_version,scan_objects,scan_bytes) '+
  "values($1,$2,$3,$4::jsonb,encode(sha256($3),'hex'),1,'private','literal-object-v1',5,2700100)",
  [seed.publicationId,n,largeValue.bundle,JSON.stringify(largeValue.refs)]);
 const prepA=await prepare('a',largeA.repositoryId),prepC=await prepare('c',largeC.repositoryId);
 const quota=await Promise.allSettled([
  store.publish(users.a,payload(prepA,'a','quota-race'),prepA.scan),
  store.publish(users.c,payload(prepC,'c','quota-race'),prepC.scan)
 ]);
 assert.equal(quota.filter(x=>x.status==='fulfilled').length,1);assert.equal(quota.find(x=>x.status==='rejected').reason.code,'CAPACITY');
 assert.ok(Number((await admin.query('select sum(octet_length(bundle)) n from studio_git_public_private.snapshots')).rows[0].n)<=16777216);
 console.log('PASS actual binary Git retained-storage quota and serialized two-repository publication race');

 // Administrative fixture seeding saturates the bounded audit. These synthetic
 // rows do not represent accepted user writes; the tested operation is cleanup.
 await admin.query(
  'insert into studio_git_public_private.publications(repository_id,namespace,slug,title,publisher) '+
  "select $1,$2,'capacity-'||lpad(n::text,3,'0'),'Synthetic capacity',$3 from generate_series(1,32-(select count(*)::int from studio_git_public_private.publications)) n",
  [own.repositoryId,namespaces.a,users.a.ownerId]);
 await admin.query(
  'insert into studio_git_public_private.events(publication_id,revision,actor,action) '+
  "select p.id,n,$1,'report_reviewed' from studio_git_public_private.publications p cross join generate_series(1,64) n "+
  'where not exists(select from studio_git_public_private.events e where e.publication_id=p.id and e.revision=n) '+
  'order by p.id,n limit (2048-(select count(*)::int from studio_git_public_private.events))',[users.a.ownerId]);
 await admin.query('update studio_git_public_private.publications set revision=64');
 assert.equal(Number((await admin.query('select count(*) n from studio_git_public_private.events')).rows[0].n),2048);
 await assert.rejects(()=>store.publish(users.c,{...payload(prepC,'c','quota-race'),publicationRevision:64},prepC.scan),e=>['CAPACITY','CONFLICT'].includes(e.code));
 for(const key of ['a','b','c']){
  for(const record of (await listing(key)).publications.filter(p=>p.active))
   await store.run(users[key],{action:'withdraw',publicationId:record.publicationId,revision:record.revision});
 }
 assert.equal((await reader.search('','')).repositories.length,0);
 assert.ok(Number((await admin.query('select count(*) n from studio_git_public_private.events')).rows[0].n)<=2080);
 console.log('PASS ordinary audit saturation retains bounded withdrawal reserve');

 backend.stop();assert.equal((await backend.fetch(publicRequest('/public-repositories'))).status,503);
 for(const pool of pools)await pool.end();pools.length=0;
 for(const role of ['studio_git_runtime_backend','studio_collab_runtime_backend','studio_git_public_reader_backend'])await admin.query('alter role '+role+' nologin');
 assert.equal((await admin.query("select bool_and(not rolcanlogin) safe from pg_roles where rolname like 'studio_%_backend'")).rows[0].safe,true);
 assert.ok(Number((await admin.query('select count(*) n from studio_git_public_private.snapshots')).rows[0].n)>0);
 console.log('PASS rollback stops admissions, disables logins and preserves immutable snapshot/audit evidence without public routes');
}finally{
 await Promise.allSettled(pools.map(p=>p.end()));await admin.end();
 if(server)await new Promise(resolve=>server.close(resolve));
 if(work)await rm(work,{recursive:true,force:true});
}
