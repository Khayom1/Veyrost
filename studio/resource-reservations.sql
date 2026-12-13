-- Isolated server ledger. Only the control plane can attest a connection or
-- change a provider-wide spending cap. Missing attestations deny by default.
begin;
set local lock_timeout='3s';
create table studio_repo_private.provider_caps(
 provider text primary key check(provider in ('supabase','neon','cloudflare','github','gitlab','vercel','netlify','render','railway')),
 hard_limit integer not null check(hard_limit between 0 and 100000),
 used integer not null default 0 check(used between 0 and hard_limit),
 free_until timestamptz not null default '-infinity'
);
create table studio_repo_private.resource_links(
 owner_id uuid not null, repository_id uuid not null, link_id uuid not null default gen_random_uuid(),
 environment text not null check(environment in ('development','staging','production')),
 provider text not null references studio_repo_private.provider_caps,
 mode text not null check(mode in ('managed-free','bring-your-own')),
 active boolean not null default false, adapter_verified boolean not null default false,
 scope_verified boolean not null default false, user_consent boolean not null default false,
 hard_limit integer not null check(hard_limit between 0 and 10000),
 used integer not null default 0 check(used between 0 and hard_limit),
 primary key(owner_id,repository_id,link_id),
 foreign key(owner_id,repository_id) references studio_repo_private.repositories on delete cascade
);
create table studio_repo_private.resource_receipts(
 owner_id uuid not null, repository_id uuid not null, link_id uuid not null, request_id uuid not null,
 reserved_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,request_id),
 foreign key(owner_id,repository_id,link_id) references studio_repo_private.resource_links on delete cascade
);
alter table studio_repo_private.provider_caps owner to studio_repo_owner;
alter table studio_repo_private.resource_links owner to studio_repo_owner;
alter table studio_repo_private.resource_receipts owner to studio_repo_owner;
revoke all on studio_repo_private.provider_caps,studio_repo_private.resource_links,
 studio_repo_private.resource_receipts from public,anon,authenticated,studio_repo_runtime;
alter table studio_repo_private.provider_caps enable row level security;
alter table studio_repo_private.provider_caps force row level security;
create policy internal on studio_repo_private.provider_caps to studio_repo_owner using(true);
alter table studio_repo_private.resource_links enable row level security;
alter table studio_repo_private.resource_links force row level security;
create policy tenant on studio_repo_private.resource_links to studio_repo_owner
 using(owner_id=studio_repo_private.bound_owner()) with check(owner_id=studio_repo_private.bound_owner());
alter table studio_repo_private.resource_receipts enable row level security;
alter table studio_repo_private.resource_receipts force row level security;
create policy tenant on studio_repo_private.resource_receipts to studio_repo_owner
 using(owner_id=studio_repo_private.bound_owner()) with check(owner_id=studio_repo_private.bound_owner());

-- Called only by the trusted server after live session and fresh MFA checks.
create function studio_repo_private.reserve_metadata(r uuid,link uuid,env text,request uuid)
 returns text language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.bound_owner(); c studio_repo_private.resource_links;
begin
 select * into c from studio_repo_private.resource_links where owner_id=o and repository_id=r
  and link_id=link and environment=env for update;
 if not found or not c.active or not c.adapter_verified or not c.scope_verified
  or (c.mode='bring-your-own' and not c.user_consent) then
  raise exception 'not admitted' using errcode='42501';
 end if;
 insert into studio_repo_private.resource_receipts(owner_id,repository_id,link_id,request_id)
  values(o,r,link,request);
 if c.used>=c.hard_limit then raise exception 'capacity' using errcode='54000'; end if;
 update studio_repo_private.provider_caps set used=used+1
  where provider=c.provider and used<hard_limit and free_until>clock_timestamp()+interval '1 minute';
 if not found then raise exception 'capacity' using errcode='54000'; end if;
 update studio_repo_private.resource_links set used=used+1
  where owner_id=o and repository_id=r and link_id=link;
 return c.provider;
end $$;
alter function studio_repo_private.reserve_metadata owner to studio_repo_owner;
revoke all on function studio_repo_private.reserve_metadata from public,anon,authenticated;
grant execute on function studio_repo_private.reserve_metadata to studio_repo_runtime;
commit;
