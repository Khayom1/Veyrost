import {dirname,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {lstat,realpath} from 'node:fs/promises';
import {once} from 'node:events';
import {requirePostgresTls} from '../studio/postgres-transport.mjs';
import {createStudioTeamRuntime} from '../studio/team-runtime.mjs';
import {createStudioTeamHttpsServer} from '../studio/team-https-ingress.mjs';

const startupSql=`select current_database()='veyrost_studio' and current_setting('server_version_num')::int between 170000 and 179999
 and session_user='studio_collab_runtime_backend' and current_user=session_user and not(rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit)
 and rolcanlogin and rolconnlimit=2 and (select count(*) from pg_auth_members m where m.member=r.oid)=1
 and exists(select 1 from pg_auth_members m join pg_roles p on p.oid=m.roleid
 where m.member=r.oid and p.rolname='studio_collab_runtime' and m.set_option and not(m.admin_option or m.inherit_option))
 and (select count(distinct n.nspname)=4 and count(*)=20 and bool_and(c.relrowsecurity and c.relforcerowsecurity)
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in('r','p') and
 n.nspname in ('studio_collab_private','studio_project_private','studio_discussion_private','studio_profile_private'))
 and (not $1::boolean or (
 (select count(*)=3 and bool_and(c.relrowsecurity and c.relforcerowsecurity and c.relname in('projects','tasks','budget'))
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='studio_personal_private' and c.relkind in('r','p'))
 and exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles own on own.oid=p.proowner
 where n.nspname='studio_personal_private' and p.proname='command' and oidvectortypes(p.proargtypes)='text, jsonb' and p.prosecdef and own.rolname='studio_collab_owner')))
 as ok from pg_roles r where r.rolname=session_user`;
// A lower privilege, nonmutating boot check, not a migration. Operator separately uses the full catalog
// preflight before role activation. Never increase database privileges so this check can pass.
export async function checkTeamHostPool(pool,personalProjects=false){
 const c=await pool.connect();let clean=false;
 try{requirePostgresTls(c);await c.query('begin read only');await c.query("set local statement_timeout='3s'");
  if((await c.query(startupSql,[personalProjects])).rows[0]?.ok!==true)throw Error('Studio team host catalog mismatch');
  await c.query('commit');clean=true;
 }finally{c.release(clean?undefined:Error('Discard unsuccessful startup check'))}
}
export async function startStudioTeamHost({pool,gateway,admit,tls,port=0,personalProjects=false,createPersonalProjectsBackend}={}){
 if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid private port');
 if(pool?.options?.enableChannelBinding!==true)throw Error('Private host requires explicit PostgreSQL channel binding');
 const runtime=createStudioTeamRuntime({enabled:true,pool,gateway,admit,personalProjects,createPersonalProjectsBackend});
 await checkTeamHostPool(pool,personalProjects);
 const ingress=createStudioTeamHttpsServer({runtime,tls});ingress.server.listen(port,'127.0.0.1');
 await once(ingress.server,'listening');
 let stopping;
 const stop=()=>stopping??=(async()=>{
  ingress.drain();const closed=once(ingress.server,'close');ingress.server.close();
  await closed;
  const until=Date.now()+15000;
  while(runtime.activeRequests||runtime.pendingHostWork||ingress.activeTransportRequests||pool.waitingCount||pool.totalCount!==pool.idleCount){
   if(Date.now()>until)throw Error('Private operations still pending; do not revoke logins.');
   await new Promise(r=>setTimeout(r,50));
  }
  await pool.end();
 })();
 return Object.freeze({runtime,ingress,stop});
}
// The operator adapter is trusted executable code, never an HTTP parameter or repository contribution.
// A root-owned sticky temp root is allowed only with a protected intermediate directory.
export async function validateTeamHostAdapter(manifest){
 const repo=await realpath(fileURLToPath(new URL('../',import.meta.url)));
 const unsafe=()=>{throw Error('Unsafe off-repository operator adapter')};
 if(typeof manifest!=='string'||!isAbsolute(manifest)||!manifest.endsWith('.mjs')||await realpath(manifest)!==manifest)unsafe();
 const rel=relative(repo,manifest);if(!rel||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel)))unsafe();
 const uid=process.getuid(),safeOwner=info=>info.uid===0||info.uid===uid;
 const file=await lstat(manifest);
 if(!file.isFile()||!safeOwner(file)||(file.mode&0o037)!==0||file.nlink!==1)unsafe();
 for(let parent=dirname(manifest);;parent=dirname(parent)){
  const d=await lstat(parent);
  if(!d.isDirectory()||!safeOwner(d))unsafe();
  if((d.mode&0o022)!==0 && !(d.uid===0&&(d.mode&0o1000)!==0&&parent!==dirname(manifest)))unsafe();
  if(dirname(parent)===parent)break;
 }
 return pathToFileURL(manifest);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 (async()=>{
  const [manifest,...extra]=process.argv.slice(2);if(extra.length)throw Error('Exactly one operator adapter is required.');
  const {createTeamBindings}=await import(await validateTeamHostAdapter(manifest));
  if(typeof createTeamBindings!=='function')throw Error('No verified bindings factory');
  const bindings=await createTeamBindings();if(!Number.isInteger(bindings?.port)||bindings.port<1)throw Error('Explicit configured port required');
  const running=await startStudioTeamHost(bindings);console.info('Studio team ingress is listening on loopback HTTPS.');
  const finish=()=>running.stop().then(()=>{console.info('Studio team ingress drained.');},()=>{process.exitCode=1;console.error('Private service did not drain.');});
  process.once('SIGTERM',finish);process.once('SIGINT',finish);
 })().catch(()=>{console.error('Studio private host not started; check reviewed bindings, transport and catalog locally.');process.exitCode=1;});
}
