import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {teamMigrationPlan} from './studio-team-migration-plan.mjs';

// Offline extension only. No DB URL, connection, password, live records or automatic migration.
const read=name=>readFileSync(new URL('../studio/'+name,import.meta.url),'utf8');
const name='personal-projects-schema.sql',sha256='93e8dd713a25046f5118fb013d11b8aef81f0f203721117fda4cd50de64210fc';
export function personalMigrationPlan(load=read){
 const team=teamMigrationPlan(load),base=load('team-catalog-preflight.sql').trim().replace(/;$/,'');
 const src=load(name);if(createHash('sha256').update(src).digest('hex')!==sha256||
   (src.match(/^begin;$/gm)||[]).length!==1||(src.match(/^commit;$/gm)||[]).length!==1||
   !src.trimEnd().endsWith('commit;'))throw Error('Unexpected personal-projects migration');
 const idle=`not exists(select 1 from pg_roles where rolname='studio_collab_runtime_backend' and rolcanlogin)
 and not exists(select 1 from pg_stat_activity where usename='studio_collab_runtime_backend' and datname=current_database())`;
 const guard=(test,reason)=>'do $personal_guard$ begin if not coalesce(('+test+'),false) then raise exception '+
   "'"+reason+"'"+'; end if; end $personal_guard$;';
 const safe=`(select count(*)=3 and bool_and(c.relname in('projects','tasks','budget') and c.relkind='r'
 and c.relowner='studio_collab_owner'::regrole and c.relrowsecurity and c.relforcerowsecurity
 and not has_table_privilege('studio_collab_runtime',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 and not has_table_privilege('studio_collab_runtime_backend',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 and (select count(*)=1 and bool_and(polname=case c.relname when 'projects' then 'personal_projects_only'
 when 'tasks' then 'personal_tasks_only' else 'personal_budget_internal' end and polroles=array['studio_collab_owner'::regrole::oid])
 from pg_policy where polrelid=c.oid))
 from pg_class c where c.relnamespace='studio_personal_private'::regnamespace and c.relkind in('r','p','v','m','f')) and
 (select count(*)=1 and bool_and(p.oid=to_regprocedure('studio_personal_private.command(text,jsonb)') and p.prosecdef
 and p.proowner='studio_collab_owner'::regrole and p.proconfig @> array['row_security=on','search_path=""']
 and has_function_privilege('studio_collab_runtime',p.oid,'EXECUTE')
 and not has_function_privilege('studio_collab_runtime_backend',p.oid,'EXECUTE')
 and not exists(select from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and a.privilege_type='EXECUTE'))
 from pg_proc p where p.pronamespace='studio_personal_private'::regnamespace)`;
 const sql=['begin;', "set local statement_timeout='15s';","set local lock_timeout='2s';",
   guard('pg_try_advisory_xact_lock(183647119,419001)','Concurrent Studio migration'),
   guard(`(select stage='team_catalog_present' from (${base}) s) and ${idle} and to_regnamespace('studio_personal_private') is null`,
    'Personal migration requires intact team catalog, inactive login, zero sessions and unused personal namespace'),
   '-- '+name+' '+sha256,src.replace(/^begin;$/m,'').replace(/^commit;\s*$/m,''),
   guard(idle+' and '+safe,'Unexpected personal catalog or login state'),'commit;'].join('\n');
 return {sql,pin:sha256,requires:team.expectedAfter};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const plan=personalMigrationPlan(),args=process.argv.slice(2);
 if(!args.length)console.log(JSON.stringify({requires:plan.requires,source:name,sha256:plan.pin,login:'NOLOGIN, zero sessions'},null,2));
 else if(args.length===1&&args[0]==='--emit-reviewed-plan')console.log(plan.sql);
 else{console.error('Usage: node scripts/studio-personal-migration-plan.mjs [--emit-reviewed-plan]');process.exitCode=2;}
}
