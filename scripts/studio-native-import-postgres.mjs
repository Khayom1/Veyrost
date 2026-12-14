import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {userInfo} from 'node:os';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {createServer} from 'node:https';
import {join} from 'node:path';
import {buildStandalonePlan} from './studio-standalone-postgres-plan.mjs';
import {createCollaborationStore} from '../studio/collaboration-store.mjs';
import {createCollaborativeNativeGitStore} from '../studio/native-git-collaboration-store.mjs';
import {createNativeGitImportStore} from '../studio/native-git-import-store.mjs';
import {createNativeGitImportBackend} from '../studio/native-git-import-app.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
import {inspectNativeImport} from '../studio/native-git-import.mjs';
import {createNativeGitGrants,createNativeGitService} from '../studio/native-git-service.mjs';
import {importBrowserAcceptance} from './studio-native-import-browser.mjs';
const {Pool}=createRequire(import.meta.url)('pg'),[root,port]=process.argv.slice(2);
assert.match(root,/^\/tmp\/studio-native-import-pg\.[A-Za-z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const cert=readFileSync(root+'/data/server.crt'),base={host:'127.0.0.1',port:Number(port),ssl:{ca:cert,rejectUnauthorized:true,servername:'localhost'}};
const adminConfig={...base,user:userInfo().username,password:readFileSync(root+'/admin','utf8').trim()};
const bootstrap=new Pool({...adminConfig,database:'postgres'});
try{
 assert.equal((await bootstrap.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-native-import-fixture');
 assert.match((await bootstrap.query('show server_version')).rows[0].server_version,/^17\./);await bootstrap.query('create database veyrost_studio');
}finally{await bootstrap.end();}
const admin=new Pool({...adminConfig,database:'veyrost_studio',max:1});
let pool,orgPool,server,clientRoot,app;
function run(file,args,{cwd,env}={}){
 return new Promise((resolve,reject)=>execFile(file,args,{cwd,env,timeout:20000,maxBuffer:8*1024*1024,encoding:'buffer'},
  (error,out,stderr)=>error?reject(Error('Synthetic '+file+' failed: '+stderr.toString().slice(0,500))):resolve(out)));
}
const envelope=(data,bundle=Buffer.alloc(0))=>{const meta=Buffer.from(JSON.stringify(data)),head=Buffer.alloc(4);head.writeUInt32BE(meta.length);return Buffer.concat([head,meta,bundle]);};
try{
 await admin.query(buildStandalonePlan('veyrost_studio'));
 for(const name of ['native-git-storage','native-git-review','native-git-lifecycle','collaboration-schema',
  'project-schema','discussion-schema','profile-schema','native-git-collaboration','native-git-public-schema','native-git-draft','native-git-import'])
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
 const issuer='https://import-fixture.example.invalid/auth/v1';
 await admin.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 for(const user of Object.values(users))await admin.query('insert into studio_identity_private.subjects(id,issuer) values($1,$2)',[user.ownerId,issuer]);
 const verify=async(connection,user)=>active.has(user.sessionId)&&
  (await connection.query("select current_setting('studio_repo.owner_id',true)=$1 as bound",[user.ownerId])).rows[0].bound===true;
 const native=createCollaborativeNativeGitStore({pool:debug,verifyLiveSession:verify});
 const imports=createNativeGitImportStore({pool:debug,verifyLiveSession:verify}),org=createCollaborationStore({pool:orgPool,verifyLiveSession:verify});
 const orgGet=(user,id)=>org.run(user,{action:'get',orgId:id});
 const orgEdit=async(user,id,action,data={})=>org.run(user,{action,orgId:id,revision:(await orgGet(user,id)).organization.revision,...data});
 const alpha=(await org.run(a,{action:'create',slug:'import-alpha',name:'Import alpha',description:''})).orgId;
 const beta=(await org.run(c,{action:'create',slug:'import-beta',name:'Import beta',description:''})).orgId;
 const invite=await orgEdit(a,alpha,'invite',{recipient:b.ownerId,role:'administrator',hours:1});await org.run(b,{action:'accept',token:invite.token});
 await assert.rejects(()=>orgGet(b,beta),{code:'ACCESS_DENIED'});
 const gateway={verifyBrowserSession:async header=>{
  const user=users[/^fixture=(a|b|c)$/.exec(header||'')?.[1]];return user&&active.has(user.sessionId)?user:null;
 },verifyLiveSession:verify};
 app=createNativeGitImportBackend({enabled:true,isolated:true,pool:debug,gateway,admit:async()=>true});
 const request=(who,data,bundle)=>new Request('https://studio.veyrost.com/api/native-import',{method:'POST',
  headers:{Origin:'https://studio.veyrost.com','Content-Type':'application/vnd.veyrost.git-import',cookie:'fixture='+who},body:envelope(data,bundle)});
 async function api(who,data,bundle,status=200){const r=await app.fetch(request(who,data,bundle)),value=await r.json();
  assert.equal(r.status,status,'Import API '+who+' '+data.action+' '+(value.error||''));return value;}
 const listing=who=>api(who,{action:'list'});
 const evidence=async()=>(await admin.query("select (select jsonb_agg(jsonb_build_object('id',repository_id,'digest',digest) order by repository_id) from studio_git_private.repositories) repositories,"+
  "(select count(*)::int from studio_git_private.audit) audit,(select count(*)::int from studio_git_import_private.receipts) receipts,"+
  "(select to_jsonb(g) from studio_git_private.global_budget g) global_budget,"+
  "(select jsonb_agg(to_jsonb(o) order by owner_id) from studio_git_private.owner_budget o) owner_budget")).rows[0];

 clientRoot=await mkdtemp('/tmp/studio-native-import-client-');let gitHandler;
 server=createServer({key:readFileSync(root+'/data/server.key'),cert},async(req,res)=>{
  try{const chunks=[];let bytes=0;for await(const chunk of req){if((bytes+=chunk.length)>8388608){res.writeHead(413).end();return;}chunks.push(chunk);}
   const response=await gitHandler(new Request(gitOrigin+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(503).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const gitOrigin='https://127.0.0.1:'+server.address().port,broker=createNativeGitGrants({store:native});
 gitHandler=createNativeGitService({enabled:true,isolated:true,origin:gitOrigin,store:native,broker,admit:async()=>true});
 const git=async(cwd,args,ticket)=>{
  const env={PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',
   GIT_AUTHOR_NAME:'Original imported author',GIT_AUTHOR_EMAIL:'original-import@example.invalid',GIT_COMMITTER_NAME:'Original imported author',GIT_COMMITTER_EMAIL:'original-import@example.invalid'};
  if(ticket){env.GIT_CONFIG_COUNT='1';env.GIT_CONFIG_KEY_0='http.extraHeader';env.GIT_CONFIG_VALUE_0='Authorization: Basic '+Buffer.from('studio:'+ticket.secret).toString('base64');}
  return run('git',['-c','credential.helper=','-c','core.hooksPath=/dev/null','-c','http.sslCAInfo='+root+'/data/server.crt',...args],{cwd,env});
 };
 const source=join(clientRoot,'source');await mkdir(source);await git(source,['init','-q','--initial-branch=main']);
 const privateText='PRIVATE IMPORTED CONTENT never copied into receipts\n',binary=Buffer.from([0,255,2,128,0,7]);
 await writeFile(join(source,'README.md'),privateText);await writeFile(join(source,'binary.dat'),binary);await git(source,['add','.']);await git(source,['commit','-qm','Original first commit']);
 const firstOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
 await git(source,['checkout','-qb','feature']);await writeFile(join(source,'feature.txt'),'Feature\n');await git(source,['add','.']);await git(source,['commit','-qm','Original feature']);
 const featureOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
 await git(source,['checkout','-q','main']);await writeFile(join(source,'main.txt'),'Divergent main\n');await git(source,['add','.']);await git(source,['commit','-qm','Original main']);
 await git(source,['merge','--no-ff','feature','-m','Original merge']);
 const mainOid=(await git(source,['rev-parse','HEAD'])).toString().trim();
 await git(source,['bundle','create','--version=2',join(clientRoot,'full.bundle'),'--all']);
 const bundle=await readFile(join(clientRoot,'full.bundle')),candidate=(await api('a',{action:'inspect'},bundle)).candidate;
 assert.deepEqual(candidate.refs,{'refs/heads/feature':featureOid,'refs/heads/main':mainOid});
 assert.equal(JSON.stringify(candidate).includes(privateText),false);
 const payload=(name='Imported private fixture',requestId=randomUUID(),digest=candidate.digest,expectedSubject=a.ownerId)=>({action:'create',name,requestId,expectedSubject,digest,confirmation:'IMPORT PRIVATE '+name});
 const data=payload(),created=await api('a',data,bundle);
 assert.equal(created.replayed,false);const id=created.import.repositoryId;
 const saved=await native.get(a,id);assert.deepEqual(saved.bundle,bundle);assert.deepEqual(saved.refs,candidate.refs);assert.equal(saved.revision,1);
 assert.equal(saved.authority,'private');assert.equal(saved.archived,false);assert.deepEqual(saved.protectedRefs,['refs/heads/main']);
 assert.equal((await admin.query('select count(*)::int n from studio_git_public_private.publications')).rows[0].n,0);
 assert.equal((await admin.query("select has_schema_privilege('studio_git_public_reader','studio_git_import_private','USAGE') allowed")).rows[0].allowed,false);
 assert.deepEqual((await listing('b')).imports,[]);assert.deepEqual((await listing('c')).imports,[]);
 await assert.rejects(()=>native.get(b,id),{code:'ACCESS_DENIED'});await assert.rejects(()=>native.get(c,id),{code:'ACCESS_DENIED'});
 assert.equal(JSON.stringify((await listing('a')).imports).includes(privateText),false);
 const beforeUnsupported=await evidence();
 await assert.rejects(()=>native.create(a,'Existing create still one ref',{bundle,refs:candidate.refs}),{code:'INVALID_ARGUMENTS'});
 assert.deepEqual(await evidence(),beforeUnsupported);
 console.log('PASS actual PG17/TLS canonical bundle persistence, personal privacy, three Account identities/two organizations, exact original bytes and unchanged one-ref create boundary');

 const grant=await broker.issue(a,id,'read'),clone=join(clientRoot,'clone');
 await git(clientRoot,['clone','--quiet',gitOrigin+'/git/'+id+'.git',clone],grant);
 assert.equal((await git(clone,['rev-parse','HEAD'])).toString().trim(),mainOid);
 assert.equal((await git(clone,['rev-parse','refs/remotes/origin/feature'])).toString().trim(),featureOid);
 assert.deepEqual(await git(clone,['show',mainOid+':binary.dat']),binary);
 assert.equal((await git(clone,['show',firstOid+':README.md'])).toString(),privateText);
 assert.match((await git(clone,['cat-file','-p',mainOid])).toString(),new RegExp('parent '+featureOid));
 assert.match((await git(clone,['cat-file','-p',mainOid])).toString(),/Original imported author <original-import@example\.invalid>/);
 await git(clone,['fsck','--strict']);
 await git(clone,['checkout','-qb','feature','refs/remotes/origin/feature']);await writeFile(join(clone,'later.txt'),'Private later commit\n');await git(clone,['add','.']);await git(clone,['commit','-qm','Later native private update']);
 const nextOid=(await git(clone,['rev-parse','HEAD'])).toString().trim(),writeGrant=await broker.issue(a,id,'write','refs/heads/feature');
 await git(clone,['push',gitOrigin+'/git/'+id+'.git','HEAD:refs/heads/feature'],writeGrant);
 const changed=await native.get(a,id);assert.equal(changed.refs['refs/heads/feature'],nextOid);
 await git(clone,['fetch',gitOrigin+'/git/'+id+'.git'],await broker.issue(a,id,'read'));
 assert.notEqual(changed.digest,candidate.digest);const beforeReplay=await evidence();
 const replay=await api('a',data,bundle);assert.equal(replay.replayed,true);assert.equal(replay.import.repositoryId,id);
 assert.deepEqual(await evidence(),beforeReplay);assert.equal((await native.get(a,id)).refs['refs/heads/feature'],nextOid);
 await api('a',{...data,name:'Changed replay',confirmation:'IMPORT PRIVATE Changed replay'},bundle,409);
 console.log('PASS real HTTPS clone/branch/binary/merge/original authorship, protected main contract and exact replay after a later native push without overwriting current Git');

 const raceData=payload('Concurrent private import'),beforeRace=await evidence();
 const concurrent=await Promise.all([api('a',raceData,bundle),api('a',raceData,bundle)]);
 assert.deepEqual(concurrent.map(v=>v.replayed).sort(),[false,true]);
 assert.equal(concurrent[0].import.repositoryId,concurrent[1].import.repositoryId);
 const afterRace=await evidence();assert.equal(afterRace.receipts,beforeRace.receipts+1);assert.equal(afterRace.audit,beforeRace.audit+1);
 assert.equal(afterRace.global_budget.repositories,beforeRace.global_budget.repositories+1);
 const boundB=(await api('b',{action:'inspect'},bundle)).candidate;assert.equal(boundB.subjectId,b.ownerId);
 const bData={...raceData,expectedSubject:boundB.subjectId};
 const scoped=await api('b',bData,bundle);assert.notEqual(scoped.import.repositoryId,concurrent[0].import.repositoryId);
 let proofCalls=0;
 const late=createNativeGitImportStore({pool:debug,verifyLiveSession:async(conn,user)=>++proofCalls===1&&await verify(conn,user)});
 const beforeFailed=await evidence();
 await assert.rejects(()=>late.run(a,payload('Failed final proof'),bundle,candidate,()=>true),{code:'ACCESS_DENIED'});
 assert.deepEqual(await evidence(),beforeFailed);
 console.log('PASS actor-scoped idempotency, same-request concurrency one repository/one receipt, changed replay denial and final live-proof atomic rollback');

 const beforeBad=await evidence(),corrupt=Buffer.from(bundle);corrupt[corrupt.length-1]^=1;
 await assert.rejects(()=>imports.run(a,{...payload('Wrong expected actor'),expectedSubject:b.ownerId},bundle,candidate,()=>true),{code:'ACCESS_DENIED'});
 await api('b',payload('Stale inspected actor'),bundle,409);
 await api('a',{action:'inspect'},corrupt,400);
 await api('a',payload('Wrong digest',randomUUID(),'b'.repeat(64)),bundle,409);
 await api('a',{...payload(),ownerId:b.ownerId},bundle,400);
 const end=bundle.indexOf('\n\n'),pack=bundle.subarray(end+2);
 const tagged=Buffer.concat([bundle.subarray(0,end),Buffer.from('\n'+mainOid+' refs/tags/v1\n\n'),pack]);
 await api('a',{action:'inspect'},tagged,400);await api('a',payload(),bundle.subarray(0,-1),400);
 assert.deepEqual(await evidence(),beforeBad);
 active.delete(a.sessionId);await api('a',{action:'inspect'},bundle,401);active.add(a.sessionId);
 const old=a.mfaAt;a.mfaAt=Date.now()-300001;await api('a',{action:'list'},undefined,401);a.mfaAt=old;
 console.log('PASS corrupted/incomplete/tagged bundles, forged actor, changed digest and revoked/expired MFA fail without partial persistence');

 await native.collaborate(b,{action:'accessAdopt',repositoryId:scoped.import.repositoryId,revision:1,accessRevision:0,orgId:alpha,confirmation:raceData.name});
 assert.ok((await native.get(a,scoped.import.repositoryId)).permissions.includes('manage'));
 await assert.rejects(()=>native.get(c,scoped.import.repositoryId),{code:'ACCESS_DENIED'});
 await orgEdit(a,alpha,'remove_member',{subjectId:b.ownerId});
 await assert.rejects(()=>native.get(b,scoped.import.repositoryId),{code:'ACCESS_DENIED'});
 const removedReplay=await api('b',bData,bundle);assert.equal(removedReplay.replayed,true);
 await assert.rejects(()=>native.get(b,scoped.import.repositoryId),{code:'ACCESS_DENIED'});
 assert.deepEqual(removedReplay.import.refs,candidate.refs);
 console.log('PASS subsequent organization adoption and revoked membership remain authoritative; own immutable import receipts never restore Git access');

 for(const [bad,repair]of[
  ['alter table studio_git_import_private.receipts no force row level security','alter table studio_git_import_private.receipts force row level security'],
  ['grant select(name) on studio_git_import_private.receipts to studio_git_runtime','revoke select(name) on studio_git_import_private.receipts from studio_git_runtime'],
  ['grant execute on function studio_git_import_private.shape(studio_git_import_private.receipts) to studio_git_runtime_backend','revoke execute on function studio_git_import_private.shape(studio_git_import_private.receipts) from studio_git_runtime_backend'],
  ['grant execute on function studio_git_private.reserve(uuid,bigint,integer) to studio_git_runtime','revoke execute on function studio_git_private.reserve(uuid,bigint,integer) from studio_git_runtime'],
  ['grant execute on function studio_git_private.reserve(uuid,bigint,integer) to studio_git_runtime_backend','revoke execute on function studio_git_private.reserve(uuid,bigint,integer) from studio_git_runtime_backend'],
  ['alter table studio_git_import_private.receipts disable trigger retained_import','alter table studio_git_import_private.receipts enable trigger retained_import']
 ]){
  await admin.query(bad);await assert.rejects(()=>imports.run(a,{action:'list'},null,null,()=>true),{code:'ACCESS_DENIED'});await admin.query(repair);
 }
 const direct=await pool.connect();
 try{
  await assert.rejects(()=>direct.query('select * from studio_git_import_private.receipts'),{code:'42501'});
  await direct.query('begin');await direct.query('set local role studio_git_runtime');
  await assert.rejects(()=>direct.query('select * from studio_git_import_private.receipts'),{code:'42501'});await direct.query('rollback');
 }finally{direct.release(true);}
 await assert.rejects(()=>admin.query("update studio_git_import_private.receipts set name='Mutable receipt' where repository_id=$1",[id]),{code:'42501'});
 console.log('PASS immutable receipt trigger, direct SQL denial and FORCE RLS/column/helper/trigger catalog drift fail closed');

 let held,release;const entered=new Promise(resolve=>{held=resolve;}),gate=new Promise(resolve=>{release=resolve;});let checks=0;
 const stopping=createNativeGitImportBackend({enabled:true,isolated:true,pool:debug,admit:async()=>true,gateway:{...gateway,verifyLiveSession:async(conn,user)=>{
  const accepted=await verify(conn,user);if(++checks===4){held();await gate;}return accepted;}}});
 const beforeStop=await evidence(),stalled=stopping.fetch(request('a',payload('Stopped final publication'),bundle));
 let heldTimer;try{await Promise.race([entered,stalled.then(response=>{throw Error('Final-proof hold ended early: '+response.status);}),new Promise((_,reject)=>{heldTimer=setTimeout(()=>reject(Error('Final-proof hold not reached')),12000);})]);}finally{clearTimeout(heldTimer);}
 assert.equal(stopping.activeRequests,1);assert.equal(stopping.pendingHostWork,1);stopping.stop();
 assert.equal((await stopping.fetch(request('a',{action:'list'}))).status,503);release();
 assert.equal((await stalled).status,403);assert.equal(stopping.activeRequests,0);assert.equal(stopping.pendingHostWork,0);assert.deepEqual(await evidence(),beforeStop);
 console.log('PASS stop during real final Account proof rolls back import, native byte budgets, initial audit and receipt');

 for(const u of Object.values(users)){u.mfaAt=Date.now();u.expiresAt=Date.now()+240000;}
 const nativeApp=createNativeGitApp({enabled:true,origin:gitOrigin,store:native,broker,verifyBrowserSession:gateway.verifyBrowserSession,admit:async()=>true});
 const browserImported=await importBrowserAcceptance({app,nativeApp,users,active,bundle,candidate,listing,evidence});
 const browserSaved=await native.get(c,browserImported.repositoryId);assert.deepEqual(browserSaved.bundle,bundle);assert.deepEqual(browserSaved.refs,candidate.refs);
 const browserGrant=await broker.issue(c,browserImported.repositoryId,'read'),browserClone=join(clientRoot,'browser-clone');
 await git(clientRoot,['clone','--quiet',gitOrigin+'/git/'+browserImported.repositoryId+'.git',browserClone],browserGrant);
 assert.equal((await git(browserClone,['rev-parse','HEAD'])).toString().trim(),mainOid);
 assert.deepEqual(await git(browserClone,['show',mainOid+':binary.dat']),binary);
 console.log('PASS browser-confirmed import persists real PostgreSQL and clones through the existing native Git service with exact binary/OIDs');

 // Seed only the finite capacity boundary, then race real import and existing
 // native creation. Both reserve the same global/owner budgets in one order.
 const large=join(clientRoot,'large');await mkdir(large);await git(large,['init','-q','--initial-branch=main']);
 for(let n=0;n<3;n++)await writeFile(join(large,'binary-'+n),randomBytes(900000));
 await git(large,['add','.']);await git(large,['commit','-qm','Synthetic large import']);await git(large,['bundle','create','--version=2',join(clientRoot,'large.bundle'),'--all']);
 const largeBundle=await readFile(join(clientRoot,'large.bundle')),largeCandidate=await inspectNativeImport(largeBundle);
 assert.ok(largeBundle.length>2600000&&largeBundle.length<2900000);
 await admin.query('update studio_git_private.global_budget set bytes=$1',[67108864-largeBundle.length]);
 const beforeQuota=await evidence(),quota=await Promise.allSettled([
  imports.run(c,payload('Capacity race import',randomUUID(),largeCandidate.digest,c.ownerId),largeBundle,largeCandidate,()=>true),
  native.create(b,'Capacity race native create',{bundle:largeBundle,refs:largeCandidate.refs})
 ]);
 assert.equal(quota.filter(r=>r.status==='fulfilled').length,1);assert.equal(quota.find(r=>r.status==='rejected').reason.code,'CAPACITY');
 const afterQuota=await evidence();assert.equal(afterQuota.global_budget.bytes,67108864);
 assert.equal(afterQuota.global_budget.repositories,beforeQuota.global_budget.repositories+1);assert.equal(afterQuota.audit,beforeQuota.audit+1);
 assert.equal(afterQuota.receipts,beforeQuota.receipts+(quota[0].status==='fulfilled'?1:0));
 await admin.query('update studio_git_private.global_budget set bytes=(select sum(octet_length(bundle)) from studio_git_private.repositories)');
 console.log('PASS real binary storage quota race between import and unchanged native creation; one durable repository, no skipped audit or duplicate receipt');

 const retention=await evidence();app.stop();assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,0);
 assert.equal((await app.fetch(request('a',{action:'list'}))).status,503);
 await pool.end();pool=null;await orgPool.end();orgPool=null;
 await admin.query('alter role studio_git_runtime_backend nologin');await admin.query('alter role studio_collab_runtime_backend nologin');
 const refused=new Pool({...config,user:'studio_git_runtime_backend',password:passwords.native,max:1});
 try{await assert.rejects(()=>refused.query('select 1'),{code:'28000'});}finally{await refused.end();}
 assert.deepEqual(await evidence(),retention);
 console.log('PASS import rollback stops/drains routes, restores NOLOGIN and retains original canonical bytes, immutable receipts and audit; no production writes');
}finally{
 app?.stop();if(server)await new Promise(resolve=>server.close(resolve));await pool?.end();await orgPool?.end();await admin.end();
 if(clientRoot)await rm(clientRoot,{recursive:true,force:true});
}
