import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudRepositoryIntegrity} from '../studio/cloud-repository-integrity.mjs';
import {createCloudRepositoryStore,validCloudAction,readCloudAction} from '../studio/cloud-repository-store.mjs';
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const root=id(1),second=id(2),third=id(3),ownerId=id(4),sessionId=id(5),repositoryId=id(6),pullId=id(7);
const fixture=()=>({commits:[{commit_id:root,parent_id:null,hash_valid:true},{commit_id:second,parent_id:root,hash_valid:true},{commit_id:third,parent_id:root,hash_valid:true}],refs:[{name:'main',head:second,protected:true},{name:'feature',head:third,protected:false}],tags:[{name:'v1',commit_id:root}],pulls:[{pull_id:pullId,source_ref:'feature',target_ref:'main',source_head:third,target_head:second,state:'open'}]});
const codes=(f)=>cloudRepositoryIntegrity(f).issues;
test('healthy divergent graph returns only counts and stable metadata',()=>{
 assert.deepEqual(cloudRepositoryIntegrity(fixture()),{complete:true,healthy:true,issues:[],counts:{commits:3,branches:2,tags:1,pulls:1}});
});
test('hash check is strictly true and never returns source or hash values',()=>{
 const f=fixture();f.commits[0].hash_valid=false;f.commits[1].hash_valid='true';f.commits[1].workspace='private fixture';
 const report=cloudRepositoryIntegrity(f);assert.deepEqual(report.issues,['HASH_MISMATCH']);assert.equal(report.healthy,false);assert.equal(JSON.stringify(report).includes('private fixture'),false);
});
test('missing parent, self-loop and cycle are detected',()=>{
 for(const parent_id of [id(99),second,third]){
  const f=fixture();f.commits[1].parent_id=parent_id;if(parent_id===third)f.commits[2].parent_id=second;
  assert.ok(codes(f).includes('BROKEN_ANCESTRY'));
 }
});
test('multiple roots and duplicate commits cannot pass',()=>{
 const f=fixture();f.commits[1].parent_id=null;assert.ok(codes(f).includes('ROOT_COUNT'));
 const g=fixture();g.commits.push({...g.commits[0]});assert.ok(codes(g).includes('INVALID_COMMIT'));
});
test('dangling branch and tag pins are rejected',()=>{
 const f=fixture();f.refs[1].head=id(99);f.tags[0].commit_id=id(98);assert.ok(codes(f).includes('DANGLING_PIN'));
});
test('protected main is mandatory and invalid protection type is rejected',()=>{
 const f=fixture();f.refs[0].protected=false;assert.ok(codes(f).includes('MAIN_NOT_PROTECTED'));
 f.refs[0].protected='true';assert.ok(codes(f).includes('INVALID_BRANCH_POLICY'));
 const g=fixture();g.refs.shift();assert.ok(codes(g).includes('MAIN_NOT_PROTECTED'));
});
test('ref namespaces cannot collide, but branch and tag namespaces remain separate',()=>{
 const f=fixture();f.refs.push({name:'feature/topic',head:third,protected:false});assert.ok(codes(f).includes('INVALID_REF_NAMESPACE'));
 const g=fixture();g.tags.push({name:'main',commit_id:second});assert.equal(cloudRepositoryIntegrity(g).healthy,true);
});
test('unreachable commits are reported; retained tag can preserve reachability',()=>{
 const f=fixture();f.refs.pop();f.pulls=[];assert.ok(codes(f).includes('UNREACHABLE_COMMIT'));
 f.tags.push({name:'saved',commit_id:third});assert.equal(cloudRepositoryIntegrity(f).healthy,true);
});
test('invalid review pins and duplicate open pairs are detected',()=>{
 const f=fixture();f.pulls.push({...f.pulls[0],pull_id:id(8)});assert.ok(codes(f).includes('DUPLICATE_OPEN_PULL'));
 const g=fixture();g.pulls[0].source_head=id(99);assert.ok(codes(g).includes('INVALID_PULL'));
 const h=fixture();h.pulls[0].state='unknown';assert.ok(codes(h).includes('INVALID_PULL'));
});
test('inventory limits or malformed collections produce incomplete failure, not a healthy report',()=>{
 const f=fixture();f.commits=Array.from({length:33},()=>f.commits[0]);assert.deepEqual(cloudRepositoryIntegrity(f),{complete:false,healthy:false,issues:['INVENTORY_LIMIT_OR_SHAPE'],counts:null});
 assert.equal(cloudRepositoryIntegrity({...fixture(),refs:null}).complete,false);
});
const now=1800000000000,identity={ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,expiresAt:now+600000,mfaAt:now-600000};
const login='studio_repo_runtime_fixture',role={active_role:'studio_repo_runtime',login,rolsuper:false,rolbypassrls:false,rolcreaterole:false,rolcreatedb:false,rolreplication:false,rolinherit:false,owner_member:false};
const action={action:'verify_repository',repositoryId,expectedRevision:4};
function adapter({data=fixture(),revision='4',missing=false,live=true}={}){
 const calls=[],client={query:async(sql,args=[])=>{
  calls.push({sql,args});
  if(sql.includes('pg_catalog.pg_roles'))return {rows:[role]};
  if(sql.includes('select repository_id,revision from'))return {rows:missing?[]:[{repository_id:repositoryId,revision}]};
  if(sql.includes('as hash_valid'))return {rows:data.commits};
  if(sql.includes('from studio_repo_private.refs'))return {rows:data.refs};
  if(sql.includes('from studio_repo_private.tags'))return {rows:data.tags};
  if(sql.includes('from studio_repo_private.pulls'))return {rows:data.pulls};
  return {rows:[]}
 },release:()=>{}};
 return {calls,store:createCloudRepositoryStore({pool:{connect:async()=>client},login,verifyLiveSession:async()=>live,clock:()=>now})};
}
test('integrity API requires exact owner-scoped revision pin and is classified read-only',async()=>{
 assert.equal(validCloudAction(action),true);assert.equal(readCloudAction(action.action),true);assert.equal(validCloudAction({...action,ownerId}),false);assert.equal(validCloudAction({...action,expectedRevision:0}),false);
 const f=adapter();const result=await f.store.execute(identity,action);
 assert.deepEqual(result,{ok:true,repositoryId,revision:4,...cloudRepositoryIntegrity(fixture())});
 const queries=f.calls.filter(x=>x.sql.includes('from studio_repo_private.'));
 assert.equal(queries.length,5);assert.ok(queries.every(x=>x.sql.includes('owner_id=$1 and repository_id=$2')));for(const q of queries)assert.deepEqual(q.args,[ownerId,repositoryId]);
 assert.ok(queries.some(x=>x.sql.includes("pg_catalog.sha256(pg_catalog.convert_to(workspace::text,'UTF8'))")));
 assert.ok(queries.every(x=>!/\b(insert|update|delete)\b/i.test(x.sql)));assert.equal(f.calls.at(-1).sql,'commit');
});
test('stale revision, missing repository and revoked session fail before inventory reads',async()=>{
 for(const [opts,code] of [[{revision:'5'},'REVISION_CONFLICT'],[{missing:true},'NOT_FOUND'],[{live:false},'ACCESS_DENIED']]){
  const f=adapter(opts);assert.deepEqual(await f.store.execute(identity,action),{ok:false,code});assert.equal(f.calls.some(x=>x.sql.includes('as hash_valid')),false);assert.equal(f.calls.at(-1).sql,'rollback');
 }
});
test('integrity API returns stable unhealthy report without exposing invalid source',async()=>{
 const data=fixture();data.commits[0].hash_valid=false;data.commits[0].workspace='private fixture';
 const f=adapter({data}),result=await f.store.execute(identity,action);assert.equal(result.ok,true);assert.equal(result.healthy,false);assert.deepEqual(result.issues,['HASH_MISMATCH']);assert.equal(JSON.stringify(result).includes('private fixture'),false);
});
