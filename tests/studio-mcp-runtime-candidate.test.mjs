import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {createStudioMcpRuntime,createOwnerReviewHttp} from '../studio/mcp-runtime-candidate.mjs';
import {createReferenceReviewStore} from '../studio/mcp-review-reference-store.mjs';
import {MCP_RESOURCE} from '../studio/mcp-connector.mjs';
const issuer='https://auth.example.test',base='https://studio.veyrost.com',ownerId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222',sessionId='33333333-3333-4333-8333-333333333333',grantId='44444444-4444-4444-8444-444444444444';
const scopes=['studio:project:read','studio:project:propose'];
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function signedFixture(){
 const now=Date.now(),key=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk={...await webcrypto.subtle.exportKey('jwk',key.publicKey),kid:'fixture',alg:'ES256',use:'sig'};
 const identity={ownerId,projectId,sessionId,grantId,clientId:'fixture-client',scopes,expiresAt:now+600000};
 const reviewer={ownerId,sessionId,aal:'aal2',anonymous:false,revoked:false,authenticatedAt:now,expiresAt:now+600000};
 const claims={iss:issuer,aud:MCP_RESOURCE,sub:ownerId,session_id:sessionId,studio_grant_id:grantId,client_id:identity.clientId,jti:'fixture-token',aal:'aal2',is_anonymous:false,iat:Math.floor(now/1000),exp:Math.floor(now/1000)+600,scope:scopes.join(' ')};
 const raw=encode({alg:'ES256',typ:'at+jwt',kid:jwk.kid})+'.'+encode(claims),sig=await webcrypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,Buffer.from(raw));
 const token=raw+'.'+Buffer.from(sig).toString('base64url');
 const reference=createReferenceReviewStore({projects:[{ownerId,projectId,name:'Fixture',revision:1,files:[{path:'a.txt',source:'original'}]}],consents:[{...identity,revoked:false}],sessions:[reviewer]});
 const snapshot=s=>({consent:s.consents[0],session:s.sessions[0],project:{ownerId,projectId,deleted:false},tokenRevoked:false});
 const grantStore={authorizationSnapshot:async()=>snapshot(reference.snapshot()),readAuthorizedProject:async()=>{const s=reference.snapshot();return {authorization:snapshot(s),project:s.projects[0]}}};
 return {token,reference,config:{enabled:true,issuer,clients:[identity.clientId],publicKeys:[jwk],grantStore,rateLimit:{consume:async()=>true},requestIdentity:async()=>"fixture-ingress",reviewStore:reference,verifyOwnerSession:async t=>t==='fixture-owner'?reviewer:null}};
}
const rpc=(method,params={},token)=>new Request(MCP_RESOURCE,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
const owner=(path,args,token='fixture-owner',origin=base)=>new Request(base+path,{method:'POST',headers:{origin,'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(args)});
const result=async(r,request)=>(await(await r.mcp(request)).json()).result;
test('real WebCrypto, HTTP transport, scoped MCP submission and separately authenticated owner approval',async()=>{
 const {token,reference,config}=await signedFixture(),r=await createStudioMcpRuntime({...config,allowProposals:true});
 assert.equal((await result(r,rpc('tools/list'))).tools.length,8);
 assert.equal((await result(r,rpc('tools/call',{name:'get_project',arguments:{}},'invalid'))).isError,true);
 assert.equal((await result(r,rpc('tools/call',{name:'read_file',arguments:{path:'a.txt',start_line:1,end_line:1}},token))).structuredContent.source,'original');
 const submit=await result(r,rpc('tools/call',{name:'submit_project_changes',arguments:{expected_revision:1,changes:[{path:'a.txt',operation:'replace',source:'updated'}]}},token));
 assert.equal(submit.isError,false);const p=submit.structuredContent;
 assert.equal(p.state,'pending');assert.equal(reference.snapshot().projects[0].revision,1);
 const input={proposalId:p.proposalId,projectId};
 assert.equal((await r.ownerReview(owner('/api/mcp-review',input,token))).status,403);
 assert.equal((await r.ownerReview(owner('/api/mcp-review',input,'fixture-owner','https://foreign.test'))).status,403);
 const review=await(await r.ownerReview(owner('/api/mcp-review',input))).json();
 assert.equal(review.changes[0].before,'original');assert.equal(review.changes[0].after,'updated');
 const approve={...input,decision:'approve',reviewedDigest:review.digest};
 assert.equal((await(await r.ownerReview(owner('/api/mcp-review/decision',approve))).json()).revision,2);
 assert.equal((await r.ownerReview(owner('/api/mcp-review/decision',approve))).status,409);
 assert.equal(reference.snapshot().projects[0].files[0].source,'updated');
 await reference.testRevoke(grantId);
 assert.equal((await result(r,rpc('tools/call',{name:'get_project',arguments:{}},token))).isError,true);
});
test('disabled runtime and opt-in mutation boundary fail closed',async()=>{
 const disabled=await createStudioMcpRuntime();assert.equal((await disabled.mcp(rpc('tools/list'))).status,503);
 const {config}=await signedFixture(),r=await createStudioMcpRuntime(config);
 assert.equal((await result(r,rpc('tools/list'))).tools.length,6);
 assert.equal((await r.ownerReview(owner('/api/mcp-review',{}))).status,503);
 await assert.rejects(()=>createStudioMcpRuntime({...config,grantStore:null}));
 await assert.rejects(()=>createStudioMcpRuntime({...config,allowProposals:true,reviewStore:null}));
});
test('owner HTTP rejects missing origin, unauthorized shape, oversized body and cross-site requests before review',async()=>{
 let calls=0;const service={review:async()=>{calls++;return {ok:true}},decide:async()=>{calls++;return {ok:true}}},http=createOwnerReviewHttp(service);
 const mk=(headers,body='{}')=>new Request(base+'/api/mcp-review',{method:'POST',headers,body});
 assert.equal((await http(mk({'content-type':'application/json',authorization:'Bearer x'}))).status,403);
 assert.equal((await http(mk({origin:base,'content-type':'application/json'}))).status,401);
 assert.equal((await http(mk({origin:base,'content-type':'application/json',authorization:'Bearer x','sec-fetch-site':'cross-site'}))).status,403);
 assert.equal((await http(mk({origin:base,'content-type':'application/json',authorization:'Bearer x'},'x'.repeat(4097)))).status,400);
 assert.equal(calls,0);
});


test('composed runtime requires shared admission and applies it before broker/reviewer access',async()=>{
 const {config,token,reference}=await signedFixture();
 await assert.rejects(()=>createStudioMcpRuntime({...config,rateLimit:undefined}),/admission required/);
 await assert.rejects(()=>createStudioMcpRuntime({...config,requestIdentity:undefined}),/admission required/);
 let mode='deny',calls=[],reads=0,ownerReads=0;
 const grantStore={...config.grantStore,authorizationSnapshot:async(...args)=>{reads++;return config.grantStore.authorizationSnapshot(...args)}};
 const verifyOwnerSession=async(...args)=>{ownerReads++;return config.verifyOwnerSession(...args)};
 const r=await createStudioMcpRuntime({...config,allowProposals:true,grantStore,verifyOwnerSession,rateLimit:{consume:async value=>{calls.push(value);if(mode==='error')throw Error('fixture');return mode==='allow'}}});
 const read=()=>rpc('tools/call',{name:'get_project',arguments:{}},token);
 assert.equal((await r.mcp(read())).status,429);
 assert.equal((await r.ownerReview(owner('/api/mcp-review',{}))).status,429);
 assert.equal(reads,0);assert.equal(ownerReads,0);assert.equal(reference.snapshot().projects[0].revision,1);
 mode='error';assert.equal((await r.mcp(read())).status,503);assert.equal(reads,0);
 mode='allow';assert.equal((await result(r,read())).isError,false);assert.ok(reads>0);
 assert.deepEqual(calls.map(x=>x.bucket),['/mcp','/api/mcp-review','/mcp','/mcp']);
 const before=calls.length;assert.equal((await r.mcp(owner('/api/mcp-review',{}))).status,403);
 assert.equal((await r.ownerReview(rpc('tools/list'))).status,403);assert.equal(calls.length,before);
 const noIdentity=await createStudioMcpRuntime({...config,requestIdentity:async()=>null});assert.equal((await noIdentity.mcp(read())).status,503);
});
