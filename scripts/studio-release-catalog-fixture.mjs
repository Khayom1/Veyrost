import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {readFile} from 'node:fs/promises';import {pathToFileURL} from 'node:url';import {userInfo} from 'node:os';
const {Client}=createRequire(import.meta.url)('pg');const [scratch,port]=process.argv.slice(2);
assert.match(scratch,/^\/tmp\/studio-receipt\.[a-zA-Z0-9]{8}$/);assert.match(port,/^\d{4,5}$/);
const qf=f=>readFile(f,'utf8');const sql=await qf(new URL('../studio/release-catalog-summary.sql',import.meta.url));
const load=async n=>import(pathToFileURL(process.cwd()+'/scripts/'+n));
const pw=(await qf(scratch+'/fixture-pass')).trim();const C=async name=>{const c=new Client({host:'127.0.0.1',port:Number(port),database:name,user:userInfo().username,password:pw,ssl:false});await c.connect();return c;};
const boot=await C('postgres');assert.equal((await boot.query("select current_setting('cluster_name') as name")).rows[0].name,'studio-receipt-fixture');await boot.query('create database veyrost_studio');await boot.end();
const c=await C('veyrost_studio');const result=async()=>{await c.query('begin read only');try{return (await c.query(sql)).rows[0]}finally{await c.query('rollback');}};
try{
 let n=0;
 const r0=await result();assert.equal(r0.roles.role_count,0);assert.equal(r0.personal.tables,0);n+=2;
 const stand=await load('studio-standalone-postgres-plan.mjs'),team=await load('studio-team-migration-plan.mjs'),personal=await load('studio-personal-migration-plan.mjs');
 await c.query(stand.buildStandalonePlan('veyrost_studio'));
 for(const f of ['identity-enrollment.sql','backend-roles.sql'])await c.query(await qf('studio/'+f));
 await c.query(team.teamMigrationPlan().sql);await c.query(personal.personalMigrationPlan().sql);let m=await result();
 assert.equal(m.roles.role_contracts,false);assert.equal(m.personal.tables,3);n+=2;
 await c.query('alter role studio_identity_login_backend login; alter role studio_collab_runtime_backend login;');m=await result();
 assert.deepEqual(m.roles,{role_count:7,role_contracts:true,membership_contracts:true,identity_enrollment:true});assert.deepEqual(m.personal,{tables:3,force_rls:true,scoped_command:true,scoped_policies:true});n+=2;
 for(const [s,section,k] of [['alter role studio_repo_runtime_backend login','roles','role_contracts'],
 ['grant studio_repo_runtime to studio_identity_login_backend with inherit false,set true','roles','membership_contracts'],
 ['revoke usage on schema studio_identity_private from studio_identity_writer','roles','identity_enrollment'],
 ['grant select (id) on studio_identity_private.subjects to studio_identity_writer','roles','identity_enrollment'],
 ['grant execute on function studio_identity_private.enroll(text,uuid) to studio_collab_runtime','roles','identity_enrollment'],
 ['grant select (name) on studio_personal_private.projects to studio_identity_writer','personal','force_rls'],
 ['grant execute on function studio_personal_private.command(text,jsonb) to studio_identity_writer','personal','scoped_command'],
 ['revoke usage on schema studio_personal_private from studio_collab_runtime','personal','scoped_command'],
 ['revoke execute on function studio_identity_private.enroll(text,uuid) from studio_identity_writer','roles','identity_enrollment'],
 ['alter table studio_personal_private.projects no force row level security','personal','force_rls'],
 ["alter policy personal_projects_only on studio_personal_private.projects using (true)",'personal','scoped_policies'],
 ['grant execute on function studio_personal_private.command(text,jsonb) to public','personal','scoped_command']]){
  await c.query('begin');await c.query(s);assert.equal((await c.query(sql)).rows[0][section][k],false,k);await c.query('rollback');n++;
 }
 console.log('Real disposable PostgreSQL 17 metadata-only release checks:',n,'passed');
}finally{await c.end();}
