import {constants as fs} from 'node:fs';
import {lstat,open,realpath} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {studioGateway,identityWriter} from '../studio/account-gateway.mjs';
import {requirePostgresTls} from '../studio/postgres-transport.mjs';
import {createPersonalProjectsBackend} from '../studio/personal-projects-app.mjs';
import {openStudioNodeState} from '../studio/team-node-state.mjs';
import {checkTeamHostPool,startStudioTeamHost,validateTeamHostAdapter} from './studio-team-serve.mjs';

const origin='https://studio.veyrost.com';
const activationHeld='Studio routing held: current private Account activation approval did not pass.';
class AccountActivationHold extends Error{}
const identityLogin='studio_identity_login_backend',teamLogin='studio_collab_runtime_backend';
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const label=/^[A-Za-z0-9][A-Za-z0-9-]{0,61}[A-Za-z0-9]$|^[A-Za-z0-9]$/;
const port=v=>Number.isSafeInteger(v)&&v>=1024&&v<=65535;
const shape=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export function validStudioNodeRegistration(o){
 if(!shape(o,['clientId','issuer','dbHost','dbPort','appPort','healthPort','bridgeModule','enablePersonal'])||
    typeof o.clientId!=='string'||!uuid.test(o.clientId)||typeof o.issuer!=='string'||o.issuer.length>250||
    typeof o.dbHost!=='string'||o.dbHost.length>253||!o.dbHost.split('.').every(x=>label.test(x))||!port(o.dbPort)||
    !port(o.appPort)||!port(o.healthPort)||o.appPort===o.healthPort||
    typeof o.bridgeModule!=='string'||!o.bridgeModule.startsWith('/')||typeof o.enablePersonal!=='boolean')return false;
 try{const u=new URL(o.issuer);return u.protocol==='https:'&&o.issuer===u.origin+'/auth/v1'&&u.port===''&&
  u.hostname.includes('.')&&!u.hostname.endsWith('.localhost')&&!/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname);}catch{return false;}
}
export async function getCredential(dir,name,max){
 if(resolve(dir)!==dir||await realpath(dir)!==dir)throw Error('Unsafe credentials directory');
 const folder=await lstat(dir);
 if(!folder.isDirectory()||![0,process.getuid()].includes(folder.uid)||(folder.mode&0o022)!==0)throw Error('Unsafe credentials directory');
 const fh=await open(join(dir,name),fs.O_RDONLY|fs.O_NOFOLLOW);
 try{
  const s=await fh.stat();
  if(!s.isFile()||s.nlink!==1||![0,process.getuid()].includes(s.uid)||(s.mode&0o077)!==0||s.size<1||s.size>max)throw Error('Unsafe credential file');
  return await fh.readFile('utf8');
 }finally{await fh.close();}
}
async function checkIdentity(pool){
 const c=await pool.connect();let clean=false;
 try{
  requirePostgresTls(c);await c.query('begin read only');await c.query("set local statement_timeout='3s'");
  const q=await c.query(`select current_database()='veyrost_studio' and current_user=session_user and session_user='studio_identity_login_backend'
   and rolcanlogin and rolconnlimit=2 and not(rolinherit or rolsuper or rolcreatedb or rolcreaterole or rolbypassrls or rolreplication)
   and (select count(*) from pg_auth_members a where a.member=r.oid)=1 and exists(select from pg_auth_members a join pg_roles w on w.oid=a.roleid
    where a.member=r.oid and w.rolname='studio_identity_writer' and not(a.admin_option or a.inherit_option) and a.set_option)
   and exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles o on o.oid=p.proowner
    where n.nspname='studio_identity_private' and p.proname='enroll' and oidvectortypes(p.proargtypes)='text, uuid'
    and p.prosecdef and o.rolname='studio_identity_owner'
    and has_function_privilege('studio_identity_writer',p.oid,'EXECUTE')
    and not has_function_privilege(session_user,p.oid,'EXECUTE')
    and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
     where acl.grantee=0 and acl.privilege_type='EXECUTE')) as safe from pg_roles r where r.rolname=session_user`);
  if(q.rows[0]?.safe!==true)throw Error('Restricted identity catalog check failed');
  await c.query('commit');clean=true;
 }finally{c.release(clean?undefined:Error('Discard unsuccessful identity probe'));}
}
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Length':'0'};
function monitor(port,verify){
 let stopped=false,lastReady=0,pending=null;
 const server=createServer({headersTimeout:2500,requestTimeout:3000,maxHeaderSize:1024},(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+port||!['GET','HEAD'].includes(req.method)||req.headersDistinct.host?.length!==1||
   req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0)return res.writeHead(404,headers).end();
  res.writeHead(req.url==='/livez'?(stopped?503:204):req.url==='/readyz'?(!stopped&&lastReady>Date.now()-45000?204:503):404,headers).end();
 });
 server.maxConnections=8;server.keepAliveTimeout=1200;server.on('clientError',(_,socket)=>socket.destroy());
 const tick=()=>{
  if(stopped||pending)return;
  pending=Promise.resolve().then(verify).then(ok=>{lastReady=ok===true&&!stopped?Date.now():0;},()=>{lastReady=0;}).finally(()=>{pending=null;});
 };
 const interval=setInterval(tick,20000).unref();
 return {async listen(){server.listen(port,'127.0.0.1');await once(server,'listening');tick();},async stop(){
  if(stopped)return;
  stopped=true;clearInterval(interval);lastReady=0;
  if(server.listening){const ended=once(server,'close');server.close();await ended;}
  await pending;
 }};
}
function bound(task,ms){
 let timer;return Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Authority deadline')),ms);})]).finally(()=>clearTimeout(timer));
}
export async function startStudioNodeDeployment({credentialsDirectory,stateDirectory}){
 if(process.getuid()===0)throw Error('Dedicated non-root account required');
 const get=(n,max=32768)=>getCredential(credentialsDirectory,n,max);
 const cfg=JSON.parse(await get('registration.json',4096));
 if(!validStudioNodeRegistration(cfg))throw Error('Invalid Studio deployment registration');
 const {createStudioAuthorityBridge}=await import(await validateTeamHostAdapter(cfg.bridgeModule));
 if(typeof createStudioAuthorityBridge!=='function')throw Error('Reviewed Account authority bridge required');
 const bridge=await bound(Promise.resolve().then(()=>createStudioAuthorityBridge(Object.freeze({issuer:cfg.issuer,clientId:cfg.clientId,origin}))),4000);
 if(['ready','readyToServe','attach','admit','requestIdentity','consume','verify','workspaceEligibility'].some(k=>typeof bridge?.[k]!=='function'))throw Error('Missing trusted Account bridge operations');
 const [ca,tlsCert,tlsKey,teamPassword,identityPassword]=await Promise.all(['pg-ca.pem','https-cert.pem','https-key.pem','team-password','identity-password'].map(n=>get(n)));
 const pw=v=>v.length>=24&&v.length<=256&&!/[\x00-\x20\x7f]/.test(v);
 if(!pw(teamPassword.trimEnd())||!pw(identityPassword.trimEnd())||teamPassword.trimEnd()===identityPassword.trimEnd())throw Error('Different restricted credentials required');
 const dep=createRequire(new URL('../hosting/studio-synthetic-runtime/package.json',import.meta.url));
 if(dep('pg/package.json').version!=='8.23.1')throw Error('Unexpected PostgreSQL client release');
 const {Pool}=dep('pg');
 const base={host:cfg.dbHost,port:cfg.dbPort,database:'veyrost_studio',max:2,enableChannelBinding:true,
  ssl:{ca,rejectUnauthorized:true,servername:cfg.dbHost},connectionTimeoutMillis:4500,
  statement_timeout:5000,query_timeout:6000,idleTimeoutMillis:10000,options:'-c search_path=pg_catalog'};
 const team=new Pool({...base,user:teamLogin,password:teamPassword.trimEnd()});
 const identities=new Pool({...base,user:identityLogin,password:identityPassword.trimEnd(),max:1});
 for(const pool of [team,identities])pool.on('error',()=>{});
 let disk,host,health,detach,allow=false,shutting=false,activeProbe=null,coldApproved=false,notified=false;
 async function activationProbe(){
  try{return await bound(Promise.resolve().then(()=>bridge.readyToServe({signal:AbortSignal.timeout(3500)})),4000)===true;}catch{return false;}
 }
 async function bridgeProbe(){
  if(activeProbe)return false;
  activeProbe=Promise.resolve().then(()=>bridge.ready({signal:AbortSignal.timeout(3500)}));
  activeProbe.then(()=>{activeProbe=null;},()=>{activeProbe=null;});
  return await bound(activeProbe,4000)===true;
 }
 try{
  if(!await activationProbe())throw new AccountActivationHold();
  await checkIdentity(identities);
  disk=await openStudioNodeState(stateDirectory);
  const enroll=identityWriter({async connect(){const c=await identities.connect();try{requirePostgresTls(c);return c;}catch(e){c.release(e);throw e;}}},identityLogin);
  const gateway=studioGateway({issuer:cfg.issuer,clientId:cfg.clientId,storage:disk.storage,enroll,admissionScope:'workspace',workspaceEligibility:v=>bridge.workspaceEligibility(v),
   account:{fetch:req=>req.url==='https://internal/studio/verify'&&req.method==='POST'?bridge.verify(req):new Response(null,{status:404})},
   requestIdentity:req=>bridge.requestIdentity(req),rateLimit:{consume:v=>bridge.consume(v)}});
  if(gateway.admissionScope!=='workspace')throw Error('Isolated workspace gateway required');
  const control=Object.freeze({revoke:request=>gateway.revocation.fetch(request)});
  // Control capabilities are attached only through trusted operator code, never exposed on either HTTP listener.
  detach=await bridge.attach(control,{signal:AbortSignal.timeout(3500)});
  if(typeof detach!=='function'||!await bridgeProbe())throw Error('Signed-in Account authority unavailable');
  if(!await activationProbe())throw new AccountActivationHold();
  host=await startStudioTeamHost({pool:team,gateway,admit:(req,scope)=>allow&&!shutting&&bridge.admit(req,scope),tls:{key:tlsKey,cert:tlsCert},
   port:cfg.appPort,personalProjects:cfg.enablePersonal,createPersonalProjectsBackend});
  health=monitor(cfg.healthPort,async()=>{
   try{
    if(!disk.healthy()||!await bridgeProbe()){allow=false;return false;}
    await checkTeamHostPool(team,cfg.enablePersonal);await checkIdentity(identities);
    // The attached connector and the databases may have changed after the earlier
    // release probes. Check the exact cold approval as the last async dependency
    // before first allowing ingress; never accidentally become warm after a hold.
    if(!coldApproved){
     coldApproved=await activationProbe();
     if(!coldApproved){
      if(!shutting&&!notified){console.warn(activationHeld);notified=true;}
      allow=false;return false;
     }
    }
    allow=!shutting;return allow;
   }catch{allow=false;return false;}
  });
  await health.listen();
 }catch(e){
  shutting=true;await health?.stop().catch(()=>{});await host?.stop().catch(()=>{});if(!host)await team.end().catch(()=>{});
  await Promise.resolve().then(()=>detach?.()).catch(()=>{});await identities.end().catch(()=>{});disk?.close();throw e;
 }
 let stopping;
 return Object.freeze({stop(){return stopping??=(async()=>{
  shutting=true;allow=false;
  await Promise.all([health.stop(),host.stop()]);
  await detach();await identities.end();disk.close();
 })();}});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let service,pending=false;
 const stop=()=>{pending=true;if(service)void service.stop().then(()=>console.info('Studio drained.'),()=>{console.error('Studio could not prove drain.');process.exitCode=1;});};
 process.once('SIGTERM',stop);process.once('SIGINT',stop);
 (async()=>{
  if(process.argv.length!==2||!process.env.CREDENTIALS_DIRECTORY||!process.env.STATE_DIRECTORY)throw Error('Supervised Studio Node only');
  service=await startStudioNodeDeployment({credentialsDirectory:process.env.CREDENTIALS_DIRECTORY,stateDirectory:process.env.STATE_DIRECTORY});
  if(pending)stop();else console.info('Studio loopback service started; check readiness before routing.');
 })().catch(e=>{console.error(e instanceof AccountActivationHold?activationHeld:'Studio not started: review protected credentials, Account authority and dedicated DB privately.');process.exitCode=1;});
}
