// Node backend only. Supply the direct Neon endpoint and credentials from
// private server configuration. Never accept a DSN, TLS overrides or HTTP input.
import {createStudioBackend} from './account-gateway.mjs';

const database='veyrost_studio';
const roles=[
 ['studio_repo_runtime_backend','studio_repo_runtime',2],
 ['studio_identity_login_backend','studio_identity_writer',1]
];
function denied(){return Error('Studio database admission failed')}

const catalog=`
with objects as (
 select c.oid,c.relkind,c.relrowsecurity,c.relforcerowsecurity,n.nspname,c.relname
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where n.nspname in ('studio_identity_private','studio_repo_private') and c.relkind in ('r','p')
)
select current_database()=$1 and session_user=$2 and current_user=$3
 and current_setting('server_version_num')::int>=170000
 and current_setting('search_path')='pg_catalog'
 and to_regnamespace('auth') is null
 and (select count(*)=16 and bool_and(relrowsecurity and relforcerowsecurity) from objects)
 and (select count(*)=2 and bool_and(
   not (rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
   and rolcanlogin=(rolname=session_user)) from pg_roles where rolname in (session_user,current_user))
 and not exists(select from pg_roles r where r.rolname not in (session_user,current_user)
   and pg_has_role(session_user,r.oid,'MEMBER'))
 and exists(select from pg_auth_members m where member=session_user::regrole and roleid=current_user::regrole
   and not admin_option and not inherit_option and set_option)
 and not exists(select from pg_auth_members m where member=session_user::regrole
   and (admin_option or inherit_option))
 and not has_database_privilege(session_user,current_database(),'CREATE')
 and not exists(select from pg_namespace n where n.nspname in ('public','studio_identity_private','studio_repo_private')
   and (has_schema_privilege(session_user,n.oid,'CREATE') or has_schema_privilege(current_user,n.oid,'CREATE')))
 and not exists(select from objects o where
   has_table_privilege(session_user,o.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(session_user,o.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   or has_table_privilege(current_user,o.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   or has_any_column_privilege(current_user,o.oid,'INSERT,UPDATE,REFERENCES')
   or ((o.nspname='studio_identity_private' or current_user='studio_identity_writer')
       and has_any_column_privilege(current_user,o.oid,'SELECT')))
 and not exists(select from pg_proc p join pg_namespace n on p.pronamespace=n.oid
   where n.nspname in ('studio_identity_private','studio_repo_private') and (
    has_function_privilege(session_user,p.oid,'EXECUTE')
    or (has_function_privilege(current_user,p.oid,'EXECUTE') and
      (case when current_user='studio_identity_writer' then
        not (n.nspname='studio_identity_private' and p.proname='enroll' and p.proargtypes='25 2950'::oidvector)
       else n.nspname='studio_identity_private' end))))
 and case when current_user='studio_identity_writer' then
   has_schema_privilege(current_user,'studio_identity_private','USAGE')
   and not has_schema_privilege(current_user,'studio_repo_private','USAGE')
   and has_function_privilege(current_user,'studio_identity_private.enroll(text,uuid)','EXECUTE')
 else has_schema_privilege(current_user,'studio_repo_private','USAGE')
   and not has_schema_privilege(current_user,'studio_identity_private','USAGE')
   and has_table_privilege(current_user,'studio_repo_private.repositories','SELECT') end as ok`;

async function check(c,[login,role]){
  await c.query('begin read only');
  // Inspect TLS as the login. PostgreSQL redacts this view after SET ROLE.
  const tls=await c.query("select ssl,version from pg_stat_ssl where pid=pg_backend_pid()");
  if(tls.rows[0]?.ssl!==true||!['TLSv1.2','TLSv1.3'].includes(tls.rows[0].version))throw denied();
  await c.query('set local role '+role); // static allowlist above
  const {rows}=await c.query(catalog,[database,login,role]);
  if(rows.length!==1||rows[0].ok!==true)throw denied();
  await c.query('rollback');

}

// Validate on each checkout so a recycled pool cannot hide privilege drift.
export async function openStudioPostgres({host,repositoryPassword,identityPassword},Pool){
 const passwords=[repositoryPassword,identityPassword];
 if(typeof host!=='string'||host.length>253||
    !/^ep-[a-z0-9-]{3,58}(?:\.[a-z0-9-]{1,63}){1,5}\.neon\.tech$/.test(host)||
    host.includes('-pooler.')||repositoryPassword===identityPassword||
    passwords.some(p=>typeof p!=='string'||p.length<24||p.length>512||/[\s\0]/.test(p)))throw denied();
 const pools=[];
 const close=async()=>{await Promise.allSettled(pools.map(p=>p.end()))};
 try{
  if(!Pool)({Pool}=await import('pg'));
  const adapters=[];
  for(const [i,pair] of roles.entries()){
   const [user,,max]=pair;
   const pool=new Pool({user,host,database,port:5432,password:passwords[i],max,
    ssl:{rejectUnauthorized:true,minVersion:'TLSv1.2',servername:host},
    enableChannelBinding:true,connectionTimeoutMillis:6000,idleTimeoutMillis:10000,
    statement_timeout:5000,query_timeout:6500,idle_in_transaction_session_timeout:10000,
    application_name:'studio-backend',options:'-c search_path=pg_catalog'});
   pools.push(pool);
   pool.on('error',()=>{}); // pg evicts failed idle connections. Never log credentials.
   const adapter=Object.freeze({async connect(){
    let client;
    try{
     client=await pool.connect();
     await check(client,pair);
     return client;
    }catch{client?.release(true);throw denied()}
   }});
   (await adapter.connect()).release();
   adapters.push(adapter);
  }
  return Object.freeze({pool:adapters[0],login:roles[0][0],identityPool:adapters[1],identityLogin:roles[1][0],close});
 }catch{await close();throw denied()}
}

export async function startStudioPostgresBackend(configuration,services){
 const db=await openStudioPostgres(configuration);
 try{
  const runtime=createStudioBackend({...services,...db});
  return Object.freeze({...runtime,close:db.close});
 }catch{await db.close();throw denied()}
}
