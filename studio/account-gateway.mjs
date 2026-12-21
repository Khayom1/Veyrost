// One private SQLite store per Studio registration. Repository admission
// requires an operator's separate grant. An approved workspace eligibility
// policy can provision only a narrow workspace login for a new subject.
import {productClient,productSessionStore,productRevocationService} from '../hosting/account-product-client.mjs';
import {cloudIdentity,createCloudRepositoryStore} from './cloud-repository-store.mjs';
import {reviewGrantEndpoint} from './git-review-push.mjs';
import {createRepositoryApp} from './repository-app.mjs';

const origin='https://studio.veyrost.com';
const redirect=origin+'/auth/callback';
const flow='__Host-studio-flow', session='__Host-studio-session';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
function cookie(header,name){
 const entries=(header||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));
 const value=entries[0]?.slice(name.length+1);
 return entries.length===1&&/^[A-Za-z0-9_-]{43}$/.test(value)?value:null;
}
function reply(status,name,value='',age=0,location){
 const headers=new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'});
 if(name)headers.append('Set-Cookie',name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age);
 if(location)headers.set('Location',location);
 return new Response(null,{status,headers});
}
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const hash=value=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
const proofOf=async code=>Array.from(new Uint8Array(await hash(code)),b=>b.toString(16).padStart(2,'0')).join('');

// Never use an owner pool, the repository reader, or an HTTP-supplied role.
export function identityWriter(pool,login){
 if(!/^studio_identity_login_[a-z0-9_]{1,32}$/.test(login)||typeof pool?.connect!=='function')throw Error('Expected identity writer');
 return async (issuer,subject)=>{
  if(!uuid(subject))return false;
  const c=await pool.connect();
  let destroy=true;
  try{
   await c.query('begin');
   await c.query("set local statement_timeout='3s'");
   await c.query('set local role studio_identity_writer');
   const {rows}=await c.query(`select session_user=$1 and current_user='studio_identity_writer'
    and not (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit)
    and not exists(select from pg_catalog.pg_roles g where g.rolname not in (session_user,'studio_identity_writer')
     and pg_has_role(session_user,g.oid,'MEMBER')) as safe
    from pg_catalog.pg_roles where rolname=session_user`,[login]);
   if(rows[0]?.safe!==true)throw Error('Unsafe login');
   const result=await c.query('select studio_identity_private.enroll($1,$2) as ok',[issuer,subject]);
   await c.query('commit');
   destroy=false;
   return result.rows[0]?.ok===true;
  }finally{c.release(destroy?new Error('Discard identity transaction'):undefined)}
 };
}

export function studioGateway({issuer,clientId,storage,account,enroll,requestIdentity,rateLimit,transport,local=false,
 admissionScope='repository',workspaceEligibility}={}){
 const workspace=admissionScope==='workspace';
 if(!uuid(clientId)||typeof account?.fetch!=='function'||typeof enroll!=='function'||
    typeof requestIdentity!=='function'||typeof rateLimit?.consume!=='function'||
    !['repository','workspace'].includes(admissionScope)||
    (workspace?typeof workspaceEligibility!=='function':workspaceEligibility!==undefined))throw Error('Missing admission controls');
 const adapter=productClient({issuer,clientId,redirect,transport,local});
 const sessions=productSessionStore(storage);
 const run=(q,...args)=>[...storage.sql.exec(q,...args)];
 run('CREATE TABLE IF NOT EXISTS studio_flows (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)');
 run("CREATE UNIQUE INDEX IF NOT EXISTS studio_lease ON product_sessions(json_extract(record,'$.sessionId'))");
 run("CREATE TABLE IF NOT EXISTS studio_workspace_revocations (client TEXT NOT NULL, subject TEXT NOT NULL, revoked INTEGER NOT NULL, PRIMARY KEY(client,subject))");
 function workspaceFresh(subject,mfaAt){
  if(!workspace)return true;
  const [current]=run('SELECT revoked FROM studio_workspace_revocations WHERE client=? AND subject=?',clientId,subject);
  return !current||mfaAt>current.revoked;
 }
 function revokeSubject(subject){
  if(uuid(subject)){
   // Record the acknowledgement before removing the session/grant. A paused
   // callback cannot reprovision an older MFA receipt while Account revokes
   // its upstream grant. The receipt itself lasts at most five minutes.
   const now=Date.now();
   run('DELETE FROM studio_workspace_revocations WHERE revoked<=?',now-300000);
   run('INSERT INTO studio_workspace_revocations VALUES(?,?,?) ON CONFLICT(client,subject) DO UPDATE SET revoked=max(revoked,excluded.revoked)',
    clientId,subject,now);
  }
  sessions.revoke(subject);
 }
 async function check(proof,subject){
  const response=await account.fetch(new Request('https://internal/studio/verify',{method:'POST',redirect:'manual',
   headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(3500),body:JSON.stringify({proof,clientId,subject})}));
  if(response.status!==200)return null;
  const r=await response.json(),now=Date.now();
  if(r.subject!==subject||r.clientId!==clientId||!Number.isSafeInteger(r.mfaAt)||r.mfaAt>now||
     !Number.isSafeInteger(r.expiresAt)||r.expiresAt<=now||r.expiresAt>r.mfaAt+300000)return null;
  return r;
 }
 function entitled(subject){
  const [grant]=run('SELECT permissions FROM product_grants WHERE subject=?',subject);
  if(!grant)return false;
  const permissions=JSON.parse(grant.permissions);
  return Array.isArray(permissions)&&permissions.includes(admissionScope);
 }
 // Missing scope is allowed only for legacy repository flows and sessions.
 const belongs=record=>record?.admissionScope===admissionScope||(!workspace&&record?.admissionScope===undefined);
 const registered=record=>record?.clientId===clientId&&record?.issuer===issuer&&record?.allowEmail===false&&belongs(record);
 async function eligible(subject){
  if(!workspace)return true;
  try{
   return await workspaceEligibility(Object.freeze({issuer,clientId,subject}))===true;
  }catch{return false;}
 }
 function provision(subject){
  // Do not overwrite explicit grants, denials or quotas, including on races
  // with an operator. Never mint or inherit any repository permission.
  run("INSERT INTO product_grants(subject,permissions,window,used) VALUES(?, ?, 0, 0) ON CONFLICT(subject) DO NOTHING",
   subject,'["workspace"]');
  return entitled(subject);
 }
 const app=proof=>adapter.sessions({permissions:[admissionScope],store:{
  async create(key,record){
   if(!uuid(record.subject)||(!workspace&&!entitled(record.subject)))return false;
   const verified=await check(proof,record.subject);
   if(!verified||!await eligible(record.subject)||!workspaceFresh(record.subject,verified.mfaAt)||
      (!entitled(record.subject)&&!(workspace&&provision(record.subject))))return false;
   // Stage an inaccessible session. Only a successful enrollment can activate it.
   const sessionId=crypto.randomUUID(),expiresAt=Math.min(record.expiresAt,verified.expiresAt);
   if(!sessions.create(key,{...record,admissionScope,expiresAt,sessionId,proof,mfaAt:verified.mfaAt,active:false}))return false;
   try{
    if(await enroll(issuer,record.subject)!==true)throw Error('Enrollment denied');
    if(workspace){
     const current=await check(proof,record.subject);
     if(!current||current.mfaAt!==verified.mfaAt||current.expiresAt<expiresAt||
        !await eligible(record.subject)||!workspaceFresh(record.subject,verified.mfaAt))throw Error('Workspace authority changed');
    }
    if(!entitled(record.subject))throw Error('Entitlement revoked');
    const result=run("UPDATE product_sessions SET record=json_set(record,'$.active',1) WHERE key=? AND expires>? RETURNING key",key,Date.now());
    if(result.length!==1)throw Error('Admission expired');
    return true;
   }catch{sessions.remove(key);return false}
  },
  remove:key=>sessions.remove(key)
 }});
 function lookup(id){
  const [r]=run(`SELECT s.record,s.subject FROM product_sessions s JOIN product_grants g USING(subject)
    WHERE json_extract(s.record,'$.sessionId')=? AND s.expires>?`,id,Date.now());
  if(!r)return null;
  const record=JSON.parse(r.record);
  return registered(record)&&record.subject===r.subject&&entitled(r.subject)&&workspaceFresh(r.subject,record.mfaAt)?record:null;
 }
 function stored(key){
  const [row]=run('SELECT record FROM product_sessions WHERE key=?',key);
  return row?JSON.parse(row.record):null;
 }
 async function logoutOwned(handle){
  const key=encode(await hash(handle));
  if(!registered(stored(key)))return false;
  sessions.remove(key);
  return true;
 }
 const browserIdentity=(r,now)=>cloudIdentity({ownerId:r.subject,sessionId:r.sessionId,aal:'aal2',anonymous:false,revoked:false,
  expiresAt:r.expiresAt,mfaAt:r.mfaAt},now);
 async function verifyBrowserSession(header,{reportWorkspaceQuota=false}={}){
  const handle=cookie(header,session);
  if(!handle)return null;
  const key=encode(await hash(handle));
  // Scope-check before incrementing a different scope's access quota.
  const record=stored(key);
  if(!registered(record))return null;
  const r=sessions.admit(key,admissionScope);
  // Report throttling only for a locally current workspace lease. Do not
  // authorize the request or contact upstream eligibility on a quota denial.
  if(r===429&&workspace&&reportWorkspaceQuota===true){
   const current=lookup(record.sessionId),now=Date.now();
   if(current?.active===1&&browserIdentity(current,now)&&current.mfaAt+300000>now)
    throw Object.assign(Error('Workspace session quota reached'),{code:'CAPACITY'});
   return null;
  }
  if(r?.active!==1||!registered(r)||!await eligible(r.subject)||lookup(r.sessionId)?.active!==1)return null;
  return browserIdentity(r,Date.now());
 }
 async function verifyLiveSession(connection,identity){
  const r=lookup(identity.sessionId);
  if(r?.active!==1||r.issuer!==issuer||r.clientId!==clientId||r.subject!==identity.ownerId||
     r.mfaAt!==identity.mfaAt||r.expiresAt!==identity.expiresAt)return false;
  const live=await check(r.proof,r.subject);
  if(!live||live.mfaAt!==r.mfaAt||live.expiresAt<r.expiresAt||!await eligible(r.subject))return false;
  const {rows}=await connection.query(`select current_setting('studio_repo.owner_id',true)=$1
    and not pg_has_role(session_user,'studio_identity_writer','MEMBER')
    and not pg_has_role(session_user,'studio_identity_owner','MEMBER') as bound`,[r.subject]);
  return rows[0]?.bound===true&&lookup(identity.sessionId)?.active===1;
 }
 async function auth(req){
  const url=new URL(req.url),path=url.pathname,callback=path==='/auth/callback';
  if(url.origin!==origin||!['/auth/start','/auth/logout','/auth/callback'].includes(path))return reply(404);
  if(req.headers.has('authorization')||req.url.length>4096)return reply(400);
  if(callback?req.method!=='GET':req.method!=='POST'||url.search||req.headers.get('origin')!==origin)return reply(403);
  try{
   const ingress=await requestIdentity(req);
   if(typeof ingress!=='string'||!ingress||ingress.length>200)return reply(503);
   if(await rateLimit.consume({bucket:'studio-auth',identity:ingress})!==true)return reply(429);
   const header=req.headers.get('cookie');
   if(path==='/auth/logout'){
    const handle=cookie(header,session);
    if(!handle)return reply(401,session);
    const removed=await logoutOwned(handle);
    return removed?reply(204,session):reply(401);
   }
   if(!callback){
    const handle=encode(crypto.getRandomValues(new Uint8Array(32))),id=encode(await hash(handle));
    const {url:location,transaction}=await adapter.start();
    run('DELETE FROM studio_flows WHERE expires<=?',Date.now());
    if(run('SELECT count(*) AS n FROM studio_flows')[0].n>=256)return reply(429);
    run('INSERT INTO studio_flows VALUES(?,?,?)',id,transaction.expiresAt,JSON.stringify({...transaction,admissionScope}));
    return reply(303,flow,handle,300,location);
   }
   const handle=cookie(header,flow);
   if(!handle)return reply(401,flow);
   const id=encode(await hash(handle));
   const [row]=run('SELECT data FROM studio_flows WHERE id=? AND expires>?',id,Date.now());
   const transaction=row?JSON.parse(row.data):null;
   if(!transaction||!belongs(transaction))return reply(401);
   const [consumed]=run('DELETE FROM studio_flows WHERE id=? AND expires>? RETURNING id',id,Date.now());
   if(!consumed)return reply(401,flow);
   const result=await app(await proofOf(url.searchParams.get('code')||'')).login(req.url,async()=>transaction);
   const old=cookie(header,session);
   if(old)await logoutOwned(old);
   // Bind the cookie to the shorter lifetime of the verified Account approval.
   const key=encode(await hash(result.handle));
   const [saved]=run('SELECT expires FROM product_sessions WHERE key=?',key);
   const age=saved?Math.floor((Math.min(result.expiresAt,saved.expires)-Date.now())/1000):0;
   if(age<1){sessions.remove(key);return reply(401,flow)}
   const res=reply(303,session,result.handle,age,origin+'/repositories');
   res.headers.append('Set-Cookie',reply(200,flow).headers.get('Set-Cookie'));
   return res;
  }catch{return reply(403,callback?flow:undefined)}
 }
 // productClient has already validated the exact configured issuer. Publish
 // only its transport origin internally for the form navigation policy.
 const provider=new URL(issuer),authorizationOrigin=provider.protocol==='https:'?provider.origin:null;
 return Object.freeze({admissionScope,authorizationOrigin,auth,verifyBrowserSession,verifyLiveSession,revocation:productRevocationService(clientId,{revoke:revokeSubject})});
}

export function createStudioBackend(options){
 const {pool,login,identityPool,identityLogin,rateLimit,requestIdentity,gitGrants}=options;
 if(!pool||pool===identityPool)throw Error('Separate pools required');
 if(options.admissionScope!==undefined&&options.admissionScope!=='repository')throw Error('Repository authority required');
 const gateway=studioGateway({...options,enroll:identityWriter(identityPool,identityLogin)});
 const store=createCloudRepositoryStore({pool,login,gitGrants,verifyLiveSession:gateway.verifyLiveSession});
 const repository=createRepositoryApp({enabled:true,store,rateLimit,requestIdentity,verifyBrowserSession:gateway.verifyBrowserSession});
 const review=options.reviewBroker&&reviewGrantEndpoint({
  broker:options.reviewBroker,verifyBrowserSession:gateway.verifyBrowserSession,
  async admit(req){
   const identity=await requestIdentity(req);
   return typeof identity==='string'&&identity.length>0&&identity.length<=200&&
    !/[\x00-\x1f\x7f]/.test(identity)&&await rateLimit.consume({bucket:'studio-review',identity})===true;
  }
 });
 // revocation is a private Account binding. Never route it through fetch.
 return {fetch(req){
   const path=new URL(req.url).pathname;
   if(review&&path==='/api/review-grant')return review(req);
   return path.startsWith('/auth/')?gateway.auth(req):repository(req);
  },
  revocation:gateway.revocation,store};
}
