import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {initialGitRepository,nativeGitWorkspaceRead} from '../studio/native-git-process.mjs';
import {nativeGitWorkspaceAction} from '../studio/native-git-workspace.mjs';
import {gitWorkspacePath,validateGitWorkspaceRead} from '../studio/native-git-workspace-policy.mjs';
import {createNativeGitApp} from '../studio/native-git-app.mjs';
const id=randomUUID(),user=()=>({ownerId:randomUUID(),sessionId:randomUUID(),aal:'aal2',
 anonymous:false,revoked:false,mfaAt:Date.now(),expiresAt:Date.now()+240000});
test('workspace policy rejects rev expressions, ambiguous paths and unbounded requests',()=>{
 const good={action:'workspaceRead',repositoryId:id,revision:1,ref:'refs/heads/main',oid:'a'.repeat(40),operation:'tree',path:'',offset:0};
 assert.equal(validateGitWorkspaceRead(good),good);
 for(const path of ['../a','a/../b','.git/config','a//b','/root','a\\b','a\nb'])assert.equal(gitWorkspacePath(path),false);
 assert.equal(gitWorkspacePath(':(glob)*'),true);
 for(const altered of [{oid:'HEAD~1'},{revision:0},{offset:-1},{offset:2049},{ownerId:randomUUID()},{ref:'refs/heads/../main'}]){
  assert.throws(()=>validateGitWorkspaceRead({...good,...altered}),{code:'INVALID_ARGUMENTS'});
 }
});
test('canonical read preserves original IDs and checks final snapshot before private release',async()=>{
 const initial=await initialGitRepository(),s={repositoryId:id,revision:1,digest:createHash('sha256').update(initial.bundle).digest('hex'),...initial};
 const data={action:'workspaceRead',repositoryId:id,revision:1,ref:'refs/heads/main',oid:s.refs['refs/heads/main'],operation:'file',path:'README.md'};
 const result=await nativeGitWorkspaceRead(s,data);assert.equal(result.text,'# Git repository\n\nPrivate VEYROST Studio repository.\n');
 const who=user();let reads=0;
 const store={async get(){reads++;return s}};
 const out=await nativeGitWorkspaceAction({store,session:who,data,stillAllowed:()=>true});
 assert.equal(out.oid,data.oid);assert.equal(reads,2);
 reads=0;
 const changed={async get(){return ++reads===1?s:{...s,revision:2}}};
 await assert.rejects(()=>nativeGitWorkspaceAction({store:changed,session:who,data,stillAllowed:()=>true}),{code:'CONFLICT'});
 let checks=0;
 await assert.rejects(()=>nativeGitWorkspaceAction({store,session:who,data,stillAllowed:()=>++checks<2}),{code:'ACCESS_DENIED'});
 const raw=await nativeGitWorkspaceAction({store,session:who,data:{...data,operation:'raw'},stillAllowed:()=>true});
 assert.equal(raw.headers.get('cache-control'),'private, no-store');
 assert.equal(raw.headers.get('content-type'),'application/octet-stream');
 assert.equal(raw.headers.get('x-content-type-options'),'nosniff');
 assert.equal(await raw.text(),result.text);
});
test('workspace remains opt-in, same origin, script-safe and standalone from local snapshots',async()=>{
 const disabled=createNativeGitApp();
 assert.equal((await disabled(new Request('https://studio.veyrost.com/git-workspace'))).status,503);
 const app=createNativeGitApp({enabled:true,origin:'https://git.example.invalid',store:{list(){},create(){}},
  broker:{issue(){}},verifyBrowserSession:async()=>null,admit:async()=>true});
 const page=await app(new Request('https://studio.veyrost.com/git-workspace'));
 assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(await page.text(),/native-git-workspace.js/);
 assert.equal((await app(new Request('https://other.example.invalid/git-workspace'))).status,404);
 assert.equal((await app(new Request('https://studio.veyrost.com/git-workspace?repository='+id))).status,404);
});
