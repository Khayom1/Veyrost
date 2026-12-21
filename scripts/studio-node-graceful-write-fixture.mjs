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
export async function proveGracefulStudioWrite({dir,adapter,operatorModule,reg,db,at,health,start,clear,setAuthority,companyJourney=false,backend,call,checkGuest}){
 assert.match(dir,/^\/tmp\/studio-node-deploy\.[A-Za-z0-9]{8}$/);assert.equal(reg.issuer,issuer);
 assert.equal((await db.query('show cluster_name')).rows[0].cluster_name,'studio-node-deploy-fixture');
 const subject=randomUUID(),actors=companyJourney?Array.from({length:3},()=>randomUUID()):[];
 const eligible=new Set([subject,...actors]),proofs=new Map();
 const mfaAt=Date.now()-1000,expiresAt=mfaAt+(companyJourney?295000:180000),fixture=join(dir,'graceful-issuer.json');
 const gate=Promise.withResolvers(),entered=Promise.withResolvers();
 let armed=false,writeProofs=0;
 const authority={async fetch(request){
  assert.equal(request.url,'https://internal/studio/verify');
  const value=await request.json();
  if(value.clientId!==reg.clientId||!eligible.has(value.subject)||!proofs.has(value.subject)||value.proof!==proofs.get(value.subject))return new Response(null,{status:403});
  if(armed&&value.subject===subject&&++writeProofs===2){entered.resolve();await gate.promise;}
  return Response.json({clientId:reg.clientId,subject:value.subject,mfaAt,expiresAt});
 }};
 // The off-repo fixture adapter talks only to an in-process reserved issuer. The
 // installed launcher/real Account connector are unchanged; this cannot make
 // external requests or enable a public account. Only the fixture subjects are eligible.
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
 setAuthority(eligible,authority);
 try{
  const running=await start();
  const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk={...await crypto.subtle.exportKey('jwk',publicKey),use:'sig',alg:'ES256',kid:'ephemeral-graceful-fixture'};
  let first=true;
  // Register each actor through normal OAuth callback (fresh challenge, nonce, code and cookie).
  // Do not issue session handles directly. Only one in-process provider exchange occurs at once.
  async function signIn(actor){
   assert.ok(eligible.has(actor)&&!proofs.has(actor));
   const code=randomBytes(32).toString('base64url');proofs.set(actor,sha(code));
   const begin=await at('/auth/start',{method:'POST',headers:{Origin:origin}});
   assert.equal(begin.status,303);
   const go=new URL(begin.headers.get('location'));
   assert.equal(go.searchParams.get('code_challenge_method'),'S256');
   const now=Math.floor(Date.now()/1000);
   const input=b64({alg:'ES256',kid:jwk.kid})+'.'+b64({iss:issuer,aud:reg.clientId,sub:actor,exp:now+(companyJourney?295:180),iat:now,nonce:go.searchParams.get('nonce')});
   const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,Buffer.from(input));
   await writeFile(fixture,JSON.stringify({jwk,code,token:input+'.'+Buffer.from(sig).toString('base64url'),challenge:go.searchParams.get('code_challenge')}),{flag:first?'wx':'w',mode:0o600});
   const flow=begin.headers.getSetCookie()[0].split(';')[0];
   const accepted=await at('/auth/callback?'+new URLSearchParams({code,state:go.searchParams.get('state')}),{headers:{Cookie:flow}});
   assert.equal(accepted.status,303,'Real gateway OAuth/PKCE/ES256 flow through fixture provider and private mTLS');
   const cookie=accepted.headers.getSetCookie()[0].split(';')[0];
   assert.match(cookie,/^__Host-studio-session=[A-Za-z0-9_-]{43}$/);
   first=false;return cookie;
  }
  const cookie=await signIn(subject);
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
  if(companyJourney){
   assert.equal(reg.enablePersonal,process.env.STUDIO_TEST_PERSONAL==='1','explicit operator and smoke modes must match');
   assert.equal(process.env.STUDIO_QA_TEAM_HELP,'1','explicitly include native Help in this qualification');
   assert.equal(process.env.STUDIO_QA_EXPECT_LIVE_CHAT,'1','explicitly include cross-account automatic updates');
   await checkGuest();
   for(const path of ['/inbox','/api/inbox','/api/native-git','/public-repositories','/developers',...(reg.enablePersonal?[]:['/personal-projects'])]){
    assert.equal((await call(path)).statusCode,404,'private launcher must not claim '+path);
   }
   const tokens=[];
   for(const actor of actors)tokens.push((await signIn(actor)).split('=')[1]);
   assert.equal(new Set(tokens).size,actors.length,'independent Account sessions');
   if(reg.enablePersonal){
    const page=await at('/personal-projects',{headers:{Cookie:'__Host-studio-session='+tokens[0]}});
    assert.equal(page.status,200,'Signed personal document through both private edge hops');
    assert.match(await page.text(),/<meta name="studio-personal" content="[0-9a-f]{64}">/);
   }
   const {verifyStudioCompanyJourney}=await import('./studio-company-journey-browser.mjs');
   const rejected=new Map();
   const observed={async fetch(request){
    const index=tokens.findIndex(token=>request.headers.get('cookie')==='__Host-studio-session='+token);
    const result=await backend.fetch(request);
    if(index>=0&&result.status===401&&!rejected.has(index))rejected.set(index,Date.now());
    return result;
   }};
   try{await verifyStudioCompanyJourney({backend:observed,users:actors.map(ownerId=>({ownerId})),tokens,admin:db,slim:true,
     betweenSteps:process.env.STUDIO_QA_OPERATOR_READING_TIME==='1'?()=>sleep(15000):null});}
   catch(error){
    // Release the launcher's exclusive SQLite lock before read-only diagnostic queries.
    restarted.child.kill('SIGTERM');await restarted.closed;clear();
    if(rejected.size){
     const {DatabaseSync}=await import('node:sqlite');
     const snapshot=new DatabaseSync(join(dir,'state','studio-authority.sqlite3'),{readOnly:true});
     try{for(const [i,at] of rejected){
      const row=snapshot.prepare('select g.used,g.window,s.expires from product_grants g join product_sessions s using(subject) where g.subject=?').get(actors[i]);
      console.error('Isolated Studio 401: '+JSON.stringify({actor:['founder','member','unrelated'][i],used:row?.used,sameMinute:row?.window===Math.floor(at/60000),sessionSecondsLeft:row?Math.floor((row.expires-at)/1000):null}));
     }}finally{snapshot.close();}
    }
    throw error;
   }
   await checkGuest();
   if(reg.enablePersonal){
    assert.equal(restarted.child.kill('SIGTERM'),true);assert.equal((await restarted.closed)[0],0);clear();
    const relaunched=await start();
    try{
     const headers={Cookie:'__Host-studio-session='+tokens[0]};
     const page=await at('/personal-projects',{headers});assert.equal(page.status,200);
     const binding=/<meta name="studio-personal" content="([0-9a-f]{64})">/.exec(await page.text())?.[1];assert.ok(binding);
     const response=await at('/api/personal-projects',{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json','X-Studio-Personal':binding},body:JSON.stringify({action:'list'})});
     assert.equal(response.status,200);
     const projects=(await response.json()).projects;assert.equal(projects.length,1);
     assert.equal(projects[0].name,'Шуълаи хусусӣ');assert.equal(projects[0].done,1);assert.equal(projects[0].total,1);
    }finally{relaunched.child.kill('SIGTERM');await relaunched.closed;clear();}
    console.log('PASS native operator personal journey: opted-in owner created a private project and checked a task, team member denied access, signed personal list survived real child restart');
   }else console.log('PASS native operator company journey: three independently signed fixture accounts via canonical edge and real Node child; team/Help/chat exercised, guest unchanged, six non-team routes absent');
  }
  if(restarted.child.exitCode===null){
   assert.equal(restarted.child.kill('SIGTERM'),true);assert.equal((await restarted.closed)[0],0);clear();
  }
  console.log('PASS SIGTERM closes new intake, waits for live verified restricted SQL write and sends HTTP 200, then persists one authorized organization across actual supervised restart');
 }finally{gate.resolve();setAuthority(null,null);await writeFile(adapter,original,{mode:0o600});}
}
