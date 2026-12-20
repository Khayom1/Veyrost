import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {validProjectAction,createProjectStore} from '../studio/project-store.mjs';
import {createProjectApp,createStudioProjectBackend} from '../studio/project-app.mjs';
const orgId=randomUUID(),projectId=randomUUID(),issueId=randomUUID();
const identity=()=>({ownerId:randomUUID(),sessionId:randomUUID(),mfaAt:Date.now(),expiresAt:Date.now()+60000,aal:'aal2',anonymous:false,revoked:false});
const issue=()=>({action:'create_issue',orgId,projectId,revision:1,title:'Actual issue',body:'Text\nwith literal <script>',status:'backlog',priority:'normal',assignee:null,milestoneId:null,labelIds:[]});
test('project input rejects claimed roles, coercion, unsupported links, invalid dates and unbounded data',()=>{
 const good=issue();assert.equal(validProjectAction(good),true);
 for(const value of [
  {...good,ownerId:randomUUID()},{...good,role:'owner'},{...good,orgId:[orgId]},
  {...good,action:['create_issue']},{...good,assignee:'foreign'},{...good,revision:1.5},
  {...good,labelIds:[randomUUID(),null]},{...good,labelIds:Array(9).fill(randomUUID())},
  {...good,body:'x'.repeat(4001)},{...good,body:'a\u0000b'},{...good,title:'\ud800'},
  {...good,status:'admin'},{...good,priority:'critical'},{...good,commit:'HEAD^{tree}'},
  {action:'milestone',orgId,projectId,revision:1,milestoneId:null,title:'x',dueOn:'2027-02-30',closed:false},
  {action:'board',orgId,projectId,after:129,query:'',status:''},
  {action:'settings',orgId,projectId,revision:1,name:'x',description:'',archived:'false'},
  {action:'edit_comment',orgId,projectId,revision:1,issueId,number:1,commentRevision:0,body:'x'},
  null,[],{}
 ])assert.equal(validProjectAction(value),false,JSON.stringify(value));
 const id=randomUUID();assert.equal(validProjectAction({...good,labelIds:[id,id]}),false);
});
test('private database is not touched for malformed, stale or cancelled sessions',async()=>{
 let connected=0;
 const store=createProjectStore({pool:{connect:async()=>{connected++;throw Error('unexpected')}},verifyLiveSession:async()=>true});
 await assert.rejects(()=>store.run(identity(),{...issue(),role:'owner'}),{code:'INVALID_ARGUMENTS'});
 await assert.rejects(()=>store.run({...identity(),revoked:true},issue()),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.run({...identity(),mfaAt:Date.now()-300001},issue()),{code:'ACCESS_DENIED'});
 await assert.rejects(()=>store.run(identity(),issue(),()=>false),{code:'ACCESS_DENIED'});
 assert.equal(connected,0);
});
test('project route requires configured admission, exact origin, private cookie and strict typed input',async()=>{
 const origin='https://studio.veyrost.com',who=identity();let calls=0,seen;
 const app=createProjectApp({enabled:true,store:{run:async(i,input)=>{calls++;seen={i,input};return {projects:[]}}},
  verifyBrowserSession:async cookie=>cookie==='__Host-studio-session=private'?who:null,admit:async()=>true});
 const req=(body,headers={},method='POST')=>new Request(origin+'/api/projects',{method,headers:{'content-type':'application/json',origin,cookie:'__Host-studio-session=private',...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 assert.equal((await app(req({action:'list',orgId}))).status,200);
 assert.equal(seen.i.ownerId,who.ownerId);assert.deepEqual(seen.input,{action:'list',orgId});
 for(const bad of [
  req({action:'list',orgId},{origin:'https://else.example'}),
  req({action:'list',orgId},{authorization:'Bearer not-accepted'}),
  req({action:'list',orgId},{'sec-fetch-site':'cross-site'}),
  req({action:'list',orgId},{cookie:''}),
  req({action:'list',orgId,role:'owner'}),
  req({action:'list',orgId},{'content-encoding':'gzip'}),
  req({action:'list',orgId},{'content-type':'text/plain'}),
  req({action:'list',orgId},{},'GET')
 ])assert.ok((await app(bad)).status>=400);
 assert.equal(calls,1);
 const response=await app(req({...issue(),body:'x'.repeat(40000)}));assert.ok(response.status>=400);
 assert.equal(calls,1);
 const shell=await app(new Request(origin+'/projects'));assert.equal(shell.status,200);
 assert.match(shell.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(shell.headers.get('cache-control'),/no-store/);
 assert.equal((await app(new Request(origin+'/projects?org='+orgId))).status,404);
 assert.equal((await createStudioProjectBackend().fetch(new Request(origin+'/projects'))).status,503);
 assert.throws(()=>createStudioProjectBackend({enabled:true}),/gateway/);
});
test('quota and provider admission failures never fall through to persistence',async()=>{
 const req=()=>new Request('https://studio.veyrost.com/api/projects',{method:'POST',headers:{origin:'https://studio.veyrost.com','content-type':'application/json'},body:JSON.stringify({action:'list',orgId})});
 let writes=0;const store={run:async()=>{writes++;return {}}};
 const limited=createProjectApp({enabled:true,store,verifyBrowserSession:async()=>identity(),admit:async()=>false});
 assert.equal((await limited(req())).status,429);
 const failed=createProjectApp({enabled:true,store,verifyBrowserSession:async()=>{throw Error('private secret')},admit:async()=>true});
 const response=await failed(req());assert.equal(response.status,503);assert.equal((await response.text()).includes('private secret'),false);
 assert.equal(writes,0);
});

test('stale draft actor assertion denies before any persistence, and never selects the actor',async()=>{
 const actor=identity(),other=identity(),seen=[];
 const origin='https://studio.veyrost.com';
 const app=createProjectApp({enabled:true,store:{run:async(i,value)=>{seen.push([i.ownerId,value]);return {}}},verifyBrowserSession:async()=>actor,admit:async()=>true});
 const req=value=>new Request(origin+'/api/projects',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(value)});
 for(const draftSubject of [other.ownerId,null,[actor.ownerId]]){
  const response=await app(req({...issue(),draftSubject}));
  assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'ACCESS_DENIED'});
 }
 assert.equal(seen.length,0);
 assert.equal((await app(req({...issue(),draftSubject:actor.ownerId}))).status,200);
 assert.deepEqual(seen,[[actor.ownerId,issue()]]);
 assert.equal((await app(req({action:'list',orgId,draftSubject:actor.ownerId}))).status,400);
});
