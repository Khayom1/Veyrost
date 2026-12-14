import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {validPublicationAction,validPublicGitReport,validPublicGitMetadata,createPublicGitReader,createGitPublicationStore} from '../studio/native-git-public-store.mjs';
import {createPublicGitApp,createStudioPublicGitBackend} from '../studio/native-git-public-app.mjs';
import {createPublicNativeGitService,publicGitReadAction,publicRawResponse,publicGitOrigin} from '../studio/native-git-public-service.mjs';
import {initialGitRepository} from '../studio/native-git-process.mjs';
const id=randomUUID(),publication=randomUUID(),snapshot=randomUUID(),now=new Date().toISOString();
const data={action:'publish',repositoryId:id,revision:1,authority:'private',digest:'a'.repeat(64),namespace:'developer-one',
 slug:'public-test',title:'Synthetic public snapshot',publicationRevision:0,confirmation:'PUBLISH ALL HISTORY developer-one/public-test'};
const metadata={publicationId:publication,snapshotId:snapshot,revision:1,namespace:'developer-one',slug:'public-test',title:'Synthetic public snapshot',digest:'a'.repeat(64),publishedAt:now};
test('publication commands bind exact pins, identity-selected namespace and explicit whole-history consent',()=>{
 assert.equal(validPublicationAction(data),true);
 for(const change of [{role:'owner'},{ownerId:id},{confirmation:'PUBLISH developer-one/public-test'},{authority:['private']},
  {revision:1.5},{publicationRevision:65},{namespace:'../developer'},{slug:'../private'},{digest:'A'.repeat(64)},
  {title:'bad\ntext'},{repositoryId:[id]}])assert.equal(validPublicationAction({...data,...change}),false);
 assert.equal(validPublicationAction({...data,namespace:'a'.repeat(32),slug:'b'.repeat(48),confirmation:'PUBLISH ALL HISTORY '+'a'.repeat(32)+'/'+'b'.repeat(48)}),true);
 for(const action of ['constructor','toString',[],null])assert.equal(validPublicationAction({action}),false);
 assert.equal(validPublicationAction({action:'withdraw',publicationId:publication,revision:65}),true);
 assert.equal(validPublicationAction({action:'withdraw',publicationId:publication,revision:66}),false);
});
test('anonymous metadata/report projections reject extra private data, invalid IDs and coercion',()=>{
 assert.equal(validPublicGitMetadata(metadata),true);
 for(const extra of [{ownerId:id},{repositoryId:id},{email:'fixture@example.invalid'},{organization:'private'}])
  assert.equal(validPublicGitMetadata({...metadata,...extra}),false);
 assert.equal(validPublicGitMetadata({...metadata,revision:'1'}),false);
 const report={requestId:randomUUID(),reason:'security',message:'Synthetic report'};
 assert.equal(validPublicGitReport(report),true);
 for(const change of [{ownerId:id},{requestId:[report.requestId]},{reason:'moderator'},{message:'x'.repeat(513)},{message:'\0'}])
  assert.equal(validPublicGitReport({...report,...change}),false);
});
test('public routes and transport fail closed without their independent release and containment gates',async()=>{
 const backend=createStudioPublicGitBackend();
 for(const flag of ['true',1,{},null])assert.equal((await createStudioPublicGitBackend({enabled:flag}).fetch(new Request('https://studio.veyrost.com/git-publication'))).status,503);
 for(const path of ['/api/git-publication','/public-repositories','/api/public-git?query=&after='])
  assert.equal((await backend.fetch(new Request('https://studio.veyrost.com'+path))).status,503);
 assert.equal((await backend.gitFetch(new Request('https://git.example.invalid/public/developer-one/public-test.git/info/refs?service=git-upload-pack'))).status,503);
 for(const o of ['http://git.example.invalid','https://studio.veyrost.com','https://account.veyrost.com','https://git.example.invalid/path'])assert.equal(publicGitOrigin(o),false);
 assert.equal(publicGitOrigin('https://git.example.invalid'),true);
 assert.throws(()=>createPublicGitReader({pool:{connect:async()=>{},options:{max:20}}}));
 assert.throws(()=>createGitPublicationStore({pool:{connect:async()=>{},options:{max:2}},verifyLiveSession:async()=>true}));
});
test('private publication API rejects CSRF, unauthenticated/extra authority and truthy admission before storage',async()=>{
 let calls=0;const noop=()=>{calls++;throw Error('Unexpected store access')};
 const options={enabled:true,publicEnabled:false,store:{run:noop,publish:noop},nativeStore:{get:noop,list:noop},
  verifyBrowserSession:async()=>null,admit:async()=>true};
 const app=createPublicGitApp(options);
 assert.equal((await app(new Request('https://studio.veyrost.com/public-repositories'))).status,503);
 const request=(origin='https://studio.veyrost.com')=>new Request('https://studio.veyrost.com/api/git-publication',{method:'POST',
  headers:{origin,'content-type':'application/json'},body:JSON.stringify({action:'list'})});
 assert.equal((await app(request('https://other.example.invalid'))).status,403);
 assert.equal((await app(request())).status,401);
 assert.equal((await createPublicGitApp({...options,admit:async()=>({allowed:true})})(request())).status,429);
 assert.equal(calls,0);
 for(const failure of [{get code(){throw Error('Throwing code getter')}},{code:Object.create(null)},Object.create({code:'toString'})]){
  const bad=async()=>{throw failure};
  const response=await createPublicGitApp({...options,admit:bad})(request());
  assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'UNAVAILABLE'});
  const git=createPublicNativeGitService({enabled:true,isolated:true,origin:'https://git.example.invalid',reader:{lookup:noop},admit:bad});
  assert.equal((await git(new Request('https://git.example.invalid/public/developer-one/public-test.git/info/refs?service=git-upload-pack'))).status,503);
 }
 assert.equal(calls,0);
});
test('actual Git anonymous advertisement is withheld after concurrent withdrawal and never accepts write credentials',async()=>{
 const value=await initialGitRepository(),current={...value,metadata:{...metadata,digest:createHash('sha256').update(value.bundle).digest('hex')},repositoryId:publication,revision:1};
 let reads=0;const reader={lookup:async()=>++reads===1?current:null};
 const origin='https://git.example.invalid',path='/public/developer-one/public-test.git/info/refs?service=git-upload-pack';
 const app=createPublicNativeGitService({enabled:true,isolated:true,origin,reader,admit:async()=>true});
 assert.equal((await app(new Request(origin+path))).status,409);
 for(const headers of [{cookie:'fixture=private'},{authorization:'Basic Zml4dHVyZQ=='},{origin:'https://studio.veyrost.com'}]){
  assert.equal((await app(new Request(origin+path,{headers}))).status,404);
 }
 assert.equal((await app(new Request(origin+'/public/developer-one/public-test.git/git-receive-pack',{method:'POST'}))).status,404);
 assert.equal((await app(new Request(origin+path+'&service=git-receive-pack'))).status,400);
 assert.equal(reads,2);
 let enter,release;
 const entered=new Promise(r=>{enter=r}),gate=new Promise(r=>{release=r});
 const stopped=createPublicNativeGitService({enabled:true,isolated:true,origin,reader:{lookup:async()=>{enter();await gate;return current}},admit:async()=>true});
 const pending=stopped(new Request(origin+path));await entered;assert.equal(stopped.activeRequests,1);
 stopped.stop();assert.equal((await stopped(new Request(origin+path))).status,503);
 release();assert.equal((await pending).status,503);assert.equal(stopped.activeRequests,0);assert.equal(stopped.pendingHostWork,0);
});
test('actual canonical workspace and verified raw bytes remain pinned across anonymous read',async()=>{
 const value=await initialGitRepository(),meta={...metadata,digest:createHash('sha256').update(value.bundle).digest('hex')};
 const current={...value,metadata:meta,repositoryId:publication,revision:1},reader={lookup:async()=>current};
 const request={reader,namespace:meta.namespace,slug:meta.slug,stillAllowed:()=>true,operation:'workspace'};
 const command={revision:1,ref:'refs/heads/main',oid:value.refs['refs/heads/main'],operation:'tree',path:'',offset:0};
 const tree=await publicGitReadAction({...request,data:command});assert.equal(tree.entries[0].path,'README.md');
 const raw=await publicGitReadAction({...request,data:{revision:1,ref:command.ref,oid:command.oid,operation:'raw',path:'README.md'}});
 const bytes=Buffer.from(await raw.arrayBuffer());assert.equal(raw.headers.get('x-veyrost-git-oid'),tree.entries[0].oid);
 assert.equal(raw.headers.get('content-length'),String(bytes.length));assert.equal(raw.headers.get('x-veyrost-content-sha256'),createHash('sha256').update(bytes).digest('hex'));
 assert.throws(()=>publicRawResponse({bytes,oid:'a'.repeat(40)}),{code:'INTEGRITY'});
 await assert.rejects(()=>publicGitReadAction({...request,data:{...command,repositoryId:id}}),{code:'INVALID_ARGUMENTS'});
 await assert.rejects(()=>publicGitReadAction({...request,data:{...command,revision:2}}),{code:'CONFLICT'});
 await assert.rejects(()=>publicGitReadAction({...request,data:{...command,path:'../private'}}),{code:'INVALID_ARGUMENTS'});
 let reads=0;
 await assert.rejects(()=>publicGitReadAction({...request,reader:{lookup:async()=>++reads===1?current:null},data:command}),{code:'CONFLICT'});
});
