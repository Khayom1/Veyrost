import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudRepositoryStore,validCloudAction,validCloudWorkspace,compareCloudWorkspaces} from '../studio/cloud-repository-store.mjs';
import {createCloudRepositoryHttp} from '../studio/cloud-repository-http.mjs';
const now=1800000000000,ownerId='11111111-1111-4111-8111-111111111111',sessionId='22222222-2222-4222-8222-222222222222',repositoryId='33333333-3333-4333-8333-333333333333',head='44444444-4444-4444-8444-444444444444';
const identity={ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,expiresAt:now+600000,mfaAt:now-1000};
const workspace={name:'Fixture',files:[{path:'a.txt',source:'hello'}],active:'a.txt'};
const login='studio_repo_runtime_fixture',role={active_role:'studio_repo_runtime',login,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,owner_member:false};
function fixture({unsafe=false,live=true,error,source=workspace,comparisonRows=[],historyRows=[],exportRows=[],graphRows=[],graphRefs=[],graphTags=[],graphRevision=2,ancestryRows=[],commitMetadata=[],hashValid=true}={}){
 const calls=[],releases=[];let checked=0;
 const client={query:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('pg_catalog.pg_roles'))return {rows:[{...role,owner_member:unsafe}]};
  if(sql.includes('rename_branch(')||sql.includes('remove_branch('))return {rows:[{revision:'3'}]};
  if(sql.includes('refresh_pull('))return {rows:[{pull_id:head,revision:'3'}]};
  if(sql.includes('fork_repository('))return {rows:[{repository_id:repositoryId,head,revision:'1'}]};
  if(sql.includes('append_commit(')){if(error)throw Object.assign(Error('private fixture detail'),{code:error});return {rows:[{head,revision:'3'}]}}
  if(sql.includes('create_tag(')||sql.includes('rename_repository('))return {rows:[{revision:'2'}]};
  if(sql.includes('fork_snapshot(')||sql.includes('restore_snapshot('))return {rows:[{repository_id:repositoryId,head,revision:'2'}]};
  if(sql.includes('create_repository(')){if(error)throw Object.assign(Error('private fixture detail'),{code:error});return {rows:[{repository_id:repositoryId,head,revision:'1'}]}}
  if(sql.includes('select repository_id,revision from'))return {rows:graphRevision===null?[]:[{repository_id:repositoryId,revision:String(graphRevision)}]};
  if(sql.includes('select commit_id,parent_id,content_sha256,message,created_at from studio_repo_private.commits'))return {rows:commitMetadata};
  if(sql.includes('select commit_id,parent_id from studio_repo_private.commits'))return {rows:ancestryRows};
  if(!sql.includes('with recursive chain')&&sql.includes('select commit_id,parent_id,workspace,message,'))return {rows:graphRows.map(row=>({hash_valid:hashValid,...row}))};
  if(sql.includes('select name,head from studio_repo_private.refs'))return {rows:graphRefs};
  if(sql.includes('select name,commit_id from studio_repo_private.tags'))return {rows:graphTags};
  if(sql.includes('select commit_id,parent_id,workspace,message,hash_valid from chain'))return {rows:exportRows.map(row=>({hash_valid:hashValid,...row}))};
  if(sql.includes('with recursive chain'))return {rows:historyRows.map(row=>({hash_valid:hashValid,...row}))};
  if(sql.includes('select t.commit_id,c.workspace'))return {rows:comparisonRows.map(row=>({hash_valid:hashValid,...row}))};
  if(sql.includes('select commit_id,workspace'))return {rows:comparisonRows.map(row=>({hash_valid:hashValid,...row}))};
  if(sql.includes('select commit_id,content_sha256,workspace'))return {rows:[{commit_id:head,content_sha256:'a'.repeat(64),workspace:source,hash_valid:hashValid}]};
  if(sql.includes('select repository_id,name,revision'))return {rows:[]};
  return {rows:[]}
 },release:e=>releases.push(e)};
 const store=createCloudRepositoryStore({pool:{connect:async()=>client},login,clock:()=>now,verifyLiveSession:async(c,who)=>{checked++;assert.equal(c,client);assert.equal(who.ownerId,ownerId);return live}});
 return {store,calls,releases,checks:()=>checked}
}
test('validated action excludes caller-supplied identity, secrets, collisions and reserved paths',()=>{
 assert.equal(validCloudAction({action:'create',name:'Fixture',workspace}),true);
 assert.equal(validCloudAction({action:'list',ownerId}),false);
 assert.equal(validCloudAction({action:'branch',repositoryId,expectedRevision:1,name:'HEAD',startCommit:head}),false);
 assert.equal(validCloudWorkspace({...workspace,files:[{path:'a',source:''},{path:'A/b',source:''}],active:'a'}),false);
 assert.equal(validCloudWorkspace({...workspace,files:[{path:'.env',source:'fixture'}],active:'.env'}),false);
 assert.equal(validCloudWorkspace({...workspace,files:[{path:'private.key',source:'fixture'}],active:'private.key'}),false);
 assert.equal(validCloudWorkspace({...workspace,active:'missing'}),false);
 assert.equal(validCloudWorkspace({...workspace,files:[{path:'a.txt',source:'\ud800'}]}),false);
});
test('store binds verified owner and uses parameterized writes in one transaction',async()=>{
 const f=fixture(),r=await f.store.execute(identity,{action:'create',name:'Fixture',workspace});assert.deepEqual(r,{ok:true,repositoryId,head,revision:1});
 assert.equal(f.checks(),1);assert.deepEqual(f.calls.find(x=>x.sql.includes('set_config')).args,[ownerId]);
 const write=f.calls.find(x=>x.sql.includes('create_repository('));assert.deepEqual(write.args,['Fixture',JSON.stringify(workspace)]);
 assert.equal(f.calls[0].sql,'begin isolation level repeatable read');assert.equal(f.calls.at(-1).sql,'commit');assert.equal(f.releases.length,1)
});
test('unsafe role and revoked live session deny before repository reads or writes',async()=>{
 for(const [opts,code] of [[{unsafe:true},'SERVICE_UNAVAILABLE'],[{live:false},'ACCESS_DENIED']]){
  const f=fixture(opts),r=await f.store.execute(identity,{action:'list'});assert.equal(r.code,code);assert.equal(f.calls.some(x=>x.sql.includes('from studio_repo_private.repositories')),false);assert.equal(f.calls.at(-1).sql,'rollback')
 }
 const f=fixture();assert.equal((await f.store.execute({...identity,revoked:true},{action:'list'})).code,'ACCESS_DENIED');assert.equal(f.calls.length,0);
 assert.equal((await f.store.execute({...identity,mfaAt:now-300001},{action:'create',name:'Fixture',workspace})).code,'FRESH_MFA_REQUIRED');assert.equal(f.calls.length,0);
});
test('stale revision or storage failure rolls back, never discloses database details',async()=>{
 for(const [error,code] of [['40001','REVISION_CONFLICT'],['unexpected','SERVICE_UNAVAILABLE']]){
  const f=fixture({error}),r=await f.store.execute(identity,{action:'create',name:'Fixture',workspace});assert.deepEqual(r,{ok:false,code});assert.equal(f.calls.at(-1).sql,'rollback')
 }
});
test('explicit snapshot reads are owner/repository/commit scoped and credential checked',async()=>{
 const f=fixture(),r=await f.store.execute(identity,{action:'snapshot',repositoryId,commitId:head});assert.equal(r.ok,true);assert.deepEqual(r.workspace,workspace);
 assert.deepEqual(f.calls.find(x=>x.sql.includes('select commit_id,content_sha256,workspace')).args,[ownerId,repositoryId,head]);
 const bad=fixture({source:{name:'Fixture',files:[{path:'private.key',source:'fixture'}],active:'private.key'}});
 assert.deepEqual(await bad.store.execute(identity,{action:'snapshot',repositoryId,commitId:head}),{ok:false,code:'SOURCE_UNAVAILABLE'});
});
const endpoint='https://studio.veyrost.com/api/cloud-repository';
const req=(action,extra={})=>new Request(endpoint,{method:'POST',headers:{origin:'https://studio.veyrost.com','content-type':'application/json',authorization:'Bearer fixture-token',...extra},body:JSON.stringify(action)});
function runtime({allow=true,session=identity,result={ok:true,repositories:[]}}={}){
 const calls=[];const http=createCloudRepositoryHttp({enabled:true,clock:()=>now,requestIdentity:async()=> 'fixture-ingress',rateLimit:{consume:async x=>{calls.push(x.bucket);return allow}},verifyOwnerSession:async token=>{calls.push('auth');assert.equal(token,'fixture-token');return session},store:{execute:async(s,a)=>{calls.push('store');assert.equal(s.ownerId,ownerId);return result}}});return {http,calls}
}
test('disabled by default; exact same-origin admission and owner grant required',async()=>{
 assert.equal((await createCloudRepositoryHttp()(req({action:'list'}))).status,503);
 assert.throws(()=>createCloudRepositoryHttp({enabled:true}),/configuration required/);
 const f=runtime();assert.equal((await f.http(req({action:'list'},{origin:'https://foreign.test'}))).status,403);assert.equal(f.calls.length,0);
 assert.equal((await f.http(req({action:'list'},{authorization:''}))).status,401);assert.equal(f.calls.length,0);
 assert.equal((await f.http(req({action:'list'}))).status,200);assert.deepEqual(f.calls,['cloud-repository-ingress','auth','cloud-repository-owner','store']);
});
test('admission, invalid identity, malformed action and fresh MFA fail closed',async()=>{
 const denied=runtime({allow:false});assert.equal((await denied.http(req({action:'list'}))).status,429);assert.deepEqual(denied.calls,['cloud-repository-ingress']);
 const revoked=runtime({session:{...identity,revoked:true}});assert.equal((await revoked.http(req({action:'list'}))).status,401);assert.equal(revoked.calls.includes('store'),false);
 const invalid=runtime();assert.equal((await invalid.http(req({action:'list',ownerId}))).status,400);assert.equal(invalid.calls.includes('store'),false);
 const old=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await old.http(req({action:'create',name:'Fixture',workspace}))).status,403);assert.equal(old.calls.includes('store'),false)
});
test('HTTP maps stable error status and strips arbitrary storage error details',async()=>{
 const f=runtime({result:{ok:false,code:'REVISION_CONFLICT',detail:'private fixture'}});const r=await f.http(req({action:'list'}));assert.equal(r.status,409);assert.deepEqual(await r.json(),{ok:false,code:'REVISION_CONFLICT'});assert.equal(r.headers.get('cache-control'),'no-store');
 const unknown=runtime({result:{ok:false,code:'unexpected',detail:'private fixture'}});const res=await unknown.http(req({action:'list'}));assert.equal(res.status,503);assert.deepEqual(await res.json(),{ok:false,code:'SERVICE_UNAVAILABLE'})
});

const second='55555555-5555-4555-8555-555555555555';
const compare={action:'compare',repositoryId,baseCommit:head,headCommit:second};
const before={name:'Fixture',active:'old.txt',files:[{path:'old.txt',source:'deleted fixture'},{path:'change.txt',source:'a'},{path:'same.txt',source:''}]};
const after={name:'Renamed',active:'new.txt',files:[{path:'new.txt',source:'new fixture'},{path:'same.txt',source:''},{path:'change.txt',source:'é'}]};
test('cloud compare classifies each path, byte lengths and workspace metadata without file bodies',()=>{
 const out=compareCloudWorkspaces(before,after);
 assert.deepEqual(out,{files:[{path:'change.txt',status:'modified',baseBytes:1,headBytes:2},{path:'new.txt',status:'added',baseBytes:null,headBytes:11},{path:'old.txt',status:'deleted',baseBytes:15,headBytes:null},{path:'same.txt',status:'unchanged',baseBytes:0,headBytes:0}],counts:{added:1,deleted:1,modified:1,unchanged:1},nameChanged:true,activeChanged:true});
 assert.equal(JSON.stringify(out).includes('deleted fixture'),false);
 assert.deepEqual(compareCloudWorkspaces(before,before).counts,{added:0,deleted:0,modified:0,unchanged:3});
 assert.throws(()=>compareCloudWorkspaces(before,{...after,active:'missing'}),/Invalid snapshot/);
});
test('cloud compare requires distinct valid commit IDs and rejects caller-supplied owner',()=>{
 assert.equal(validCloudAction(compare),true);
 for(const invalid of [{...compare,ownerId},{...compare,headCommit:head},{...compare,baseCommit:'invalid'},{...compare,repositoryId:'invalid'}])assert.equal(validCloudAction(invalid),false);
});
test('cloud compare uses a single owner/repository scoped read and permits non-fresh MFA reads',async()=>{
 const f=fixture({comparisonRows:[{commit_id:second,workspace:after},{commit_id:head,workspace:before}]});
 const result=await f.store.execute({...identity,mfaAt:now-300001},compare);
 assert.deepEqual(result,{ok:true,repositoryId,baseCommit:head,headCommit:second,...compareCloudWorkspaces(before,after)});
 const read=f.calls.find(x=>x.sql.includes('select commit_id,workspace'));
 assert.deepEqual(read.args,[ownerId,repositoryId,head,second]);
 assert.match(read.sql,/owner_id=\$1 and repository_id=\$2 and commit_id in \(\$3,\$4\)/);
 assert.equal(f.calls.at(-1).sql,'commit');
});
test('cloud compare fails closed on missing, unrelated or invalid snapshots',async()=>{
 for(const rows of [[],[{commit_id:head,workspace:before}],[{commit_id:head,workspace:before},{commit_id:repositoryId,workspace:after}]]){
  const f=fixture({comparisonRows:rows});assert.deepEqual(await f.store.execute(identity,compare),{ok:false,code:'NOT_FOUND'});assert.equal(f.calls.at(-1).sql,'rollback');
 }
 const f=fixture({comparisonRows:[{commit_id:head,workspace:before},{commit_id:second,workspace:{...after,active:'missing'}}]});
 assert.deepEqual(await f.store.execute(identity,compare),{ok:false,code:'SOURCE_UNAVAILABLE'});assert.equal(f.calls.at(-1).sql,'rollback');
 const revoked=fixture({live:false});assert.deepEqual(await revoked.store.execute(identity,compare),{ok:false,code:'ACCESS_DENIED'});assert.equal(revoked.calls.some(x=>x.sql.includes('select commit_id,workspace')),false);
});
test('HTTP comparison remains authenticated and rate limited but is not a fresh-MFA write',async()=>{
 const old=runtime({session:{...identity,mfaAt:now-300001}});
 assert.equal((await old.http(req(compare))).status,200);assert.deepEqual(old.calls,['cloud-repository-ingress','auth','cloud-repository-owner','store']);
 const denied=runtime({allow:false});assert.equal((await denied.http(req(compare))).status,429);assert.equal(denied.calls.includes('store'),false);
 const invalid=runtime();assert.equal((await invalid.http(req({...compare,ownerId}))).status,400);assert.equal(invalid.calls.includes('store'),false);
});

const treeAction={action:'tree',repositoryId,commitId:head};
const fileAction={action:'file',repositoryId,commitId:head,path:'a.txt',startLine:1,endLine:1};
const searchAction={action:'search',repositoryId,commitId:head,query:'hello'};
const diffAction={...compare,action:'compare_file',path:'change.txt'};
const historyAction={action:'file_history',repositoryId,commitId:second,path:'a.txt'};
test('cloud read schemas reject foreign identity, invalid ranges, reserved paths and invalid queries',()=>{
 for(const action of [treeAction,fileAction,searchAction,diffAction,historyAction]){
  assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);
 }
 for(const invalid of [{...fileAction,startLine:0},{...fileAction,endLine:201},{...fileAction,startLine:3,endLine:2},{...fileAction,path:'../a'},{...fileAction,path:'.git/config'},{...searchAction,query:''},{...searchAction,query:'x'.repeat(121)},{...searchAction,query:'a\nb'},{...diffAction,headCommit:head},{...historyAction,commitId:'invalid'}])assert.equal(validCloudAction(invalid),false);
});
test('tree, file and search are pinned to owner, repository and explicit immutable commit',async()=>{
 for(const [action,key,expected] of [[treeAction,'nodes',[{path:'a.txt',kind:'file',bytes:5}]],[fileAction,'lines',[{number:1,text:'hello'}]],[searchAction,'matches',[{path:'a.txt',line:1,column:1,length:5}]]]){
  const f=fixture();const r=await f.store.execute({...identity,mfaAt:now-300001},action);
  assert.equal(r.ok,true);assert.deepEqual(r[key],expected);
  const read=f.calls.find(x=>x.sql.includes('select commit_id,content_sha256,workspace'));
  assert.deepEqual(read.args,[ownerId,repositoryId,head]);assert.equal(f.calls.at(-1).sql,'commit');
 }
 const missing=fixture();assert.deepEqual(await missing.store.execute(identity,{...fileAction,path:'missing'}),{ok:false,code:'NOT_FOUND'});
 const wrong=fixture();assert.deepEqual(await wrong.store.execute(identity,{...treeAction,commitId:second}),{ok:false,code:'NOT_FOUND'});
 const bad=fixture({source:{...workspace,active:'missing'}});assert.deepEqual(await bad.store.execute(identity,searchAction),{ok:false,code:'SOURCE_UNAVAILABLE'});
});
test('cloud file diff checks both pins and refuses absent paths or unsafe snapshots',async()=>{
 const rows=[{commit_id:head,workspace:before},{commit_id:second,workspace:after}];
 const f=fixture({comparisonRows:rows}),r=await f.store.execute(identity,diffAction);
 assert.equal(r.ok,true);assert.equal(r.complete,true);assert.deepEqual(r.operations.map(x=>x.kind),['delete','add']);
 const missing=fixture({comparisonRows:rows});assert.deepEqual(await missing.store.execute(identity,{...diffAction,path:'missing'}),{ok:false,code:'NOT_FOUND'});
 const denied=fixture({comparisonRows:[rows[0]]});assert.deepEqual(await denied.store.execute(identity,diffAction),{ok:false,code:'NOT_FOUND'});
});
test('cloud file history follows owner-scoped parent chain and returns no source',async()=>{
 const rows=[{commit_id:second,parent_id:head,source:'changed fixture'},{commit_id:head,parent_id:null,source:'hello'}];
 const f=fixture({historyRows:rows});const r=await f.store.execute(identity,historyAction);
 assert.equal(r.ok,true);assert.deepEqual(r.changes.map(x=>x.status),['modified','added']);assert.equal(JSON.stringify(r).includes('changed fixture'),false);
 const read=f.calls.find(x=>x.sql.includes('with recursive chain'));assert.deepEqual(read.args,[ownerId,repositoryId,second,'a.txt']);assert.match(read.sql,/c\.owner_id=\$1 and c\.repository_id=\$2/);
 const missing=fixture();assert.deepEqual(await missing.store.execute(identity,historyAction),{ok:false,code:'NOT_FOUND'});
 const broken=fixture({historyRows:rows.slice(0,1)});assert.deepEqual(await broken.store.execute(identity,historyAction),{ok:false,code:'SOURCE_UNAVAILABLE'});
 const invalid=fixture({historyRows:[{...rows[0],source:7},rows[1]]});assert.deepEqual(await invalid.store.execute(identity,historyAction),{ok:false,code:'SOURCE_UNAVAILABLE'});
});
test('every added read action preserves AAL2 admission and write MFA classification',async()=>{
 for(const action of [treeAction,fileAction,searchAction,diffAction,historyAction]){
  const f=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await f.http(req(action))).status,200);
  const denied=runtime({session:{...identity,aal:'aal1'}});assert.equal((await denied.http(req(action))).status,401);assert.equal(denied.calls.includes('store'),false);
 }
 const write=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await write.http(req({action:'create',name:'Fixture',workspace}))).status,403);
});

test('Git export requires a verified owner and pinned complete ancestry',async()=>{
 const action={action:'export_git',repositoryId,commitId:second};
 const rows=[{commit_id:second,parent_id:head,message:'Second',workspace:after},{commit_id:head,parent_id:null,message:'First',workspace:before}];
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);
 const f=fixture({exportRows:rows}),r=await f.store.execute({...identity,mfaAt:now-300001},action);
 assert.equal(r.ok,true);assert.equal(r.format,'git-fast-import-v1');assert.equal(r.snapshotCount,2);assert.ok(r.stream.includes('commit refs/heads/studio-export'));
 const read=f.calls.find(x=>x.sql.includes('with recursive chain'));assert.deepEqual(read.args,[ownerId,repositoryId,second]);
 assert.match(read.sql,/c\.owner_id=\$1 and c\.repository_id=\$2/);
 const wrong=fixture({exportRows:rows.slice(0,1)});assert.deepEqual(await wrong.store.execute(identity,action),{ok:false,code:'SOURCE_UNAVAILABLE'});
 const absent=fixture();assert.deepEqual(await absent.store.execute(identity,action),{ok:false,code:'NOT_FOUND'});
 const revoked=fixture({live:false,exportRows:rows});assert.deepEqual(await revoked.store.execute(identity,action),{ok:false,code:'ACCESS_DENIED'});
 const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(action))).status,200);
});

const tagAction={action:'tag',repositoryId,expectedRevision:1,name:'v1.0',commitId:head};
const renameAction={action:'rename',repositoryId,expectedRevision:1,name:'Renamed'};
const forkAction={action:'fork',repositoryId,commitId:head,name:'Forked'};
const restoreAction={action:'restore',repositoryId,expectedRevision:1,name:'feature',expectedHead:second,commitId:head,message:'Restore'};
test('lifecycle validates exact pins, rejects caller identity and malformed refs',()=>{
 for(const a of [tagAction,renameAction,forkAction,restoreAction]){assert.equal(validCloudAction(a),true);assert.equal(validCloudAction({...a,ownerId}),false)}
 for(const a of [{...tagAction,name:'../tag'},{...tagAction,expectedRevision:0},{...renameAction,name:''},{...forkAction,commitId:'invalid'},{...restoreAction,expectedHead:head},{...restoreAction,message:''}])assert.equal(validCloudAction(a),false);
});
test('lifecycle mutations use parameterized calls and retain fresh-MFA requirement',async()=>{
 for(const [a,name,args] of [[tagAction,'create_tag',[repositoryId,1,'v1.0',head]],[renameAction,'rename_repository',[repositoryId,1,'Renamed']],[forkAction,'fork_snapshot',[repositoryId,head,'Forked']],[restoreAction,'restore_snapshot',[repositoryId,1,'feature',second,head,'Restore']]]){
  const f=fixture();assert.equal((await f.store.execute(identity,a)).ok,true);
  assert.deepEqual(f.calls.find(x=>x.sql.includes(name+'(')).args,args);
  assert.equal(f.calls.at(-1).sql,'commit');
  const old=fixture();assert.deepEqual(await old.store.execute({...identity,mfaAt:now-300001},a),{ok:false,code:'FRESH_MFA_REQUIRED'});assert.equal(old.calls.length,0);
  const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(a))).status,403);
 }
});
test('fork and recovery refuse missing or unsafe source before mutation',async()=>{
 for(const a of [forkAction,restoreAction]){
  const missing=fixture();assert.deepEqual(await missing.store.execute(identity,{...a,commitId:repositoryId}),{ok:false,code:'NOT_FOUND'});
  const unsafe=fixture({source:{...workspace,active:'missing'}});assert.deepEqual(await unsafe.store.execute(identity,a),{ok:false,code:'SOURCE_UNAVAILABLE'});
  for(const f of [missing,unsafe]){assert.equal(f.calls.some(x=>x.sql.includes('fork_snapshot(')||x.sql.includes('restore_snapshot(')),false);assert.equal(f.calls.at(-1).sql,'rollback')}
 }
});

test('repository export is revision-pinned, owner-scoped and read-only',async()=>{
 const action={action:'export_repository',repositoryId,expectedRevision:2};
 const options={graphRows:[{commit_id:head,parent_id:null,message:'Initial',workspace},{commit_id:second,parent_id:head,message:'Second',workspace:after}],graphRefs:[{name:'main',head:second}],graphTags:[{name:'v1',commit_id:head}]};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);assert.equal(validCloudAction({...action,expectedRevision:0}),false);
 const f=fixture(options),r=await f.store.execute({...identity,mfaAt:now-300001},action);assert.equal(r.ok,true);assert.equal(r.snapshotCount,2);assert.equal(r.tagCount,1);assert.equal(r.revision,2);
 for(const call of f.calls.filter(x=>x.sql.includes('from studio_repo_private.'))){assert.deepEqual(call.args,[ownerId,repositoryId]);assert.match(call.sql,/owner_id=\$1 and repository_id=\$2/)}
 assert.equal(f.calls.at(-1).sql,'commit');
 const stale=fixture({...options,graphRevision:3});assert.deepEqual(await stale.store.execute(identity,action),{ok:false,code:'REVISION_CONFLICT'});assert.equal(stale.calls.some(x=>x.sql.includes('from studio_repo_private.commits')),false);
 const missing=fixture({...options,graphRevision:null});assert.deepEqual(await missing.store.execute(identity,action),{ok:false,code:'NOT_FOUND'});
 const broken=fixture({...options,graphRows:options.graphRows.slice(1)});assert.deepEqual(await broken.store.execute(identity,action),{ok:false,code:'SOURCE_UNAVAILABLE'});
 const revoked=fixture({...options,live:false});assert.deepEqual(await revoked.store.execute(identity,action),{ok:false,code:'ACCESS_DENIED'});
 const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(action))).status,200);
});

test('cloud three-way API computes the merge base under owner scope, rejects broken pins and writes nothing',async()=>{
 const third='66666666-6666-4666-8666-666666666666';
 const action={action:'three_way',repositoryId,sourceCommit:second,targetCommit:third};
 const options={ancestryRows:[{commit_id:head,parent_id:null},{commit_id:second,parent_id:head},{commit_id:third,parent_id:head}],comparisonRows:[{commit_id:head,workspace},{commit_id:second,workspace:before},{commit_id:third,workspace:after}]};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);assert.equal(validCloudAction({...action,targetCommit:second}),false);
 const f=fixture(options),result=await f.store.execute({...identity,mfaAt:now-300001},action);assert.equal(result.ok,true);assert.equal(result.baseCommit,head);assert.equal(result.sourceCommit,second);assert.equal(result.targetCommit,third);
 const reads=f.calls.filter(x=>x.sql.includes('from studio_repo_private.commits'));assert.equal(reads.length,2);assert.deepEqual(reads[0].args,[ownerId,repositoryId]);assert.deepEqual(reads[1].args,[ownerId,repositoryId,[head,second,third]]);assert.ok(reads.every(x=>/owner_id=\$1 and repository_id=\$2/.test(x.sql)));assert.equal(f.calls.at(-1).sql,'commit');
 const missing=fixture({...options,ancestryRows:options.ancestryRows.slice(0,2)});assert.deepEqual(await missing.store.execute(identity,action),{ok:false,code:'NOT_FOUND'});
 const broken=fixture({...options,ancestryRows:options.ancestryRows.slice(1)});assert.deepEqual(await broken.store.execute(identity,action),{ok:false,code:'SOURCE_UNAVAILABLE'});
 const unsafe=fixture({...options,comparisonRows:options.comparisonRows.slice(0,2)});assert.deepEqual(await unsafe.store.execute(identity,action),{ok:false,code:'SOURCE_UNAVAILABLE'});
 const revoked=fixture({...options,live:false});assert.deepEqual(await revoked.store.execute(identity,action),{ok:false,code:'ACCESS_DENIED'});
 const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(action))).status,200);
});

test('cloud single-file recovery reuses atomic commit and preserves unrelated content',async()=>{
 const old={name:'Old',active:'a.txt',files:[{path:'a.txt',source:'old'},{path:'b.txt',source:'obsolete'}]},current={name:'Current',active:'b.txt',files:[{path:'a.txt',source:'new'},{path:'b.txt',source:'keep'}]};
 const action={action:'restore_file',repositoryId,expectedRevision:2,name:'feature',expectedHead:second,commitId:head,path:'a.txt',message:'Recover file'};
 const options={ancestryRows:[{commit_id:head,parent_id:null},{commit_id:second,parent_id:head}],comparisonRows:[{commit_id:head,workspace:old},{commit_id:second,workspace:current}]};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);assert.equal(validCloudAction({...action,path:'.git/config'}),false);
 const f=fixture(options),out=await f.store.execute(identity,action);assert.equal(out.ok,true);assert.equal(out.revision,3);
 const write=f.calls.find(x=>x.sql.includes('append_commit('));assert.deepEqual(write.args,[repositoryId,2,'feature',second,JSON.stringify({name:'Current',files:[{path:'a.txt',source:'old'},{path:'b.txt',source:'keep'}],active:'b.txt'}),'Recover file']);
 assert.equal(f.calls.at(-1).sql,'commit');
 for(const [opts,a,code] of [[options,{...action,path:'missing'},'NOT_FOUND'],[{...options,comparisonRows:[{commit_id:head,workspace:old},{commit_id:second,workspace:old}]},action,'CONFLICT'],[{...options,ancestryRows:[{commit_id:head,parent_id:null},{commit_id:second,parent_id:null}]},action,'CONFLICT'],[{...options,error:'42501'},action,'ACCESS_DENIED'],[{...options,error:'40001'},action,'REVISION_CONFLICT']]){
  const failed=fixture(opts);assert.deepEqual(await failed.store.execute(identity,a),{ok:false,code});assert.equal(failed.calls.at(-1).sql,'rollback');
 }
 const collision=fixture({...options,comparisonRows:[{commit_id:head,workspace:old},{commit_id:second,workspace:{name:'Current',active:'A.txt/x',files:[{path:'A.txt/x',source:'keep'}]}}]});assert.deepEqual(await collision.store.execute(identity,action),{ok:false,code:'INVALID_ARGUMENTS'});assert.equal(collision.calls.some(x=>x.sql.includes('append_commit(')),false);
 const stale=fixture(options);assert.deepEqual(await stale.store.execute({...identity,mfaAt:now-300001},action),{ok:false,code:'FRESH_MFA_REQUIRED'});assert.equal(stale.calls.length,0);
 const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(action))).status,403);
});

test('branch lifecycle and review renewal require exact revision pins and fresh MFA',async()=>{
 const third='66666666-6666-4666-8666-666666666666';
 const rename={action:'rename_branch',repositoryId,expectedRevision:2,name:'feature',expectedHead:head,nextName:'feature-new'};
 const remove={action:'remove_branch',repositoryId,expectedRevision:2,name:'feature',expectedHead:head};
 const refresh={action:'refresh_pull',repositoryId,expectedRevision:2,pullId:third,oldSourceHead:head,oldTargetHead:second,sourceHead:third,targetHead:second};
 for(const [a,fn,args] of [[rename,'rename_branch',[repositoryId,2,'feature',head,'feature-new']],[remove,'remove_branch',[repositoryId,2,'feature',head]],[refresh,'refresh_pull',[repositoryId,2,third,head,second,third,second]]]){
  assert.equal(validCloudAction(a),true);assert.equal(validCloudAction({...a,ownerId}),false);assert.equal(validCloudAction({...a,expectedRevision:0}),false);
  const f=fixture();assert.equal((await f.store.execute(identity,a)).ok,true);assert.deepEqual(f.calls.find(x=>x.sql.includes(fn+'(')).args,args);assert.equal(f.calls.at(-1).sql,'commit');
  const stale=fixture();assert.equal((await stale.store.execute({...identity,mfaAt:now-300001},a)).code,'FRESH_MFA_REQUIRED');assert.equal(stale.calls.length,0);
  const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(a))).status,403);
 }
 assert.equal(validCloudAction({...rename,nextName:'../x'}),false);assert.equal(validCloudAction({...rename,nextName:'feature'}),false);
 assert.equal(validCloudAction({...refresh,sourceHead:head}),false);
});
test('full fork validates every owner-scoped snapshot and revision before atomic copy',async()=>{
 const action={action:'fork_repository',repositoryId,expectedRevision:2,name:'Independent copy'};
 const options={graphRows:[{commit_id:head,parent_id:null,message:'Initial',workspace},{commit_id:second,parent_id:head,message:'Second',workspace:after}],graphRefs:[{name:'main',head:second}],graphTags:[{name:'v1',commit_id:head}]};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);
 const f=fixture(options),out=await f.store.execute(identity,action);assert.equal(out.ok,true);assert.deepEqual(f.calls.find(x=>x.sql.includes('fork_repository(')).args,[repositoryId,2,'Independent copy']);
 const stale=fixture({...options,graphRevision:3});assert.equal((await stale.store.execute(identity,action)).code,'REVISION_CONFLICT');
 const broken=fixture({...options,graphRows:options.graphRows.slice(1)});assert.equal((await broken.store.execute(identity,action)).code,'SOURCE_UNAVAILABLE');assert.equal(broken.calls.some(x=>x.sql.includes('fork_repository(')),false);
 const revoked=fixture({...options,live:false});assert.equal((await revoked.store.execute(identity,action)).code,'ACCESS_DENIED');
 const old=fixture(options);assert.equal((await old.store.execute({...identity,mfaAt:now-300001},action)).code,'FRESH_MFA_REQUIRED');assert.equal(old.calls.length,0);
});

test('tag release requires exact owner/repository/tag/commit pin and returns a hashed read-only package',async()=>{
 const action={action:'release_package',repositoryId,name:'v1',commitId:head};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);assert.equal(validCloudAction({...action,name:'../v1'}),false);
 const f=fixture({comparisonRows:[{commit_id:head,workspace}]});const out=await f.store.execute({...identity,mfaAt:now-300001},action);assert.equal(out.ok,true);assert.equal(out.tag,'v1');assert.equal(out.files.length,1);assert.match(out.archive.sha256,/^[0-9a-f]{64}$/);
 assert.deepEqual(f.calls.find(x=>x.sql.includes('select t.commit_id,c.workspace')).args,[ownerId,repositoryId,'v1',head]);assert.equal(f.calls.at(-1).sql,'commit');
 const missing=fixture();assert.equal((await missing.store.execute(identity,action)).code,'NOT_FOUND');
 const wrong=fixture({comparisonRows:[{commit_id:second,workspace}]});assert.equal((await wrong.store.execute(identity,action)).code,'NOT_FOUND');
 const revoked=fixture({live:false});assert.equal((await revoked.store.execute(identity,action)).code,'ACCESS_DENIED');
});
test('resolved three-way preview validates the resulting workspace and never writes',async()=>{
 const third='66666666-6666-4666-8666-666666666666',make=source=>({name:'Fixture',active:'a.txt',files:[{path:'a.txt',source}]});
 const action={action:'resolve_preview',repositoryId,sourceCommit:second,targetCommit:third,choices:[{path:'a.txt',choice:'custom',text:'Resolved'}],nameChoice:null};
 const options={ancestryRows:[{commit_id:head,parent_id:null},{commit_id:second,parent_id:head},{commit_id:third,parent_id:head}],comparisonRows:[{commit_id:head,workspace:make('Base')},{commit_id:second,workspace:make('Left')},{commit_id:third,workspace:make('Right')}]};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);assert.equal(validCloudAction({...action,choices:[...action.choices,...action.choices]}),false);
 const f=fixture(options),out=await f.store.execute({...identity,mfaAt:now-300001},action);assert.equal(out.ok,true);assert.deepEqual(out.workspace,make('Resolved'));assert.equal(f.calls.some(x=>x.sql.includes('append_commit(')),false);
 const missing=fixture(options);assert.equal((await missing.store.execute(identity,{...action,choices:[]})).code,'CONFLICT');
 const h=runtime({session:{...identity,mfaAt:now-300001}});assert.equal((await h.http(req(action))).status,200);
});

test('commit history pages are immutable owner-scoped and branch comparison reports exact pins',async()=>{
 const third='66666666-6666-4666-8666-666666666666',row=(id,parent)=>({commit_id:id,parent_id:parent,content_sha256:'a'.repeat(64),message:'Fixture',created_at:'2026-01-01T00:00:00Z'});
 const metadata=[row(third,second),row(head,null),row(second,head)];
 const action={action:'commit_history',repositoryId,commitId:third,offset:0,limit:2},compare={action:'branch_relation',repositoryId,sourceCommit:third,targetCommit:head};
 for(const a of [action,compare]){assert.equal(validCloudAction(a),true);assert.equal(validCloudAction({...a,ownerId}),false)}
 for(const a of [{...action,offset:-1},{...action,limit:21},{...action,offset:1.5}])assert.equal(validCloudAction(a),false);
 const f=fixture({commitMetadata:metadata,ancestryRows:metadata});
 const out=await f.store.execute({...identity,mfaAt:now-300001},action);assert.equal(out.ok,true);assert.equal(out.total,3);assert.equal(out.nextOffset,2);assert.deepEqual(out.commits.map(c=>c.commitId),[third,second]);assert.equal('workspace' in out.commits[0],false);
 const last=await f.store.execute(identity,{...action,offset:2});assert.deepEqual(last.commits.map(c=>c.commitId),[head]);assert.equal(last.nextOffset,null);
 const relation=await f.store.execute(identity,compare);assert.equal(relation.ok,true);assert.equal(relation.ahead,2);assert.equal(relation.behind,0);assert.equal(relation.baseCommit,head);
 for(const call of f.calls.filter(x=>x.sql.includes('from studio_repo_private.commits')))assert.deepEqual(call.args,[ownerId,repositoryId]);
 const broken=fixture({commitMetadata:metadata.slice(0,2)});assert.equal((await broken.store.execute(identity,action)).code,'SOURCE_UNAVAILABLE');
 const bad=fixture({commitMetadata:[{...metadata[0],content_sha256:'bad'},...metadata.slice(1)]});assert.equal((await bad.store.execute(identity,action)).code,'SOURCE_UNAVAILABLE');
 const revoked=fixture({live:false});assert.equal((await revoked.store.execute(identity,compare)).code,'ACCESS_DENIED');
});


test('portability diagnostic is pinned, owner-scoped, metadata-only and read-only',async()=>{
 const action={action:'portability_report',repositoryId,commitId:head};
 assert.equal(validCloudAction(action),true);assert.equal(validCloudAction({...action,ownerId}),false);
 const source={name:'Fixture',files:[{path:'Src/a',source:'first fixture'},{path:'src/b',source:'second fixture'},{path:'CON.txt',source:'third fixture'}],active:'Src/a'};
 assert.equal(validCloudWorkspace(source),true);
 const f=fixture({source}),res=await f.store.execute({...identity,mfaAt:now-300001},action);
 assert.deepEqual(res,{ok:true,repositoryId,commitId:head,portable:false,invalidPaths:['CON.txt'],conflicts:[['Src/a','src/b']]});
 assert.equal(JSON.stringify(res).includes('first fixture'),false);
 assert.deepEqual(f.calls.find(x=>x.sql.includes('select commit_id,content_sha256,workspace')).args,[ownerId,repositoryId,head]);
 assert.equal(f.calls.at(-1).sql,'commit');
 assert.deepEqual(await fixture().store.execute(identity,action),{ok:true,repositoryId,commitId:head,portable:true,invalidPaths:[],conflicts:[]});
 assert.equal((await fixture().store.execute(identity,{...action,commitId:second})).code,'NOT_FOUND');
 assert.equal((await fixture({live:false}).store.execute(identity,action)).code,'ACCESS_DENIED');
 const rt=runtime({session:{...identity,mfaAt:now-300001}});
 assert.equal((await rt.http(req(action))).status,200);
});


test('HTTP body admission returns stable size and encoding errors without invoking storage',async()=>{
 const f=runtime();const big=await f.http(req({action:'list'},{'content-length':'524289'}));assert.equal(big.status,413);assert.deepEqual(await big.json(),{ok:false,code:'BODY_TOO_LARGE'});assert.equal(f.calls.includes('store'),false);
 const mismatch=runtime();const short=await mismatch.http(req({action:'list'},{'content-length':'2'}));assert.equal(short.status,400);assert.equal(mismatch.calls.includes('store'),false);
 const compressed=runtime();const encoded=await compressed.http(req({action:'list'},{'content-encoding':'gzip'}));assert.equal(encoded.status,415);assert.deepEqual(compressed.calls,[]);
 const plain=runtime();assert.equal((await plain.http(req({action:'list'},{'content-encoding':'identity'}))).status,200);assert.equal(plain.calls.includes('store'),true);
});

test('unverified stored snapshot digest is rejected before disclosure or copying',async()=>{
 for(const hashValid of [false,null,'true']){
  const f=fixture({hashValid});
  for(const action of [{action:'snapshot',repositoryId,commitId:head},{action:'tree',repositoryId,commitId:head},{action:'file',repositoryId,commitId:head,path:'a.txt',startLine:1,endLine:1},{action:'search',repositoryId,commitId:head,query:'hello'},{action:'portability_report',repositoryId,commitId:head},{action:'fork',repositoryId,commitId:head,name:'Forked'}]){
   const out=await f.store.execute(identity,action);
   assert.deepEqual(out,{ok:false,code:'SOURCE_UNAVAILABLE'});
   assert.equal(f.calls.at(-1).sql,'rollback');
  }
  assert.equal(f.calls.some(x=>x.sql.includes('fork_snapshot(')),false);
  assert.ok(f.calls.some(x=>x.sql.includes('pg_catalog.sha256')&&x.sql.includes('as hash_valid')));
 }
});

test('corrupt ancestor or target blocks history, comparison, recovery and backup before mutation',async()=>{
 const third='66666666-6666-4666-8666-666666666666';
 const graphRows=[{commit_id:head,parent_id:null,message:'Initial',workspace,hash_valid:false},{commit_id:second,parent_id:head,message:'Second',workspace:after}];
 const ancestryRows=[{commit_id:head,parent_id:null},{commit_id:second,parent_id:head},{commit_id:third,parent_id:head}];
 const comparisonRows=[{commit_id:head,workspace,hash_valid:false},{commit_id:second,workspace:after},{commit_id:third,workspace:before}];
 const options={graphRows,graphRefs:[{name:'main',head:second}],graphTags:[{name:'v1',commit_id:head}],ancestryRows};
 const cases=[
  [fixture({...options,comparisonRows:comparisonRows.slice(0,2)}),compare],
  [fixture({...options,comparisonRows:comparisonRows.slice(0,2)}),diffAction],
  [fixture({...options,comparisonRows}),{action:'three_way',repositoryId,sourceCommit:second,targetCommit:third}],
  [fixture({...options,comparisonRows}),{action:'resolve_preview',repositoryId,sourceCommit:second,targetCommit:third,choices:[],nameChoice:null}],
  [fixture({...options,comparisonRows:comparisonRows.slice(0,2)}),{action:'restore_file',repositoryId,expectedRevision:2,name:'feature',expectedHead:second,commitId:head,path:'a.txt',message:'Recover file'}],
  [fixture({...options,hashValid:false}),restoreAction],
  [fixture({...options,comparisonRows:[comparisonRows[0]]}),{action:'release_package',repositoryId,name:'v1',commitId:head}],
  [fixture({...options,historyRows:[{commit_id:second,parent_id:head,source:'changed'},{commit_id:head,parent_id:null,source:'hello',hash_valid:undefined}]}),historyAction],
  [fixture({...options,exportRows:[...graphRows].reverse()}),{action:'export_git',repositoryId,commitId:second}],
  [fixture(options),{action:'export_repository',repositoryId,expectedRevision:2}],
  [fixture(options),{action:'fork_repository',repositoryId,expectedRevision:2,name:'Independent copy'}]
 ];
 for(const [f,action] of cases){
  assert.equal(validCloudAction(action),true,action.action);
  assert.deepEqual(await f.store.execute(identity,action),{ok:false,code:'SOURCE_UNAVAILABLE'},action.action);
  assert.equal(f.calls.at(-1).sql,'rollback',action.action);
  assert.equal(f.calls.some(x=>/append_commit\(|fork_repository\(|restore_snapshot\(/.test(x.sql)),false,action.action);
 }
});
