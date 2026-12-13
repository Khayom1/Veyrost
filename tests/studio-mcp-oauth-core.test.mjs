import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createOAuthCore} from '../studio/mcp-oauth-core.mjs';
import {createPinnedTokenVerifier} from '../studio/mcp-token-verifier.mjs';
import {MCP_RESOURCE} from '../studio/mcp-connector.mjs';
const issuer='https://auth.example.test/mcp-oauth',clientId='fixture-client',redirect='https://client.example.test/callback',ownerId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222',sessionId='33333333-3333-4333-8333-333333333333';
const verifier='A'.repeat(43),challenge=Buffer.from(await webcrypto.subtle.digest('SHA-256',Buffer.from(verifier))).toString('base64url');
async function fixture(){
 let now=1800000000000,revoked=false,state={requests:{},grants:{},codes:{}},tail=Promise.resolve();
 const reviewer={ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,authenticatedAt:now,expiresAt:now+1800000};
 const store={transaction:fn=>{const next=tail.then(async()=>{const draft=structuredClone(state);const tx={
  insertAuthorizationRequest:r=>{draft.requests[r.id]=structuredClone(r)},
  lockAuthorizationRequest:id=>structuredClone(draft.requests[id]??null),
  bindAuthorizationRequest:(id,r)=>{const a=draft.requests[id];if(!a||a.reviewOwnerId&& (a.reviewOwnerId!==r.ownerId||a.reviewSessionId!==r.sessionId))return false;a.reviewOwnerId=r.ownerId;a.reviewSessionId=r.sessionId;return true},
  listOwnerProjects:o=>o===ownerId?[{projectId,name:'Fixture',revision:1}]:[],
  consumeAuthorizationRequest:id=>{if(!draft.requests[id])return false;delete draft.requests[id];return true},
  lockOwnerSession:r=>revoked?null:{...r},
  lockOwnerProject:(o,p)=>o===ownerId&&p===projectId,
  insertGrant:g=>{draft.grants[g.grantId]=structuredClone(g)},
  insertCode:c=>{draft.codes[c.codeHash]=structuredClone(c)},
  lockCode:h=>structuredClone(draft.codes[h]??null),
  lockExchangeGrant:e=>revoked?null:structuredClone(draft.grants[e.grantId]??null),
  consumeCode:h=>{if(!draft.codes[h])return false;delete draft.codes[h];return true}
 };const result=await fn(tx);state=draft;return result});tail=next.catch(()=>{});return next}};
 const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),privateJwk=await webcrypto.subtle.exportKey('jwk',pair.privateKey),signingKey=await webcrypto.subtle.importKey('jwk',privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const publicJwk={...await webcrypto.subtle.exportKey('jwk',pair.publicKey),alg:'ES256',use:'sig',kid:'fixture'};
 const core=await createOAuthCore({issuer,clients:[{clientId,redirectUris:[redirect]}],publicJwk,signingKey,store,verifyOwnerSession:async t=>t==='owner'?reviewer:t==='second-session'?{...reviewer,sessionId:projectId}:null,clock:()=>now});
 const verify=await createPinnedTokenVerifier({issuer,clients:[clientId],publicKeys:[publicJwk],clock:()=>now});
 const req={response_type:'code',client_id:clientId,redirect_uri:redirect,resource:MCP_RESOURCE,scope:'studio:project:read studio:project:propose',state:'opaque-state',code_challenge:challenge,code_challenge_method:'S256'};
 const exchange=code=>({grant_type:'authorization_code',client_id:clientId,redirect_uri:redirect,resource:MCP_RESOURCE,code,code_verifier:verifier});
 return {core,req,exchange,verify,snapshot:()=>structuredClone(state),advance:n=>now+=n,revoke:()=>revoked=true};
}
test('exact client, redirect, resource, scope and S256 are required; metadata is truthful',async()=>{
 const x=await fixture();
 assert.deepEqual(x.core.metadata().code_challenge_methods_supported,['S256']);assert.equal(x.core.jwks().keys[0].kid,'fixture');assert.ok(!Object.hasOwn(x.core.jwks().keys[0],'d'));
 for(const patch of [{redirect_uri:redirect+'/'},{client_id:'other'},{resource:'https://other.test/mcp'},{scope:'admin'},{scope:'studio:project:read studio:project:read'},{state:''},{code_challenge_method:'plain'},{code_challenge:'short'},{response_type:'token'},{unexpected:true}])assert.equal((await x.core.begin({...x.req,...patch})).error,'invalid_request');
 assert.equal(Object.keys(x.snapshot().requests).length,0);
});
test('explicit owner consent, exact project, signed access token and one-time code exchange',async()=>{
 const x=await fixture(),start=await x.core.begin(x.req);assert.equal(start.ok,true);
 assert.equal((await x.core.inspect('foreign',start.requestId)).error,'access_denied');
 assert.equal((await x.core.decide('owner',{requestId:start.requestId,projectId,decision:'approve'})).error,'access_denied');
 const review=await x.core.inspect('owner',start.requestId);assert.equal(review.clientId,clientId);assert.equal(review.scopes.length,2);assert.deepEqual(review.projects,[{projectId,name:'Fixture',revision:1}]);
 assert.equal((await x.core.inspect('second-session',start.requestId)).error,'access_denied');assert.equal((await x.core.decide('second-session',{requestId:start.requestId,projectId,decision:'approve'})).error,'access_denied');
 assert.equal((await x.core.decide('owner',{requestId:start.requestId,projectId:ownerId,decision:'approve'})).error,'access_denied');
 const decided=await x.core.decide('owner',{requestId:start.requestId,projectId,decision:'approve'});assert.equal(decided.ok,true);
 const url=new URL(decided.redirect),code=url.searchParams.get('code');assert.equal(url.origin,'https://client.example.test');assert.equal(url.searchParams.get('state'),'opaque-state');assert.equal(url.searchParams.get('iss'),issuer);assert.equal(Object.keys(x.snapshot().codes).length,1);
 assert.ok(!JSON.stringify(x.snapshot()).includes(code));
 assert.equal((await x.core.decide('owner',{requestId:start.requestId,projectId,decision:'approve'})).error,'access_denied');
 assert.equal((await x.core.exchange({...x.exchange(code),code_verifier:'B'.repeat(43)})).error,'invalid_grant');
 const outcomes=await Promise.all([x.core.exchange(x.exchange(code)),x.core.exchange(x.exchange(code))]);
 assert.equal(outcomes.filter(r=>r.ok).length,1);const token=outcomes.find(r=>r.ok);
 assert.equal(token.token_type,'Bearer');assert.equal(token.expires_in,600);assert.ok(!Object.hasOwn(token,'refresh_token'));
 const claims=await x.verify(token.access_token,{issuer,audience:MCP_RESOURCE});assert.equal(claims.sub,ownerId);assert.equal(claims.client_id,clientId);assert.equal(claims.studio_grant_id,Object.keys(x.snapshot().grants)[0]);assert.equal(claims.aal,'aal2');assert.equal(claims.aud,MCP_RESOURCE);
});
test('denial, revoked session, expired code and expired consent cannot authorize',async()=>{
 const x=await fixture(),a=await x.core.begin(x.req);
 await x.core.inspect('owner',a.requestId);
 const deny=await x.core.decide('owner',{requestId:a.requestId,projectId:null,decision:'deny'});assert.equal(new URL(deny.redirect).searchParams.get('error'),'access_denied');assert.equal(Object.keys(x.snapshot().grants).length,0);
 const y=await fixture(),b=await y.core.begin(y.req);y.revoke();assert.equal((await y.core.decide('owner',{requestId:b.requestId,projectId,decision:'approve'})).error,'access_denied');
 const z=await fixture(),c=await z.core.begin(z.req);await z.core.inspect('owner',c.requestId);const d=await z.core.decide('owner',{requestId:c.requestId,projectId,decision:'approve'}),code=new URL(d.redirect).searchParams.get('code');z.advance(120001);assert.equal((await z.core.exchange(z.exchange(code))).error,'invalid_grant');
 const w=await fixture(),e=await w.core.begin(w.req);await w.core.inspect('owner',e.requestId);w.advance(600001);assert.equal((await w.core.decide('owner',{requestId:e.requestId,projectId,decision:'approve'})).error,'access_denied');
});
