// One private SQLite store per Studio registration. Only the entitlement
// coordinator may call productSessionStore(storage).grant(subject,['repository']).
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

export function studioGateway({issuer,clientId,storage,account,enroll,requestIdentity,rateLimit,transport,local=false}){
 if(!uuid(clientId)||typeof account?.fetch!=='function'||typeof enroll!=='function'||
    typeof requestIdentity!=='function'||typeof rateLimit?.consume!=='function')throw Error('Missing admission controls');
 const adapter=productClient({issuer,clientId,redirect,transport,local});
 const sessions=productSessionStore(storage);
 const run=(q,...args)=>[...storage.sql.exec(q,...args)];
 run('CREATE TABLE IF NOT EXISTS studio_flows (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)');
 run("CREATE UNIQUE INDEX IF NOT EXISTS studio_lease ON product_sessions(json_extract(record,'$.sessionId'))");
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
  return Array.isArray(permissions)&&permissions.includes('repository');
 }
 const app=proof=>adapter.sessions({permissions:['repository'],store:{
  async create(key,record){
   if(!uuid(record.subject)||!entitled(record.subject))return false;
   const verified=await check(proof,record.subject);
   if(!verified||!entitled(record.subject))return false;
   // Stage an inaccessible session. Only a successful enrollment can activate it.
   const sessionId=crypto.randomUUID(),expiresAt=Math.min(record.expiresAt,verified.expiresAt);
   if(!sessions.create(key,{...record,expiresAt,sessionId,proof,mfaAt:verified.mfaAt,active:false}))return false;
   try{
    if(await enroll(issuer,record.subject)!==true)throw Error('Enrollment denied');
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
  return record.allowEmail===false&&record.subject===r.subject&&entitled(r.subject)?record:null;
 }
 async function verifyBrowserSession(header){
  const handle=cookie(header,session);
  if(!handle)return null;
  const r=sessions.admit(encode(await hash(handle)),'repository');
  if(r?.active!==1||r.clientId!==clientId||r.issuer!==issuer||r.allowEmail!==false)return null;
  return cloudIdentity({ownerId:r.subject,sessionId:r.sessionId,aal:'aal2',anonymous:false,revoked:false,
   expiresAt:r.expiresAt,mfaAt:r.mfaAt},Date.now());
 }
 async function verifyLiveSession(connection,identity){
  const r=lookup(identity.sessionId);
  if(r?.active!==1||r.issuer!==issuer||r.clientId!==clientId||r.subject!==identity.ownerId||
     r.mfaAt!==identity.mfaAt||r.expiresAt!==identity.expiresAt)return false;
  const live=await check(r.proof,r.subject);
  if(!live||live.mfaAt!==r.mfaAt||live.expiresAt<r.expiresAt)return false;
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
    await app().logout(handle);
    return reply(204,session);
   }
   if(!callback){
    const handle=encode(crypto.getRandomValues(new Uint8Array(32))),id=encode(await hash(handle));
    const {url:location,transaction}=await adapter.start();
    run('DELETE FROM studio_flows WHERE expires<=?',Date.now());
    if(run('SELECT count(*) AS n FROM studio_flows')[0].n>=256)return reply(429);
    run('INSERT INTO studio_flows VALUES(?,?,?)',id,transaction.expiresAt,JSON.stringify(transaction));
    return reply(303,flow,handle,300,location);
   }
   const handle=cookie(header,flow);
   if(!handle)return reply(401,flow);
   const id=encode(await hash(handle));
   const [row]=run('DELETE FROM studio_flows WHERE id=? AND expires>? RETURNING data',id,Date.now());
   if(!row)return reply(401,flow);
   const product=app(await proofOf(url.searchParams.get('code')||''));
   const result=await product.login(req.url,async()=>JSON.parse(row.data));
   const old=cookie(header,session);
   if(old)await product.logout(old);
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
 return Object.freeze({auth,verifyBrowserSession,verifyLiveSession,revocation:productRevocationService(clientId,sessions)});
}

export function createStudioBackend(options){
 const {pool,login,identityPool,identityLogin,rateLimit,requestIdentity,gitGrants}=options;
 if(!pool||pool===identityPool)throw Error('Separate pools required');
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
