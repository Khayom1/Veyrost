-- Run once on the dedicated Studio database, after identity enrollment.
-- Neither role can sign in until a private operator installs credentials.
begin;
set local lock_timeout='2s';
set local statement_timeout='10s';
do $$
begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null
 or to_regprocedure('studio_identity_private.enroll(text,uuid)') is null
 or exists(select from pg_roles where rolname in ('studio_repo_runtime_backend','studio_identity_login_backend'))
 or (select count(*) from pg_class c join pg_namespace n on c.relnamespace=n.oid
     where n.nspname in ('studio_repo_private','studio_identity_private') and c.relkind in ('r','p')
     and c.relrowsecurity and c.relforcerowsecurity)<>16
 or exists(select from pg_roles where rolname in ('studio_identity_writer','studio_repo_runtime')
     and (rolsuper or rolcanlogin or rolinherit or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls))
 then raise exception 'Expected dedicated Studio catalog'; end if;
end $$;
create role studio_repo_runtime_backend nologin noinherit nobypassrls connection limit 3;
create role studio_identity_login_backend nologin noinherit nobypassrls connection limit 2;
grant studio_repo_runtime to studio_repo_runtime_backend with inherit false, set true, admin false;
grant studio_identity_writer to studio_identity_login_backend with inherit false, set true, admin false;
grant connect on database veyrost_studio to studio_repo_runtime_backend,studio_identity_login_backend;
alter role studio_repo_runtime_backend set search_path=pg_catalog;
alter role studio_identity_login_backend set search_path=pg_catalog;
commit;
