// Disposable native-launch test only. The actual gateway verifies signed OAuth tokens
// and calls the two-way private mTLS Account connector; no hosted provider is contacted.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {join} from 'node:path';
const origin='https://studio.veyrost.com',issuer='https://identity.example.invalid/auth/v1';
const sha=value=>createHash('sha256').update(value).digest('hex');
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const sleep=n=>new Promise(resolve=>setTimeout(resolve,n));
async function waitFor(fn,label,ms=2000){
 const until=Date.now()+ms;for(;;){if(await fn())return;if(Date.now()>=until)throw Error(label);await sleep(20);}
}
async function deadline(p,ms,msg){
 let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(msg)),ms);})]);}
 finally{clearTimeout(timer);}
}
export async function proveGracefulStudioWrite({dir,adapter,operatorModule,reg,db,at,health,start,clear,setAuthority}){
 assert.match(dir,/^\/tmp\/studio-node-deploy\.[A-Za-z0-9]{8}$/);assert.equal(reg.issuer,issuer);
 assert.equal((await db.query('show cluster_name')).rows[0].cluster_name,'studio-node-deploy-fixture');
 const subject=randomUUID(),code=randomBytes(32).toString('base64url'),proof=sha(code);
 const mfaAt=Date.now()-1000,expiresAt=mfaAt+180000,fixture=join(dir,'graceful-issuer.json');
 const gate=Promise.withResolvers(),entered=Promise.withResolvers();
 let armed=false,writeProofs=0;
 const authority={async fetch(request){
  assert.equal(request.url,'https://internal/studio/verify');
  const value=await request.json();
  if(value.clientId!==reg.clientId||value.subject!==subject||value.proof!==proof)return new Response(null,{status:403});
  if(armed&&++writeProofs===2){entered.resolve();await gate.promise;}
  return Response.json({clientId:reg.clientId,subject,mfaAt,expiresAt});
 }};
 // The off-repo fixture adapter talks only to an in-process reserved issuer. The
 // installed launcher/real Account connector are unchanged; this cannot make
 // arbitrary requests, synthesize another subject, or enable a public account.
 const original=await readFile(adapter,'utf8');
 await writeFile(adapter,`import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createStudioAuthorityBridge as existing} from ${JSON.stringify(operatorModule)};
export async function createStudioAuthorityBridge(reg){
 if(reg.issuer!==${JSON.stringify(issuer)}||reg.clientId!==${JSON.stringify(reg.clientId)})throw Error('Disposable reserved issuer only');
 globalThis.fetch=async (url,opts)=>{
  const f=JSON.parse(await readFile(${JSON.stringify(fixture)},'utf8'));
  if(url===reg.issuer+'/.well-known/jwks.json'&&(!opts.method||opts.method==='GET'))return Response.json({keys:[f.jwk]});
  if(url!==reg.issuer+'/oauth/token'||opts.method!=='POST')throw Error('Non-fixture provider request refused');
  const p=new URLSearchParams(opts.body),verifier=p.get('code_verifier')||'';
  if(p.get('client_id')!==reg.clientId||p.get('grant_type')!=='authorization_code'||p.get('redirect_uri')!=='https://studio.veyrost.com/auth/callback'||
     p.get('code')!==f.code||createHash('sha256').update(verifier).digest('base64url')!==f.challenge)return new Response(null,{status:403});
  return Response.json({id_token:f.token});
 };
 return existing(reg);
}`,{mode:0o600});
 await db.query('insert into studio_identity_private.authority(issuer) values($1)',[issuer]);
 setAuthority(subject,authority);
 try{
  const running=await start();
  const begin=await at('/auth/start',{method:'POST',headers:{Origin:origin}});
  assert.equal(begin.status,303);
  const go=new URL(begin.headers.get('location'));
  assert.equal(go.searchParams.get('code_challenge_method'),'S256');
  const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',publicKey),use:'sig',alg:'ES256',kid:'ephemeral-graceful-fixture'};
  const now=Math.floor(Date.now()/1000);
  const input=b64({alg:'ES256',kid:jwk.kid})+'.'+b64({iss:issuer,aud:reg.clientId,sub:subject,exp:now+180,iat:now,nonce:go.searchParams.get('nonce')});
  const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,Buffer.from(input));
  await writeFile(fixture,JSON.stringify({jwk,code,token:input+'.'+Buffer.from(sig).toString('base64url'),challenge:go.searchParams.get('code_challenge')}),{flag:'wx',mode:0o600});
  const flow=begin.headers.getSetCookie()[0].split(';')[0];
  const accepted=await at('/auth/callback?'+new URLSearchParams({code,state:go.searchParams.get('state')}),{headers:{Cookie:flow}});
  assert.equal(accepted.status,303,'Real gateway OAuth/PKCE/ES256 flow through fixture provider and private mTLS');
  const cookie=accepted.headers.getSetCookie()[0].split(';')[0];
  assert.match(cookie,/^__Host-studio-session=[A-Za-z0-9_-]{43}$/);
  const command=body=>at('/api/collaboration',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const rows=()=>db.query("select id,created_by from studio_collab_private.organizations where slug='shutdown-ack'");
  assert.equal((await rows()).rowCount,0);
  armed=true;
  const pending=command({action:'create',slug:'shutdown-ack',name:'Restart boundary test',description:''});
  // Second proof is requested after the real restricted SQL INSERT but before
  // commit, while the row must still be invisible to a different real connection.
  await deadline(entered.promise,6500,'Final live Account check during the normal write not reached');
  assert.equal((await rows()).rowCount,0,'Unacknowledged transaction not visible');
  assert.equal(running.child.kill('SIGTERM'),true);
  await waitFor(async()=>{try{return (await health('/readyz')).status!==204;}catch{return true;}},'SIGTERM did not hold readiness');
  assert.equal(running.child.exitCode,null,'Supervisor still draining accepted write');
  assert.equal((await at('/workspace-start',{headers:{Cookie:cookie}})).status,503,'No new protected ingress during drain');
  gate.resolve();
  const confirmed=await pending;
  assert.equal(confirmed.status,200,'In-flight request should receive the real commit acknowledgement');
  const orgId=(await confirmed.json()).orgId;
  assert.equal((await running.closed)[0],0);assert.match(running.output(),/Studio drained/);clear();
  armed=false;assert.equal(writeProofs,2,'Commit required both current Account receipts');
  assert.deepEqual((await rows()).rows,[{id:orgId,created_by:subject}]);
  const restarted=await start();
  assert.equal((await at('/workspace-start',{headers:{Cookie:cookie}})).status,200,'Actual operator launcher reopened durable session state');
  const resolved=await command({action:'get',orgId});
  assert.equal(resolved.status,200);
  assert.equal((await resolved.json()).organization.id,orgId,'Acknowledged database row remains accessible after restart');
  assert.deepEqual((await rows()).rows,[{id:orgId,created_by:subject}],'One ordinary write, not a replay');
  assert.equal(restarted.child.kill('SIGTERM'),true);
  assert.equal((await restarted.closed)[0],0);clear();
  console.log('PASS SIGTERM closes new intake, waits for live verified restricted SQL write and sends HTTP 200, then persists one authorized organization across actual supervised restart');
 }finally{gate.resolve();setAuthority(null,null);await writeFile(adapter,original,{mode:0o600});}
}
