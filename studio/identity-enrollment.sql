-- Standalone Studio only. Pin the issuer separately as studio_identity_owner.
-- No login, authority, client or subject is provisioned by this migration.
begin;
set local lock_timeout='2s';
do $$
begin
 if to_regnamespace('auth') is not null or to_regclass('studio_identity_private.subjects') is null
 or exists(select from pg_roles where rolname='studio_identity_writer')
 then raise exception 'Expected dedicated Studio database'; end if;
end $$;
create role studio_identity_writer nologin noinherit nobypassrls;
grant usage on schema studio_identity_private to studio_identity_writer;
grant create on schema studio_identity_private to studio_identity_owner;
create function studio_identity_private.enroll(expected_issuer text, subject_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if subject_id is null or not exists(select 1 from studio_identity_private.authority where issuer=expected_issuer)
 then return false; end if;
 insert into studio_identity_private.subjects(id,issuer) values(subject_id,expected_issuer)
 on conflict(id) do nothing;
 return exists(select 1 from studio_identity_private.subjects where id=subject_id and issuer=expected_issuer);
end $$;
alter function studio_identity_private.enroll(text,uuid) owner to studio_identity_owner;
revoke create on schema studio_identity_private from studio_identity_owner;
revoke all on function studio_identity_private.enroll(text,uuid) from public,anon,authenticated,studio_repo_runtime;
grant execute on function studio_identity_private.enroll(text,uuid) to studio_identity_writer;
commit;
