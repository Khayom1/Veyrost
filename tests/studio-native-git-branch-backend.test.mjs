import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validateDraftAction,branchLimits} from '../studio/native-git-draft-policy.mjs';
import {createNativeGitDraftBackend} from '../studio/native-git-draft-app.mjs';
import {createStudioProductBackend} from '../studio/product-backend.mjs';
import {nativeGitDraftAction} from '../studio/native-git-draft-action.mjs';
import {nativeGitBranchLifecycle} from '../studio/native-git-process.mjs';
const origin='https://studio.veyrost.com',id=randomUUID(),operationId=randomUUID(),oid='a'.repeat(40),ref='refs/heads/topic';
const identity=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,
 aal:'aal2',anonymous:false,revoked:false});
test('canonical lifecycle accepts only bounded intent and never a caller actor, permission, merged flag or restored OID',()=>{
 const rename={action:'renameBranch',repositoryId:id,revision:1,ref,oid,newRef:'refs/heads/renamed',operationId};
 const remove={action:'deleteBranch',repositoryId:id,revision:1,ref,oid,confirmation:'topic',operationId};
 const restore={action:'restoreBranch',repositoryId:id,revision:2,receiptId:randomUUID(),confirmation:'topic',operationId};
 for(const value of [rename,remove,restore,{action:'branchState',repositoryId:id},{action:'branchOutcome',repositoryId:id,operationId}])
  assert.equal(validateDraftAction(value),value);
 for(const value of [{...rename,actor:id},{...rename,role:'owner'},{...remove,merged:true},
  {...restore,oid},{...restore,ref},{...rename,revision:0},{...rename,revision:129},{...rename,revision:1.1},
  {...rename,operationId:'not-a-uuid'},{...rename,newRef:'refs/heads/../escape'},{...rename,newRef:ref},
  {...remove,confirmation:'other'},{...remove,confirmation:ref},{...restore,confirmation:'../escape'},
  {action:'branchOutcome',repositoryId:id,operationId,ownerId:id}])
  assert.throws(()=>validateDraftAction(value),{code:'INVALID_ARGUMENTS'});
 assert.deepEqual(branchLimits,{refs:16,revisions:128,journalEvents:512,journalBytes:1048576});
});
function options(){
 let checkouts=0;
 const pool=user=>({options:{user,database:'veyrost_studio',max:2,connectionTimeoutMillis:5000,query_timeout:6500,
  ssl:{rejectUnauthorized:true,ca:'Synthetic unit certificate; no database connection'}},
  connect(){checkouts++;throw Error('Unexpected database checkout');}});
 const actor=identity();
 const gateway={auth:async()=>new Response(null,{status:204}),revocation:Object.freeze({private:true}),
  verifyBrowserSession:async()=>actor,verifyLiveSession:async()=>true};
 return {draft:{enabled:true,isolated:true,pool:pool('studio_git_runtime_backend'),gateway,admit:async()=>true},
  product:{enabled:true,isolatedGit:true,gitOrigin:'https://native.fixture.invalid',
   collaborationPool:pool('studio_collab_runtime_backend'),nativePool:pool('studio_git_runtime_backend'),
   gateway,admit:async()=>true,gitAdmit:async()=>false},checkouts:()=>checkouts,actor};
}
test('branch capabilities default off and neither factory coerces truthy configuration into authority',async()=>{
 const o=options();
 for(const value of ['true','false',1,0,null,{},[],new Boolean(true)]){
  assert.throws(()=>createNativeGitDraftBackend({...o.draft,branchLifecycle:value}));
  assert.throws(()=>createStudioProductBackend({...o.product,gitBranches:value}));
 }
 const app=createNativeGitDraftBackend(o.draft);
 const request=()=>new Request(origin+'/api/native-draft',{method:'POST',
  headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'branchState',repositoryId:id})});
 const denied=await app.fetch(request());
 assert.equal(denied.status,503);assert.deepEqual(await denied.json(),{error:'UNAVAILABLE'});
 assert.match(denied.headers.get('cache-control'),/no-store/);assert.equal(o.checkouts(),0);
 const list=await nativeGitDraftAction({store:null,nativeStore:{list:async()=>[]},session:o.actor,
  data:{action:'repositories'},stillAllowed:()=>true});
 assert.deepEqual(list,{repositories:[],branchLifecycle:{enabled:false}});
 for(const enabled of [false,'true','false',1,{},null]){
  const disabled=createNativeGitDraftBackend({...o.draft,enabled,branchLifecycle:true});
  assert.equal((await disabled.fetch(request())).status,503);
 }
 assert.equal(o.checkouts(),0);
 app.stop();
});
test('composed native workspace serves its emitted asset paths and rejects the old mismatched aliases and unknown paths',async()=>{
 const o=options(),app=createStudioProductBackend(o.product);
 const response=await app.fetch(new Request(origin+'/git-workspace'));
 assert.equal(response.status,200);
 const html=await response.text();
 assert.match(html,/src="\/native-git-workspace\.js"/);
 assert.match(html,/href="\/native-git-workspace\.css"/);
 for(const [path,type]of [['/native-git-workspace.js','text/javascript'],['/native-git-workspace.css','text/css']]){
  const asset=await app.fetch(new Request(origin+path));
  assert.equal(asset.status,200,path);assert.ok(asset.headers.get('content-type').startsWith(type));
  assert.match(asset.headers.get('cache-control'),/no-store/);assert.ok((await asset.text()).length>100);
 }
 for(const path of ['/git-workspace.js','/git-workspace.css','/native-git-workspace.js/extra','/native-git-workspace.css?x=1',
  '/native-git-branch.sql','/api/native-draft/extra'])
  assert.equal((await app.fetch(new Request(origin+path))).status,404,path);
 assert.equal(o.checkouts(),0);app.stop();
});
test('native lifecycle rejects protected, archived, stale and prefix-colliding refs before touching a candidate',()=>{
 const main='b'.repeat(40),snapshot={archived:false,protectedRefs:['refs/heads/main','refs/heads/locked'],
  refs:{'refs/heads/main':main,[ref]:oid,'refs/heads/locked':oid}};
 const intent={kind:'rename',ref,oid,newRef:'refs/heads/renamed',mainOid:main};
 assert.throws(()=>nativeGitBranchLifecycle({...snapshot,archived:true},intent),{code:'ARCHIVED'});
 assert.throws(()=>nativeGitBranchLifecycle(snapshot,{...intent,ref:'refs/heads/main',oid:main}),{code:'BRANCH_PROTECTED'});
 assert.throws(()=>nativeGitBranchLifecycle(snapshot,{...intent,newRef:'refs/heads/locked'}),{code:'BRANCH_PROTECTED'});
 assert.throws(()=>nativeGitBranchLifecycle(snapshot,{...intent,oid:main}),{code:'CONFLICT'});
 assert.throws(()=>nativeGitBranchLifecycle(snapshot,{...intent,newRef:ref+'/child'}),{code:'BRANCH_NAME_TAKEN'});
 assert.throws(()=>nativeGitBranchLifecycle(snapshot,{kind:'restore',ref,oid,newRef:null,mainOid:main}),{code:'BRANCH_NAME_TAKEN'});
 assert.throws(()=>nativeGitBranchLifecycle(snapshot,{...intent,newRef:'refs/heads/../../outside'}),{code:'INVALID_ARGUMENTS'});
});
