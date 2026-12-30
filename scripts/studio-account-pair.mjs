// Shared by the disposable Auth test and standalone PostgreSQL acceptance.
// No hosted provider, production credential or public listener.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {productSessionStore} from '../hosting/account-product-client.mjs';
import {studioGateway,identityWriter} from '../studio/account-gateway.mjs';
import {createCloudRepositoryStore} from '../studio/cloud-repository-store.mjs';
import {createRepositoryApp} from '../studio/repository-app.mjs';
import {createReviewPush,reviewGrantEndpoint} from '../studio/git-review-push.mjs';
import {gitReadSmoke} from './studio-git-read-smoke.mjs';

export async function studioPair({issuer,clientId,account,transport,owners,approve,revoke,pool,writer,fixtureIssuer=issuer,repositoryLogin='studio_repo_runtime_test',identityLogin='studio_identity_login_test'}){
 const db=new DatabaseSync(':memory:');
 const storage={sql:{exec:(q,...args)=>db.prepare(q).all(...args)},transactionSync(fn){
  db.exec('BEGIN');
  try{const value=fn();db.exec('COMMIT');return value}
  catch(e){db.exec('ROLLBACK');throw e}
 }};
 try{
  const origin='https://studio.veyrost.com';
  const requestIdentity=async()=>'fixture',rateLimit={consume:async()=>true};
  const entitlement=productSessionStore(storage);
  assert.equal(owners.length,2);
  assert.notEqual(owners[0],owners[1]);
  for(const owner of owners)entitlement.grant(owner,['repository']);
  const gateway=studioGateway({issuer,clientId,account,storage,transport,local:true,requestIdentity,rateLimit,
   enroll:(verified,subject)=>verified===issuer&&identityWriter(writer,identityLogin)(fixtureIssuer,subject)});
  const {auth,verifyBrowserSession,verifyLiveSession}=gateway;
  const makeStore=gitGrants=>createCloudRepositoryStore({pool,login:repositoryLogin,gitGrants,verifyLiveSession});
  const store=makeStore();
  const repo=createRepositoryApp({enabled:true,requestIdentity,rateLimit,store,verifyBrowserSession});
  const cookies=[],identities=[];
  const gitOrigin='https://git.example.invalid';
  const broker=createReviewPush({origin:gitOrigin,store,admit:async()=>true,isolated:true});
  const grants=reviewGrantEndpoint({verifyBrowserSession,broker,admit:async()=>true});
  let latePush;
  for(const owner of owners){
   const start=await auth(new Request(origin+'/auth/start',{method:'POST',headers:{Origin:origin}}));
   assert.equal(start.status,303,'Start PKCE');
   const tx=start.headers.get('set-cookie').split(';')[0];
   const url=await approve(start.headers.get('location'),owner);
   const finish=cookie=>auth(new Request(url,{headers:{cookie}}));
   assert.equal((await finish('')).status,401);
   const linked=await finish(tx);
   assert.equal(linked.status,303,'Verified Studio callback');
   assert.ok(linked.headers.get('location')===origin+'/repositories');
   assert.equal((await finish(tx)).status,401,'Callback replay');
   const session=linked.headers.getSetCookie()[0];
   assert.ok(session.startsWith('__Host-studio-session=')&&session.includes('HttpOnly')&&!session.includes('Domain='));
   const cookie=session.split(';')[0],identity=await verifyBrowserSession(cookie);
   assert.ok(identity&&identity.ownerId===owner);
   assert.ok(!await verifyBrowserSession(cookie+'; '+cookie));
   cookies.push(cookie);identities.push(identity);
  }
  const call=async(i,action)=>{
   const response=await repo(new Request(origin+'/api/cloud-repository',{method:'POST',
    headers:{origin,cookie:cookies[i],'content-type':'application/json'},body:JSON.stringify(action)}));
   return {status:response.status,...await response.json()};
  };
  const workspace=source=>({name:'Site',files:[{path:'public/index.html',source}],active:'public/index.html'});
  for(const i of [1,0]){
   const ok=async action=>{
    const result=await call(i,action);
    assert.equal(result.status,200,action.action+' '+result.code);
    return result;
   };
   const {repositoryId,head}=await ok({action:'create',name:'Site',workspace:workspace('First')});
   assert.equal((await call(1-i,{action:'get',repositoryId})).status,404);
   const branch={action:'branch',repositoryId,expectedRevision:1,name:'feature',startCommit:head};
   assert.ok([403,404].includes((await call(1-i,branch)).status),'Deny unrelated write');
   await ok(branch);
   const next=await ok({action:'commit',repositoryId,expectedRevision:2,name:'feature',expectedHead:head,workspace:workspace('Second'),message:'Edit'});
   if(i===0){
    const requested=await grants(new Request(origin+'/api/review-grant',{method:'POST',
     headers:{origin,cookie:cookies[i],'content-type':'application/json'},
     body:JSON.stringify({action:'issue',repositoryId,name:'feature'})}));
    assert.equal(requested.status,200);
    const {secret}=await requested.json();
    latePush=()=>broker.receive(new Request(gitOrigin+'/review-push',{method:'POST',
      headers:{authorization:'Bearer '+secret,'content-type':'application/json'},
      body:JSON.stringify({repositoryId,name:'feature',parent:next.head,message:'Late',files:[{path:'a.txt',source:'late'}]})}));
   }
   await gitReadSmoke(makeStore,identities[i],repositoryId,async()=>{
    const pull=await ok({action:'open_pull',repositoryId,expectedRevision:3,source:'feature',target:'main',sourceHead:next.head,targetHead:head,title:'Review'});
    await ok({action:'decide_pull',repositoryId,expectedRevision:4,pullId:pull.pullId,sourceHead:next.head,targetHead:head,approve:true});
   },i===0?()=>revoke(gateway.revocation,owners[0]):undefined);
  }
  assert.equal((await latePush()).status,403,'Account revocation blocks an outstanding Git write grant');
  assert.equal((await call(0,{action:'list'})).status,401);
  assert.equal((await store.execute(identities[0],{action:'list'})).ok,false);
  assert.equal((await call(1,{action:'list'})).repositories.length,1);
  assert.equal((await auth(new Request(origin+'/auth/logout',{method:'POST',headers:{origin,cookie:cookies[1]}}))).status,204);
  assert.equal((await call(1,{action:'list'})).status,401);
  console.log('PASS two Studio owners, OIDC, one-use callback, restricted SQL, cross-owner denial, commit, TLS Git read/fetch denied on the same credential after Account revocation, and selective API revocation');
 }finally{db.close()}
}
