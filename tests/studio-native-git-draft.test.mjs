import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validateDraftAction,validDraftChanges,draftWritable} from '../studio/native-git-draft-policy.mjs';
import {createNativeGitDraftBackend} from '../studio/native-git-draft-app.mjs';
const id=randomUUID(),oid='a'.repeat(40),ref='refs/heads/work';
const change=(extra={})=>({id:randomUUID(),kind:'create',path:'src/hello.txt',target:null,content:'Hello\n',...extra});
test('draft requests use exact bounded fields and never accept actor, role, staging or object metadata from clients',()=>{
 for(const v of [{action:'repositories'},{action:'list'},{action:'open',repositoryId:id,revision:1,ref,oid},
  {action:'createBranch',repositoryId:id,revision:1,baseRef:'refs/heads/main',baseOid:oid,ref},
  {action:'get',draftId:id},{action:'save',draftId:id,revision:2,changes:[change()]},
  {action:'stage',draftId:id,revision:3,changeId:id,staged:true},{action:'refresh',draftId:id,revision:4},
  {action:'discard',draftId:id,revision:255},{action:'tree',draftId:id,path:'',offset:0},
  {action:'file',draftId:id,path:'README.md'},{action:'preview',draftId:id,staged:false},
  {action:'commit',draftId:id,revision:3,message:'Actual commit'}])assert.equal(validateDraftAction(v),v);
 const good={action:'save',draftId:id,revision:2,changes:[change()]};
 for(const v of [{...good,ownerId:id},{...good,role:'owner'},{...good,revision:0},{...good,revision:257},
  {...good,changes:[change({staged:true})]},{...good,changes:[change({mode:'100755',baseOid:oid})]},
  {...good,changes:Array.from({length:17},(_,i)=>change({path:'file'+i}))},
  {...good,changes:[change({path:'../outside'})]},{...good,changes:[change({path:'a/.GiT/config'})]},
  {...good,changes:[change({path:'bad\\path'})]},{...good,changes:[change({content:'\uD800'})]},
  {...good,changes:[change({content:'\0'})]},{...good,changes:[change({content:'x'.repeat(16385)})]},
  {action:'open',repositoryId:id,revision:1,ref:'refs/heads/main',oid},
  {action:'createBranch',repositoryId:id,revision:1,baseRef:'refs/heads/main',baseOid:oid,ref:'refs/heads/main'},
  {action:'createBranch',repositoryId:id,revision:1,baseRef:'refs/heads/main',baseOid:oid,ref:'refs/heads/../escape'},
  {action:'commit',draftId:id,revision:3,message:'bad\nmessage'},
  {action:'stage',draftId:id,revision:3,changeId:id,staged:'true'},
  {action:'file',draftId:id,path:'-x',command:'cat-file'}])assert.throws(()=>validateDraftAction(v),{code:'INVALID_ARGUMENTS'});
 const duplicate=change();assert.equal(validDraftChanges([duplicate,{...duplicate}]),false);
 assert.equal(validDraftChanges([change({content:'🙂'.repeat(4097)})]),false);
});
test('draft authority requires explicit current write permission, existing canonical tip and unprotected branch',()=>{
 const repo={archived:false,permissions:['read','write'],protectedRefs:['refs/heads/main'],refs:{[ref]:oid}};
 assert.equal(draftWritable(repo,ref),true);
 for(const v of [{...repo,permissions:['read']},{...repo,permissions:undefined},{...repo,archived:true},
  {...repo,protectedRefs:[ref]},{...repo,refs:{}}])assert.equal(draftWritable(v,ref),false);
 assert.equal(draftWritable(repo,'refs/heads/main'),false);
});
test('draft factory defaults off and API refuses CSRF, bearer credentials and invalid admission before storage',async()=>{
 const disabled=createNativeGitDraftBackend();
 assert.equal((await disabled.fetch(new Request('https://studio.veyrost.com/git-editor'))).status,503);
 const pool={options:{max:2,connectionTimeoutMillis:5000,query_timeout:6500},connect(){throw Error('Unexpected database checkout');}};
 const gateway={verifyBrowserSession:async()=>null,verifyLiveSession:async()=>false};
 assert.throws(()=>createNativeGitDraftBackend({enabled:true,pool,gateway,admit:async()=>true}));
 const app=createNativeGitDraftBackend({enabled:true,isolated:true,pool,gateway,admit:async()=>true});
 const request=(headers={})=>new Request('https://studio.veyrost.com/api/native-draft',{method:'POST',
  headers:{origin:'https://studio.veyrost.com','content-type':'application/json',...headers},body:'{"action":"list"}'});
 assert.equal((await app.fetch(request())).status,401);
 for(const h of [{origin:'https://attacker.invalid'},{authorization:'Bearer synthetic'},{'content-type':'text/plain'},{'sec-fetch-site':'cross-site'}])
  assert.equal((await app.fetch(request(h))).status,403);
 assert.equal((await app.fetch(new Request('https://account.veyrost.com/git-editor'))).status,404);
 assert.equal((await app.fetch(new Request('https://studio.veyrost.com/git-editor?repositoryId='+id))).status,404);
 const shell=await app.fetch(new Request('https://studio.veyrost.com/git-editor'));
 assert.equal(shell.status,200);assert.match(shell.headers.get('cache-control'),/no-store/);assert.match(shell.headers.get('content-security-policy'),/script-src 'self'/);
 for(const invalid of [false,'true',1,{}]){
  const denied=createNativeGitDraftBackend({enabled:true,isolated:true,pool,gateway,admit:async()=>invalid});
  assert.equal((await denied.fetch(request())).status,429);
 }
 for(const error of [{code:'constructor'},Object.create({code:'toString'}),{code:'__proto__'},{code:{}},{code:1},
  Object.defineProperty({},'code',{get(){throw Error('Host error getter');}})]){
  const failing=createNativeGitDraftBackend({enabled:true,isolated:true,pool,gateway,admit:async()=>{throw error;}});
  const result=await failing.fetch(request());
  assert.equal(result.status,503);assert.deepEqual(await result.json(),{error:'UNAVAILABLE'});
 }
 app.stop();assert.equal((await app.fetch(request())).status,503);
});
