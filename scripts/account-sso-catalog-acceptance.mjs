import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalogGatePasses, runCatalogGate } from './account-sso-catalog-gate.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
// Hosted addresses, ambient credentials and general-purpose DSNs are never accepted.
// The second transport permits CI sandboxes that cannot bind AF_UNIX sockets.
const env=process.env, root=env.ACCOUNT_SSO_TLS_FIXTURE;
const socket = /^\/tmp\/[^/]+\/socket$/.test(env.PGHOST || '') && env.PGPORT==='55432' && !root;
const tcp= /^\/tmp\/veyrost-account-sso-pg\.[A-Za-z0-9]{8}$/.test(root || '') &&
  env.PGHOST==='127.0.0.1' && /^\d{4,5}$/.test(env.PGPORT || '') &&
  +env.PGPORT>=1024 && +env.PGPORT<=65535 &&
  env.PGSSLMODE==='verify-full' && env.PGSSLROOTCERT===root+'/data/server.crt' &&
  env.PGPASSFILE===root+'/client.pgpass' && (statSync(root).mode&0o077)===0 &&
  statSync(root).uid===process.getuid() && (statSync(env.PGPASSFILE).mode&0o077)===0;
if ((!socket && !tcp) || env.PGDATABASE!=='account_sso_fixture' || env.PGPASSWORD ||
    env.PGSERVICE || env.PGSERVICEFILE || env.PGHOSTADDR) throw Error('Requires the disposable fixture');
function query(sql) {
  const r = spawnSync('psql', ['-X','-qAt','-w','-v','ON_ERROR_STOP=1'], {
    input: sql, encoding: 'utf8', timeout: 20000, maxBuffer: 65536,
    env: { ...process.env, PGOPTIONS: '-c statement_timeout=10000 -c lock_timeout=1000' },
  });
  if (r.status !== 0 || r.error) throw Error('Isolated PostgreSQL assertion failed: ' + (r.stderr || 'process error').slice(0,2000));
  return r.stdout.trim();
}
assert.equal(query("select current_setting('cluster_name') || ':' || current_database();"), 'veyrost-sso-catalog-fixture:account_sso_fixture');
if (tcp) {
  assert.equal(query("select inet_server_addr()=inet '127.0.0.1' and inet_client_addr()=inet '127.0.0.1' and current_setting('listen_addresses')='127.0.0.1' and current_setting('unix_socket_directories')='' and coalesce((select ssl from pg_stat_ssl where pid=pg_backend_pid()), false);"), 't');
  assert.equal(query("select count(*)>0 and bool_and(auth_method='scram-sha-256') from pg_hba_file_rules where type like 'host%';"), 't');
}
const preflight=read('../supabase/ACCOUNT-SSO-PREFLIGHT.sql');
const guard=read('../supabase/ACCOUNT-PRODUCT-BOUNDARY.sql');
query(read('../tests/fixtures/account-sso-catalog-fixture.sql'));
const receipt = sql => JSON.parse(query(sql));
const before=receipt(preflight);
assert.equal(before.ok,false);
assert.equal(before.unguarded_relations,10);
assert.ok(before.blocked.includes('direct_session_hook'));
assert.equal(runCatalogGate(),false);
// Failed first installs must leave the hook, schema and existing policies alone.
for (const [setup, expected, cleanup] of [
  ["insert into auth.oauth_clients values ('33333333-3333-4333-8333-333333333333')", 'Expected no registered OAuth clients', 'delete from auth.oauth_clients'],
  ['alter table storage.objects disable row level security', 'Expected complete RLS coverage', 'alter table storage.objects enable row level security'],
  ["alter role authenticator set pgrst.db_pre_request='existing.hook'", 'Review existing PostgREST hook', 'alter role authenticator reset pgrst.db_pre_request'],
  ["create view public.install_review as select * from public.sso_fixture; grant select on public.install_review to authenticated", 'Review exposed public views', 'drop view public.install_review'],
  ["create table storage.extra_surface(id integer); alter table storage.extra_surface enable row level security; create policy fixture_member on storage.extra_surface for select to authenticated using (true)", 'Review additional authorized Storage relations', 'drop table storage.extra_surface'],
  ["alter role authenticated bypassrls", 'Review authenticated role', 'alter role authenticated nobypassrls'],
  ['create policy account_first_party_only on storage.objects using (false)', 'already exists', 'drop policy account_first_party_only on storage.objects']
]) {
  query(setup+';');
  assert.throws(() => query(guard), new RegExp(expected));
  assert.equal(query("select to_regnamespace('account_guard') is null;"),'t');
  query(cleanup+';');
  assert.deepEqual(receipt(preflight),before);
}
console.log('PASS unsafe first installations refused without partial changes');
query(guard);
assert.throws(() => query(guard), /Review existing PostgREST hook/);
const after=receipt(preflight);
assert.equal(catalogGatePasses(after),true, JSON.stringify(after));
assert.equal(after.checked_relations,10);
assert.equal(runCatalogGate(),true);
console.log('PASS real catalog before and after restrictive guard');

for (const claims of [{sub:'owner-a'},{sub:'owner-b'},{sub:'owner-a',client_id:'other-product'},{sub:'owner-a',client_id:null},{sub:'owner-a',client_id:''}]) {
  const delegated=Object.hasOwn(claims,'client_id');
  const expected=delegated?'0:0':'1:1';
  const result=query("begin; set local role authenticated; select set_config('request.jwt.claims', '"+JSON.stringify(claims)+"',true); select (select count(*) from public.sso_fixture)||':'||(select count(*) from storage.objects); rollback;");
  assert.equal(result.split('\n').at(-1),expected);
  if(delegated) {
    query("begin; set local role authenticated; select set_config('request.jwt.claims','"+JSON.stringify(claims)+"',true); do $test$ begin begin perform account_guard.require_direct_session(); raise exception 'delegated RPC allowed'; exception when insufficient_privilege then null; end; update public.sso_fixture set owner_id='changed'; if found then raise exception 'delegated update allowed'; end if; delete from storage.objects; if found then raise exception 'delegated delete allowed'; end if; begin insert into public.sso_fixture values (3,'owner-a'); raise exception 'delegated insert allowed'; exception when insufficient_privilege then null; end; end $test$; rollback;");
  } else {
    query("begin; set local role authenticated; select set_config('request.jwt.claims','"+JSON.stringify(claims)+"',true); select account_guard.require_direct_session(); update public.sso_fixture set owner_id=owner_id; rollback;");
  }
}
// Check access across the eight extra relations separately from their
// catalog coverage. The existing two-relation cases above exercise writes.
for (const sub of ['owner-a','owner-b']) for (const delegated of [false,true]) {
  const claims=JSON.stringify(delegated?{sub,client_id:'fixture-client'}:{sub});
  const values=Array.from({length:8},(_,i)=>`(select count(*) from public.sso_inventory_${i+1} where owner_id='${sub}')`).join('+');
  const other=Array.from({length:8},(_,i)=>`(select count(*) from public.sso_inventory_${i+1} where owner_id<>'${sub}')`).join('+');
  const seen=query("begin; set local role authenticated; select set_config('request.jwt.claims','"+claims+"',true); select ("+values+") || ':' || ("+other+"); rollback;").split('\n').at(-1);
  assert.equal(seen, delegated?'0:0':'8:0');
}
console.log('PASS two synthetic owners and delegated boundaries across 10 protected relations');
const mutations=[
 ['unguarded table',"create table public.drift_fixture(id integer); alter table public.drift_fixture enable row level security;",'rls_guard_coverage'],
 ['wrong hook',"alter role authenticator reset pgrst.db_pre_request;",'direct_session_hook'],
 ['weak read',"alter policy account_first_party_only on public.sso_fixture using (true);",'rls_guard_coverage'],
 ['weak write',"alter policy account_first_party_only on storage.objects with check (true);",'rls_guard_coverage'],
 ['case-sensitive claim',"alter policy account_first_party_only on public.sso_fixture using (not (coalesce((select auth.jwt()),'{}'::jsonb) ? 'CLIENT_ID'));",'rls_guard_coverage'],
 ['changed guard function',"create or replace function account_guard.require_direct_session() returns void language plpgsql security invoker set search_path='' as $$begin return; end$$;",'direct_session_function'],
 ['new exposed storage surface',"create table storage.drift_fixture(id integer); alter table storage.drift_fixture enable row level security; create policy drift on storage.drift_fixture for select to authenticated using(true);",'rls_guard_coverage'],
 ['unreviewed view',"create view public.drift_view as select * from public.sso_fixture; grant select on public.drift_view to authenticated;",'public_surface_inventory'],
 ['registered OAuth client',"insert into auth.oauth_clients values ('33333333-3333-4333-8333-333333333333');",'no_registered_clients_before_activation']
];
for (const [name,mutation,blocker] of mutations) {
  const blocked=receipt('begin;\n'+mutation+'\n'+preflight+'\nrollback;');
  assert.equal(blocked.ok,false,name);
  assert.ok(blocked.blocked.includes(blocker),name+': '+JSON.stringify(blocked));
  assert.equal(runCatalogGate(),true,'rollback after '+name);
  console.log('PASS drift rejected: '+name);
}
