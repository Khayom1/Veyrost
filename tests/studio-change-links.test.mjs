import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFile} from 'node:child_process';
import {validateChangeLinksAction,decodeChangeLinksRequest,changeLinksLimits} from '../studio/change-links-policy.mjs';
import {createStudioChangeLinksBackend} from '../studio/change-links-app.mjs';
import {createChangeLinksStore} from '../studio/change-links-store.mjs';
import {changeLinksAction} from '../studio/change-links-action.mjs';
import {nativeGitChangeLinkRead} from '../studio/native-git-process.mjs';

const origin='https://studio.veyrost.com',oid='a'.repeat(40),ref='refs/heads/main';
const scope={orgId:randomUUID(),projectId:randomUUID(),issueId:randomUUID(),projectRevision:1,issueRevision:1};
const repositoryId=randomUUID(),operationId=randomUUID(),pullId=randomUUID(),linkId=randomUUID();
const commit={action:'attachCommit',...scope,repositoryId,repositoryRevision:1,ref,oid,operationId};
const pullAttach={action:'attachPull',...scope,repositoryId,repositoryRevision:1,pullId,reviewEpoch:1,sourceOid:oid,targetOid:'b'.repeat(40),operationId};
const identity=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+240000,
 aal:'aal2',anonymous:false,revoked:false});
function options(){
 let checkouts=0;
 const actor=identity(),pool={options:{user:'studio_git_runtime_backend',database:'veyrost_studio',max:2,
  connectionTimeoutMillis:5000,query_timeout:6500,ssl:{rejectUnauthorized:true,ca:'Synthetic unit certificate; no PostgreSQL connection'}},
  connect(){checkouts++;throw Error('Unexpected database checkout')}};
 return {actor,pool,checkouts:()=>checkouts,enabled:true,isolated:true,admit:async()=>true,
  gateway:{verifyBrowserSession:async()=>actor,verifyLiveSession:async()=>true}};
}
const request=(data,subject,extra={})=>new Request(origin+'/api/change-links',{method:'POST',
 headers:{origin,'content-type':'application/json',...(subject?{'X-VEYROST-Subject':subject}:{}),...(extra.headers||{})},
 body:typeof data==='string'?data:JSON.stringify(data),...(extra.signal?{signal:extra.signal}:{})});

test('the frozen request language accepts all actions and rejects forged authority, nested scope and stale-shaped inputs',()=>{
 const samples=[{action:'capability'},{action:'issueLinks',...scope},{action:'issueLinks',...scope,cursor:null},
  {action:'targetLinks',repositoryId,repositoryRevision:1,kind:'commit',oid,cursor:linkId},
  {action:'targetLinks',repositoryId,repositoryRevision:1,kind:'pull',pullId},
  {action:'repositories',...scope,after:null},{action:'repositories',...scope,after:repositoryId},
  {action:'candidates',...scope,repositoryId,repositoryRevision:1,kind:'commit',ref,tipOid:oid,offset:0},
  {action:'candidates',...scope,repositoryId,repositoryRevision:1,kind:'pull'},
  commit,pullAttach,{action:'remove',linkId,revision:1,operationId},{action:'outcome',operationId},{action:'resolve',linkId}];
 for(const value of samples)assert.equal(validateChangeLinksAction(value),value);
 for(const value of [{...commit,actor:randomUUID()},{...commit,authority:'private'},{...commit,reachable:true},{...commit,custodian:randomUUID()},
  {...commit,proof:{valid:true}},{...commit,oid:oid.toUpperCase()},{...commit,oid:oid+'^'},{...commit,ref:'refs/heads/../escape'},
  {...commit,repositoryRevision:129},{...commit,projectRevision:4097},{...commit,issueRevision:1.1},
  {...commit,operationId:operationId.toUpperCase()},{action:'issueLinks',scope},
  {action:'issueLinks',...scope,cursor:'foreign-offset-1'},{action:'repositories',...scope,after:1},
  {action:'candidates',...scope,repositoryId,repositoryRevision:1,kind:'commit',ref,tipOid:oid,offset:2049},
  {action:'candidates',...scope,repositoryId,repositoryRevision:1,kind:'pull',cursor:null},
  {...pullAttach,reviewEpoch:129},{action:'remove',linkId,revision:3,operationId},{action:'outcome',operationId,linkId}])
  assert.throws(()=>validateChangeLinksAction(value),{code:'INVALID_ARGUMENTS'});
 assert.deepEqual(changeLinksLimits,{activePerIssue:16,lifetimePerIssue:32,lifetimePerRepository:256,lifetimeGlobal:1024,
  page:16,requestBytes:4096,responseBytes:65536});
});
test('strict JSON rejects duplicate and escaped duplicate keys, malformed UTF-8 and oversized transport',()=>{
 assert.deepEqual(decodeChangeLinksRequest(Buffer.from('{"action":"capability"}')),{action:'capability'});
 for(const value of ['{"action":"capability","action":"capability"}','{"action":"capability","\\u0061ction":"capability"}',
  '{"action":"capability",}','[]','null','{"action":"capability","extra":{"action":"capability"}}'])
  assert.throws(()=>decodeChangeLinksRequest(Buffer.from(value)),{code:'INVALID_ARGUMENTS'});
 assert.throws(()=>decodeChangeLinksRequest(Buffer.from([255])),{code:'INVALID_ARGUMENTS'});
 assert.throws(()=>decodeChangeLinksRequest(Buffer.alloc(4097,32)),{code:'CAPACITY'});
 assert.throws(()=>decodeChangeLinksRequest(Buffer.alloc(0)),{code:'INVALID_ARGUMENTS'});
});
test('default-off has no pool dependency and literal configuration and restricted native pool are required',async()=>{
 const disabled=createStudioChangeLinksBackend();
 assert.equal((await disabled.fetch(request({action:'capability'}))).status,404);
 disabled.stop();assert.equal(disabled.activeRequests,0);assert.equal(disabled.pendingHostWork,0);
 for(const enabled of ['true','false',1,0,null,{},[],new Boolean(true)])
  assert.throws(()=>createStudioChangeLinksBackend({enabled}));
 const o=options();
 for(const change of [{isolated:false},{pool:{...o.pool,options:{...o.pool.options,user:'studio_collab_runtime_backend'}}},
  {pool:{...o.pool,options:{...o.pool.options,max:3}}},{pool:{...o.pool,options:{...o.pool.options,ssl:{rejectUnauthorized:false,ca:'x'}}}},
  {gateway:{verifyBrowserSession:async()=>o.actor}},{admit:null}])
  assert.throws(()=>createStudioChangeLinksBackend({...o,...change}));
 assert.equal(o.checkouts(),0);
});
test('exact API transport and expected subject reject before any database checkout',async()=>{
 const o=options(),app=createStudioChangeLinksBackend(o);
 try{
  for(const path of ['/api/change-links/extra','/api/change-links?x=1','/api/change-links#x','/change-links.js'])
   assert.equal((await app.fetch(new Request(origin+path))).status,404);
  for(const headers of [{origin:'https://other.invalid'},{authorization:'Bearer invalid'},{'content-encoding':'gzip'},
   {'content-type':'text/plain'},{'sec-fetch-site':'cross-site'}]){
   const response=await app.fetch(request({action:'capability'},null,{headers}));
   assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
  }
  const actions=[{action:'issueLinks',...scope},commit,pullAttach,{action:'remove',linkId,revision:1,operationId},
   {action:'outcome',operationId},{action:'resolve',linkId}];
  for(const data of actions)for(const subject of [undefined,'malformed',randomUUID()]){
   const response=await app.fetch(request(data,subject));
   assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
   assert.match(response.headers.get('cache-control'),/private.*no-store/);
  }
  assert.equal(o.checkouts(),0);
  const invalid=await app.fetch(request({...commit,reachable:true},o.actor.ownerId));
  assert.equal(invalid.status,400);assert.equal(o.checkouts(),0);
  // Capability intentionally establishes current identity without a CAS header.
  // The synthetic checkout throws; no PostgreSQL success is claimed by this test.
  assert.equal((await app.fetch(request({action:'capability'}))).status,503);
  assert.equal(o.checkouts(),1);
 }finally{app.stop()}
});
test('a switched cookie cannot commit as another equally valid actor using the original expected subject',async()=>{
 const o=options(),previous=identity(),app=createStudioChangeLinksBackend(o);
 try{
  for(const data of [commit,{action:'remove',linkId,revision:1,operationId}]){
   const response=await app.fetch(request(data,previous.ownerId));
   assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
  }
  assert.equal(o.checkouts(),0);
 }finally{app.stop()}
});
test('stop and expired authority fence work; committed replay does not rerun native proof or publication',async()=>{
 const actor=identity();let calls=0;
 const deniedStore={run(){calls++;throw Error('Unexpected run')},prepare(){calls++;throw Error('Unexpected prepare')}};
 await assert.rejects(()=>changeLinksAction({store:deniedStore,session:actor,data:commit,stillAllowed:()=>false}),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>changeLinksAction({store:deniedStore,session:{...actor,expiresAt:Date.now()-1},data:commit,stillAllowed:()=>true}),{code:'ACCESS_DENIED'});
 assert.equal(calls,0);
 const recorded={subjectId:actor.ownerId,receipt:{operationId,action:'attachCommit',linkId,revision:1,createdAt:new Date().toISOString()},
  link:{linkId,revision:2,state:'removed'}};
 const store={async prepare(){calls++;return {result:recorded,get snapshot(){throw Error('Replay touched native bytes')}}},
  publish(){throw Error('Replay attempted publication')}};
 assert.equal(await changeLinksAction({store,session:actor,data:commit,stillAllowed:()=>true}),recorded);
 assert.equal(calls,1);
});
test('an invented preparation cannot cross the trusted native publication boundary',async()=>{
 const o=options(),store=createChangeLinksStore({pool:o.pool,verifyLiveSession:async()=>true});
 await assert.rejects(()=>store.publish(o.actor,commit,{snapshot:{refs:{[ref]:oid}}},{oid,ref,tipOid:oid}),{code:'ACCESS_DENIED'});
 assert.equal(o.checkouts(),0);
});
test('two feature slots and timed-out host callbacks remain bounded and drain on actual settlement',{timeout:15000},async()=>{
 const o=options();let release;const stalled=new Promise(resolve=>{release=resolve});
 const app=createStudioChangeLinksBackend({...o,admit:()=>stalled});
 let tasks=[];
 try{
  tasks=[app.fetch(request({action:'capability'})),app.fetch(request({action:'capability'}))];
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.activeRequests,2);assert.equal(app.pendingHostWork,2);
  assert.equal((await app.fetch(request({action:'capability'}))).status,429);
  app.stop();assert.equal((await app.fetch(request({action:'capability'}))).status,503);
  const responses=await Promise.all(tasks);
  assert.deepEqual(responses.map(v=>v.status),[503,503]);
  assert.equal(app.activeRequests,0);assert.equal(app.pendingHostWork,2);assert.equal(o.checkouts(),0);
  release(true);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.pendingHostWork,0);
 }finally{app.stop();release(false);await Promise.allSettled(tasks)}
});
const git=(cwd,args,input)=>new Promise((resolve,reject)=>{
 const child=execFile('git',['-c','core.hooksPath=/dev/null','-c','credential.helper=',...args],{
  cwd,timeout:10000,maxBuffer:8*1024*1024,encoding:'buffer',env:{PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',
   GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_AUTHOR_NAME:'Synthetic change-link author',
   GIT_AUTHOR_EMAIL:'synthetic@example.invalid',GIT_COMMITTER_NAME:'Synthetic change-link author',
   GIT_COMMITTER_EMAIL:'synthetic@example.invalid'}},
  (error,out)=>error?reject(error):resolve(out));
 child.stdin.on('error',()=>{});child.stdin.end(input);
});
test('actual Git proves exact commit ancestry/type, keeps unreachable objects unavailable and preserves25+5 bounded history',{timeout:60000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'studio-change-links-test-'));
 try{
  await git(dir,['init','--bare','--quiet','--initial-branch=main','.']);
  const blob=(await git(dir,['hash-object','-w','--stdin'],Buffer.from('Synthetic link fixture\n'))).toString().trim();
  const tree=(await git(dir,['mktree'],Buffer.from('100644 blob '+blob+'\tfixture.txt\n'))).toString().trim();
  const commits=[];
  for(let i=0;i<30;i++){
   const message=i===29?'🙂'.repeat(100)+'\n\nPrivate body must not become a candidate.\n':'Synthetic commit '+(i+1)+'\n';
   commits.push((await git(dir,['commit-tree',tree,...(i?['-p',commits[i-1]]:[])],Buffer.from(message))).toString().trim());
  }
  const tip=commits.at(-1);
  await git(dir,['update-ref','refs/heads/main',tip]);
  const orphan=(await git(dir,['commit-tree',tree],Buffer.from('Unreachable retained commit\n'))).toString().trim();
  const all=await git(dir,['cat-file','--batch-all-objects','--batch-check=%(objectname)']);
  const pack=await git(dir,['pack-objects','--stdout'],all);
  // An actual complete Git pack retains the otherwise unreachable object. No
  // SQL proof flag or arbitrary object lookup substitutes for native ancestry.
  const refs={'refs/heads/main':tip},bundle=Buffer.concat([Buffer.from('# v2 git bundle\n'+tip+' refs/heads/main\n\n'),pack]);
  const snapshot={repositoryId,revision:1,refs,bundle},before=createHash('sha256').update(bundle).digest('hex');
  assert.deepEqual(await nativeGitChangeLinkRead(snapshot,{kind:'attach',ref,oid:commits[0]}),{oid:commits[0],ref,tipOid:tip});
  for(const invalid of [blob,tree,orphan,'0'.repeat(40)])
   await assert.rejects(()=>nativeGitChangeLinkRead(snapshot,{kind:'attach',ref,oid:invalid}),{code:'CONFLICT'});
  assert.equal(await nativeGitChangeLinkRead(snapshot,{kind:'resolve',oid:orphan}),null);
  assert.equal(await nativeGitChangeLinkRead(snapshot,{kind:'resolve',oid:blob}),null);
  assert.deepEqual(await nativeGitChangeLinkRead(snapshot,{kind:'resolve',oid:commits[0]}),{oid:commits[0],ref,tipOid:tip});
  const first=await nativeGitChangeLinkRead(snapshot,{kind:'history',ref,tipOid:tip,offset:0});
  const second=await nativeGitChangeLinkRead(snapshot,{kind:'history',ref,tipOid:tip,offset:first.nextOffset});
  assert.equal(first.commits.length,25);assert.equal(first.nextOffset,25);
  assert.equal(second.commits.length,5);assert.equal(second.nextOffset,null);
  assert.deepEqual([...first.commits,...second.commits].map(v=>v.oid),commits.slice().reverse());
  assert.equal(Buffer.byteLength(first.commits[0].subject),256);assert.equal(first.commits[0].subject,'🙂'.repeat(64));
  assert.ok(first.commits.every(v=>Object.keys(v).sort().join(',')==='oid,subject'));
  assert.doesNotMatch(JSON.stringify(first),/Private body|synthetic@example/);
  assert.equal(createHash('sha256').update(bundle).digest('hex'),before);assert.deepEqual(snapshot.refs,refs);
 }finally{await rm(dir,{recursive:true,force:true})}
});
