// Synthetic only: no hosted identity provider, credentials, or external HTTP.
// Exercise the real Studio OIDC verifier and restricted SQL/Git transport with
// ephemeral issuer keys and in-memory consent receipts. This is not OTP/MFA.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {studioPair} from './studio-account-pair.mjs';

export async function syntheticStudioPair({issuer,pool,writer,repositoryLogin,identityLogin}){
 assert.match(issuer,/^https:\/\/[^/]+\.invalid\/auth\/v1$/);
 const clientId=randomUUID(),owners=[randomUUID(),randomUUID()];
 const redirect='https://studio.veyrost.com/auth/callback';
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'fixture'};
 const pending=new Map(),approved=new Map();
 const hash=(value,encoding)=>createHash('sha256').update(value).digest(encoding);
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
 const transport=async(url,request)=>{
  if(url===issuer+'/.well-known/jwks.json')return Response.json({keys:[jwk]});
  assert.equal(url,issuer+'/oauth/token');
  assert.equal(request.method,'POST');
  assert.equal(request.body.get('client_id'),clientId);
  assert.equal(request.body.get('redirect_uri'),redirect);
  assert.equal(request.body.get('grant_type'),'authorization_code');
  const code=request.body.get('code'),entry=pending.get(code);
  assert.ok(entry,'One-use consent');
  assert.equal(hash(request.body.get('code_verifier'),'base64url'),entry.challenge);
  pending.delete(code);
  const iat=Math.floor(Date.now()/1000),mfaAt=Date.now()-1000,expiresAt=mfaAt+300000;
  approved.set(hash(code,'hex'),{subject:entry.subject,clientId,mfaAt,expiresAt});
  const token=encode({alg:'ES256',kid:jwk.kid})+'.'+encode({
   iss:issuer,aud:clientId,sub:entry.subject,nonce:entry.nonce,iat,exp:iat+300
  });
  const signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(token));
  return Response.json({id_token:token+'.'+Buffer.from(signature).toString('base64url')});
 };
 const account={async fetch(req){
  assert.equal(req.url,'https://internal/studio/verify');
  assert.equal(req.method,'POST');
  const {proof,subject,clientId:id}=await req.json(),entry=approved.get(proof);
  return entry?.subject===subject&&id===clientId?Response.json(entry):new Response(null,{status:403});
 }};
 async function approve(url,subject){
  const start=new URL(url),q=start.searchParams;
  assert.equal(start.origin+start.pathname,issuer+'/oauth/authorize');
  assert.equal(q.get('client_id'),clientId);assert.equal(q.get('redirect_uri'),redirect);
  assert.equal(q.get('code_challenge_method'),'S256');assert.equal(q.get('scope'),'openid');
  assert.ok(owners.includes(subject));
  const code=randomUUID();
  pending.set(code,{subject,nonce:q.get('nonce'),challenge:q.get('code_challenge')});
  return redirect+'?'+new URLSearchParams({code,state:q.get('state')});
 }
 async function revoke(service,subject){
  for(const [key,entry] of approved){if(entry.subject===subject)approved.delete(key)}
  const response=await service.fetch(new Request('https://internal/revoke',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId,subject})
  }));
  assert.equal(response.status,204);
 }
 await studioPair({issuer,clientId,account,transport,owners,approve,revoke,pool,writer,repositoryLogin,identityLogin});
}
