import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {productSessionStore} from '../hosting/account-product-client.mjs';
import {studioGateway,createStudioBackend} from '../studio/account-gateway.mjs';
import {createGitGrants} from '../studio/git-grants.mjs';
import {createGitReader} from '../studio/git-read-service.mjs';
import {cloudGitRepositoryExport} from '../studio/cloud-repository-git-export.mjs';

const uuid=()=>crypto.randomUUID();
const origin='https://studio.veyrost.com',issuer='https://account.example.invalid/auth/v1';
const git='https://git.example.invalid';
function identity(){
 return {ownerId:uuid(),sessionId:uuid(),aal:'aal2',anonymous:false,revoked:false,mfaAt:Date.now()-1000,expiresAt:Date.now()+400000};
}

test('Git grants require fresh MFA, isolate repositories and cancel pending issuance',async()=>{
 for(const host of ['account.veyrost.com','www.veyrost.com','studio.veyrost.com','veyrost.com.'])
  assert.throws(()=>createGitGrants('https://'+host));
 const {control,authorize}=createGitGrants(git);
 const a=identity(),b=identity(),repo=uuid();
 for(const change of [{aal:'aal1'},{mfaAt:Date.now()-300000},{revoked:true},{expiresAt:0},{sessionId:undefined}])
  await assert.rejects(control.issue({...a,...change},repo));
 const other=await control.issue(b,repo);
 const first=await control.issue(a,repo);
 assert.equal(first.expiresAt,a.mfaAt+300000);
 const next=await control.issue(a,repo);
 assert.equal(await authorize(first.secret),null);
 const pending=control.issue(a,repo);
 control.revoke(a.ownerId,repo);
 await assert.rejects(pending,/revoked/);
 assert.equal(await authorize(next.secret),null);
 assert.equal((await authorize(other.secret)).identity.ownerId,b.ownerId);
 assert.equal(await authorize(null),null);
});

test('Git withholds packed refs after session revocation or a concurrent revision change',async()=>{
 const {control,authorize}=createGitGrants(git);
 const repositoryId=uuid(),commit_id=uuid();
 const {secret}=await control.issue(identity(),repositoryId);
 const snapshot=cloudGitRepositoryExport([{commit_id,parent_id:null,message:'fixture',workspace:{files:[{path:'a.txt',source:'hello'}]}}],
  [{name:'main',head:commit_id}],[]);
 for(const [current,status] of [[{ok:false},401],[{ok:true,revision:2},409],[{ok:true,revision:1},200]]){
  const calls=[];
  const store={async execute(_,action){
   calls.push(action.action);
   if(calls.length===1)return {ok:true,revision:1};
   if(calls.length===2)return {ok:true,...snapshot};
   return current;
  }};
  const read=createGitReader({origin:git,store,isolated:true,admit:async()=>true,authorize});
  const result=await read(new Request(git+'/git/'+repositoryId+'.git/info/refs?service=git-upload-pack',{
   headers:{Authorization:'Basic '+btoa('studio:'+secret)}}));
  assert.deepEqual(calls,['get','export_repository','get']);
  assert.equal(result.status,status);
  if(status!==200)assert.equal(await result.text(),'');
 }
});

async function fixture(t,options={}){
 const db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 const storage={sql:{exec:(q,...a)=>db.prepare(q).all(...a)},transactionSync(fn){
  db.exec('BEGIN');
  try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}
 }};
 const grants=productSessionStore(storage);
 const clientId=uuid(),subject=uuid();
 let mfaAt=Date.now()-240000,expiresAt=mfaAt+300000;
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 let token,enrollments=0,providerOk=true;
 const settings={storage,issuer,clientId,requestIdentity:async()=>'fixture',rateLimit:{consume:async()=>true},
  account:{async fetch(){return providerOk?Response.json({subject,clientId,mfaAt,expiresAt}):new Response(null,{status:403})}},
  enroll:async()=>{enrollments++;return options.enrollment?options.enrollment(()=>{providerOk=false;}):true},
  transport:async url=>url.endsWith('/oauth/token')?Response.json({id_token:token}):Response.json({keys:[{...jwk,kid:'fixture'}]})};
 const gateway=studioGateway({...settings,...options});
 const newGateway=extra=>studioGateway({...settings,...extra});
 async function start(target=gateway){
  const started=await target.auth(new Request(origin+'/auth/start',{method:'POST',headers:{origin}}));
  const params=new URL(started.headers.get('location')).searchParams;
  const now=Math.floor(Date.now()/1000);
  const input=encode({alg:'ES256',kid:'fixture'})+'.'+encode({iss:issuer,aud:clientId,sub:subject,iat:now,exp:now+600,nonce:params.get('nonce')});
  token=input+'.'+Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(input))).toString('base64url');
  return ()=>new Request(origin+'/auth/callback?code=fixture&state='+params.get('state'),{
   headers:{cookie:started.headers.get('set-cookie').split(';')[0]}});
 }
 async function finish(target=gateway){return target.auth((await start(target))());}
 const privileges=()=>JSON.parse(db.prepare('SELECT permissions FROM product_grants WHERE subject=?').get(subject)?.permissions??'null');
 return {grants,gateway,subject,clientId,start,finish,db,newGateway,privileges,denyProvider:()=>{providerOk=false;},enrollments:()=>enrollments,
  freshMfa(){mfaAt=Date.now();expiresAt=mfaAt+300000;}};
}

test('Studio requires a repository entitlement before identity enrollment and caps the browser cookie at MFA expiry',async t=>{
 const f=await fixture(t);
 f.grants.grant(f.subject,['other']);
 assert.equal((await f.finish()).status,403);
 assert.equal(f.enrollments(),0);
 f.grants.grant(f.subject,['repository']);
 const result=await f.finish();
 assert.equal(result.status,303);
 const cookie=result.headers.getSetCookie()[0];
 const age=Number(/Max-Age=(\d+)/.exec(cookie)[1]);
 assert.ok(age>0&&age<=60);
 assert.match(cookie,/Path=\/; Secure; HttpOnly; SameSite=Lax/);
 assert.doesNotMatch(cookie,/Domain=/i);
 const session=await f.gateway.verifyBrowserSession(cookie.split(';')[0]);
 assert.equal(session.ownerId,f.subject);
 const connection={query:async()=>({rows:[{bound:true}]})};
 assert.equal(await f.gateway.verifyLiveSession(connection,session),true);
 f.db.prepare('UPDATE product_grants SET permissions=? WHERE subject=?').run('["other"]',f.subject);
 assert.equal(await f.gateway.verifyLiveSession(connection,session),false);
 assert.equal(await f.gateway.verifyBrowserSession(cookie.split(';')[0]),null);
});

test('Revocation during live verification prevents admission',async t=>{
 const f=await fixture(t);
 f.grants.grant(f.subject,['repository']);
 const result=await f.finish();
 const identity=await f.gateway.verifyBrowserSession(result.headers.getSetCookie()[0].split(';')[0]);
 const connection={query:async()=>{f.grants.revoke(f.subject);return {rows:[{bound:true}]}}};
 assert.equal(await f.gateway.verifyLiveSession(connection,identity),false);
});

test('Fresh Account can create only an explicitly eligible, permission-bound workspace lease',async t=>{
 const eligibility=[];
 const f=await fixture(t,{admissionScope:'workspace',workspaceEligibility:async x=>{eligibility.push(x);return true;}});
 assert.equal(f.privileges(),null);
 const response=await f.finish();
 assert.equal(response.status,303);
 assert.equal(f.gateway.admissionScope,'workspace');
 assert.equal(f.enrollments(),1);assert.deepEqual(f.privileges(),['workspace']);
 for(const x of eligibility){assert.deepEqual(x,{issuer,clientId:f.clientId,subject:f.subject});assert.ok(Object.isFrozen(x));}
 const sessionCookie=response.headers.getSetCookie()[0].split(';')[0];
 const session=await f.gateway.verifyBrowserSession(sessionCookie);
 assert.equal(session.ownerId,f.subject);
 const scopedRow=f.db.prepare('SELECT record FROM product_sessions').get();
 assert.equal(JSON.parse(scopedRow.record).admissionScope,'workspace');
 const repository=f.newGateway({});
 const usage=()=>f.db.prepare('SELECT used FROM product_grants').get().used;
 const prior=usage();
 assert.equal(await repository.verifyBrowserSession(sessionCookie),null);
 assert.equal(usage(),prior,'Cross-scope request consumes no quota');
 assert.equal((await repository.auth(new Request(origin+'/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:sessionCookie}}))).status,401);
 assert.ok(await f.gateway.verifyBrowserSession(sessionCookie),'Cross-scope logout cannot revoke');
 const conn={query:async()=>({rows:[{bound:true}]})};
 assert.equal(await repository.verifyLiveSession(conn,session),false);
 assert.equal(await f.gateway.verifyLiveSession(conn,session),true);
 assert.equal((await repository.auth((await f.start())())).status,401,'Workspace flow cannot finish in repository scope');
 assert.equal(f.enrollments(),1);
 assert.deepEqual(f.privileges(),['workspace']);
 assert.throws(()=>f.newGateway({admissionScope:'workspace'}),/Missing admission controls/);
 assert.throws(()=>f.newGateway({workspaceEligibility:async()=>true}),/Missing admission controls/);
 assert.throws(()=>f.newGateway({admissionScope:'admin',workspaceEligibility:async()=>true}),/Missing admission controls/);
 assert.throws(()=>createStudioBackend({pool:{},identityPool:{},admissionScope:'workspace'}),/Repository authority required/);
});

test('Workspace auto-enrollment fails closed and cannot replace a deliberate app grant',async t=>{
 let response=false;
 const f=await fixture(t,{admissionScope:'workspace',async workspaceEligibility(){
  if(response instanceof Error)throw response;
  return response;
 }});
 for(const outcome of [false,'true',undefined,new Error('policy unavailable')]){
  response=outcome;assert.equal((await f.finish()).status,403);
 }
 assert.equal(f.enrollments(),0);assert.equal(f.privileges(),null);
 response=true;
 for(const permissions of [[],['repository']]){
  f.grants.grant(f.subject,permissions);
  assert.equal((await f.finish()).status,403);
  assert.deepEqual(f.privileges(),permissions);
 }
 assert.equal(f.enrollments(),0);
 f.grants.revoke(f.subject);f.denyProvider();
 assert.equal((await f.finish()).status,403);
 assert.equal(f.privileges(),null);
});

test('Workspace eligibility and private Account revocation remain live for each narrow session',async t=>{
 let eligible=true;
 const f=await fixture(t,{admissionScope:'workspace',workspaceEligibility:async()=>eligible});
 f.grants.grant(f.subject,['workspace','repository']);
 const a=(await f.finish()).headers.getSetCookie()[0].split(';')[0];
 const repository=f.newGateway({});
 const b=(await f.finish(repository)).headers.getSetCookie()[0].split(';')[0];
 assert.equal(await f.gateway.verifyBrowserSession(b),null);
 assert.equal(await repository.verifyBrowserSession(a),null);
 const identity=await f.gateway.verifyBrowserSession(a);
 const conn={query:async()=>({rows:[{bound:true}]})};
 assert.ok(identity);assert.equal(await f.gateway.verifyLiveSession(conn,identity),true);
 eligible=false;
 assert.equal(await f.gateway.verifyBrowserSession(a),null);
 assert.equal(await f.gateway.verifyLiveSession(conn,identity),false);
 assert.ok(await repository.verifyBrowserSession(b),'Do not remove preapproved repository access');
 eligible=true;
 assert.equal((await f.gateway.revocation.fetch(new Request('https://internal/revoke',{method:'POST',
  body:JSON.stringify({subject:f.subject,clientId:f.clientId})}))).status,204);
 assert.equal(await f.gateway.verifyBrowserSession(a),null);
 assert.equal(await repository.verifyBrowserSession(b),null);
 assert.equal(f.privileges(),null);
});

test('Revocation is immediate locally even when an eligible callback still sees the old provider grant',async t=>{
 let inPolicy,release,paused=true;
 const blocked=new Promise(r=>{release=r;});
 const entered=new Promise(r=>{inPolicy=r;});
 const f=await fixture(t,{admissionScope:'workspace',async workspaceEligibility(){
  if(paused){paused=false;inPolicy();await blocked;}
  return true;
 }});
 const callback=(await f.start())();
 const pending=f.gateway.auth(callback);
 await entered;
 try{
  assert.equal((await f.gateway.revocation.fetch(new Request('https://internal/revoke',{method:'POST',
   body:JSON.stringify({subject:f.subject,clientId:f.clientId})}))).status,204);
 }finally{release();}
 const result=await pending;
 assert.equal(result.status,403);assert.equal(f.enrollments(),0);assert.equal(f.privileges(),null);
 assert.ok(!result.headers.getSetCookie().some(c=>c.startsWith('__Host-studio-session=')));
 assert.equal((await f.finish()).status,403,'Even a later callback with the same old MFA cannot restart access');
 const revoked=f.db.prepare('SELECT revoked FROM studio_workspace_revocations').get().revoked;
 while(Date.now()<=revoked)await new Promise(r=>setTimeout(r,2));
 f.freshMfa();
 assert.equal((await f.finish()).status,303,'New eligible consent and MFA after explicit revocation can create a fresh workspace session');
 assert.deepEqual(f.privileges(),['workspace']);
});

test('Provider revoked between staged workspace enrollment and activation cannot issue a cookie',async t=>{
 const f=await fixture(t,{admissionScope:'workspace',workspaceEligibility:async()=>true,
  enrollment(denyProvider){denyProvider();return true;}});
 const result=await f.finish();
 assert.equal(result.status,403);assert.equal(f.enrollments(),1);
 assert.equal(f.db.prepare('SELECT count(*) n FROM product_sessions').get().n,0);
 assert.ok(!result.headers.getSetCookie().some(c=>c.startsWith('__Host-studio-session=')));
 assert.deepEqual(f.privileges(),['workspace'],'Only the narrow entitlement may be durable');
});

test('Only one concurrent review submission can consume a grant and its pinned revision',async()=>{
 const {createReviewPush}=await import('../studio/git-review-push.mjs');
 const repositoryId=uuid(),parent=uuid(),session=identity();
 const submissions=[];
 const store={async execute(user,action){
  assert.equal(user.ownerId,session.ownerId);
  if(action.action==='get')return {ok:true,refs:[{name:'review',protected:false,head:parent}],revision:7};
  if(action.action==='snapshot')return {ok:true,workspace:{name:'Docs',active:'a',files:[{path:'a',source:'initial'}]}};
  submissions.push(action);
  return {ok:true};
 }};
 const service=createReviewPush({origin:git,isolated:true,admit:async()=>true,store});
 const issue=async()=>(await service.issue(session,repositoryId,'review')).secret;
 const send=(token,patch={},headers={})=>service.receive(new Request(git+'/review-push',{method:'POST',
  headers:{authorization:'Bearer '+token,'content-type':'application/json',...headers},
  body:JSON.stringify({name:'review',message:'Change',repositoryId,parent,files:[{path:'a',source:'new'}],...patch})}));
 const secret=await issue();
 assert.equal((await send(secret,{}, {origin})).status,404);
 assert.equal((await send(secret,{}, {cookie:'fixture=true'})).status,404);
 const results=await Promise.all([send(secret),send(secret),send(secret)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[204,401,401]);
 assert.equal(submissions.length,1);
 assert.equal(submissions[0].expectedRevision,7);
 assert.equal(submissions[0].expectedHead,parent);
 for(const patch of [{parent:uuid()},{name:'main'},{repositoryId:uuid()},{expectedRevision:8},{files:[]},
  {files:[{path:'.env',source:'private'}]},{files:[{path:'a.key',source:'blocked'}]},
  {files:[{path:'folder/a',source:'1'},{path:'Folder/b',source:'2'}]}]){
  const grant=await issue();
  assert.ok([400,403].includes((await send(grant,patch)).status));
  assert.equal((await send(grant)).status,401);
 }
 assert.equal(submissions.length,1);
});
