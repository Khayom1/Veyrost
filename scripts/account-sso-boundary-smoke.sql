-- Disposable CI database only. No production migration or persistent records.
-- Existing ownership policies must never grant product-scoped tokens general access.
begin;
create table public.account_boundary_fixture (id integer primary key, owner_id uuid not null, value text not null);
alter table public.account_boundary_fixture enable row level security;
grant select,insert,update,delete on public.account_boundary_fixture to authenticated;
insert into public.account_boundary_fixture values
 (1,'11111111-1111-4111-8111-111111111111','owner'),
 (2,'22222222-2222-4222-8222-222222222222','other');
create policy fixture_owner on public.account_boundary_fixture for all to authenticated
 using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy fixture_direct_session_only on public.account_boundary_fixture as restrictive
 for all to authenticated using ((select auth.jwt()->>'client_id') is null)
 with check ((select auth.jwt()->>'client_id') is null);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
do $$ begin
 if (select count(*) from public.account_boundary_fixture)<>1 then raise exception 'direct session ownership failed'; end if;
 update public.account_boundary_fixture set value='changed' where id=1;
 if not found then raise exception 'direct session update failed'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"33333333-3333-4333-8333-333333333333"}',true);
do $$ begin
 if exists(select 1 from public.account_boundary_fixture) then raise exception 'scoped session can read general data'; end if;
 update public.account_boundary_fixture set value='bad';
 if found then raise exception 'scoped session can update general data'; end if;
 delete from public.account_boundary_fixture;
 if found then raise exception 'scoped session can delete general data'; end if;
 begin
  insert into public.account_boundary_fixture values(3,'11111111-1111-4111-8111-111111111111','bad');
  raise exception 'scoped session can insert general data';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
