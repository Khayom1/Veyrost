-- Apply after cloud-repository-candidate.sql in an isolated database.
begin;
set local lock_timeout='3s';
create role studio_pages_reader nologin noinherit nobypassrls;
create role studio_pages_edge nologin noinherit nobypassrls;
grant usage on schema studio_repo_private to studio_pages_reader,studio_pages_edge;

create table studio_repo_private.sites(
 owner_id uuid not null, repository_id uuid not null, site_id uuid not null unique default gen_random_uuid(),
 generation integer not null default 0 check(generation between 0 and 64),
 active uuid, primary key(owner_id,repository_id),
 foreign key(owner_id,repository_id) references studio_repo_private.repositories on delete cascade
);
create table studio_repo_private.deployments(
 owner_id uuid not null, repository_id uuid not null, deployment_id uuid not null default gen_random_uuid(),
 commit_id uuid not null, branch text not null, directory text not null,
 files jsonb not null check(octet_length(files::text)<=262144),
 created_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,deployment_id),
 foreign key(owner_id,repository_id,commit_id) references studio_repo_private.commits on delete cascade
);
alter table studio_repo_private.sites add foreign key(owner_id,repository_id,active)
 references studio_repo_private.deployments deferrable initially deferred;
create table studio_repo_private.page_events(
 owner_id uuid not null, repository_id uuid not null, generation integer not null,
 operation text not null, deployment_id uuid, occurred_at timestamptz not null default clock_timestamp(),
 primary key(owner_id,repository_id,generation),
 foreign key(owner_id,repository_id) references studio_repo_private.sites on delete cascade
);
do $$
declare t text;
begin
 foreach t in array array['sites','deployments','page_events'] loop
  execute format('alter table studio_repo_private.%I owner to studio_repo_owner',t);
  execute format('alter table studio_repo_private.%I enable row level security',t);
  execute format('alter table studio_repo_private.%I force row level security',t);
  execute format('revoke all on studio_repo_private.%I from public,anon,authenticated,studio_repo_runtime',t);
  execute format('create policy tenant on studio_repo_private.%I to studio_repo_owner,studio_repo_runtime
    using(owner_id=studio_repo_private.bound_owner()) with check(owner_id=studio_repo_private.bound_owner())',t);
  execute format('grant select on studio_repo_private.%I to studio_repo_runtime',t);
 end loop;
end $$;

-- Only a separate NOLOGIN function owner can look up an active artifact.
grant select on studio_repo_private.sites,studio_repo_private.deployments to studio_pages_reader;
create policy serving on studio_repo_private.sites for select to studio_pages_reader using(active is not null);
create policy serving on studio_repo_private.deployments for select to studio_pages_reader using(
 exists(select 1 from studio_repo_private.sites s where s.owner_id=deployments.owner_id
 and s.repository_id=deployments.repository_id and s.active=deployments.deployment_id));
create function studio_repo_private.page_file(site uuid,path text) returns text
 language sql stable security definer set search_path='' as $$
 select d.files->>path from studio_repo_private.sites s join studio_repo_private.deployments d
 on (s.owner_id,s.repository_id,s.active)=(d.owner_id,d.repository_id,d.deployment_id)
 where s.site_id=site and length(path) between 1 and 100
$$;
alter function studio_repo_private.page_file owner to studio_pages_reader;
revoke all on function studio_repo_private.page_file from public, anon, authenticated, studio_repo_runtime;
grant execute on function studio_repo_private.page_file to studio_pages_edge;

-- Serialize against branch movements and prior publishes. Keep one generation
-- available to remove the public pointer even when the event budget is full.
create function studio_repo_private.change_site(r uuid,rev bigint,gen integer,op text,
 pin uuid,refname text,folder text,consent boolean) returns uuid
 language plpgsql security definer set search_path='' as $$
declare o uuid:=studio_repo_private.lock_repo(r,rev);
 s studio_repo_private.sites; artifact jsonb; next_id uuid;
begin
 insert into studio_repo_private.sites(owner_id,repository_id) values(o,r) on conflict do nothing;
 select * into strict s from studio_repo_private.sites where owner_id=o and repository_id=r for update;
 if gen is distinct from s.generation then raise exception 'stale' using errcode='40001'; end if;
 if gen>=63 and op<>'unpublish' then raise exception 'capacity' using errcode='54000'; end if;
 if op='publish' and consent is true and folder ~ '^([a-zA-Z0-9_-]+/)*$' and length(folder)<=80 then
  if (select count(*) from studio_repo_private.deployments where owner_id=o and repository_id=r)>=8
   then raise exception 'capacity' using errcode='54000'; end if;
  select jsonb_object_agg(substr(f->>'path',length(folder)+1),f->>'source') into artifact
   from studio_repo_private.commits c join studio_repo_private.refs b
    on (b.owner_id,b.repository_id,b.head)=(c.owner_id,c.repository_id,c.commit_id)
   cross join lateral jsonb_array_elements(c.workspace->'files') f
   where c.owner_id=o and c.repository_id=r and c.commit_id=pin and b.name=refname
    and c.content_sha256=encode(sha256(convert_to(c.workspace::text,'UTF8')),'hex')
    and starts_with(f->>'path',folder)
    and (f->>'path') ~ '^([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*[.](html|css|js)$';
  if artifact is null or not artifact ? 'index.html' then raise exception 'invalid artifact' using errcode='22023'; end if;
  if octet_length(artifact::text)>262144 then raise exception 'capacity' using errcode='54000'; end if;
  insert into studio_repo_private.deployments(owner_id,repository_id,commit_id,branch,directory,files)
    values(o,r,pin,refname,folder,artifact) returning deployment_id into next_id;
 elsif op='rollback' and consent is true and pin is distinct from s.active and exists(
  select 1 from studio_repo_private.deployments where owner_id=o and repository_id=r and deployment_id=pin) then
  next_id:=pin;
 elsif op='unpublish' and s.active is not null then next_id:=null;
 else raise exception 'invalid change' using errcode='22023';
 end if;
 update studio_repo_private.sites set active=next_id,generation=gen+1 where owner_id=o and repository_id=r;
 insert into studio_repo_private.page_events(owner_id,repository_id,generation,operation,deployment_id)
  values(o,r,gen+1,op,coalesce(next_id,s.active));
 return s.site_id;
end $$;
alter function studio_repo_private.change_site owner to studio_repo_owner;
revoke all on function studio_repo_private.change_site from public,anon,authenticated;
grant execute on function studio_repo_private.change_site to studio_repo_runtime;
commit;
