-- REVIEW CANDIDATE ONLY. Do not apply to the live database automatically.
-- Requires project-identity-migration.sql, a dedicated restricted runtime login
-- and a staging migration/security review. No API exposure or service-role key.
begin;
set local lock_timeout='3s';
set local statement_timeout='15s';
create role studio_mcp_runtime nologin noinherit nobypassrls;
create schema studio_mcp_private;
revoke all on schema studio_mcp_private from public, anon, authenticated;
grant usage on schema studio_mcp_private to studio_mcp_runtime;
create table studio_mcp_private.consents (
 grant_id uuid primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 project_id uuid not null references public.studio_projects(project_id) on delete cascade,
 session_id uuid not null,
 client_id text not null check (char_length(client_id) between 1 and 200),
 scopes text[] not null check (cardinality(scopes) between 1 and 2
  and scopes <@ array['studio:project:read','studio:project:propose']::text[]
  and array_position(scopes,null) is null
  and (cardinality(scopes)=1 or scopes[1]<>scopes[2])),
 expires_at timestamptz not null,
 revoked boolean not null default false
);
create table studio_mcp_private.revoked_tokens (
 owner_id uuid not null references auth.users(id) on delete cascade,
 grant_id uuid not null references studio_mcp_private.consents(grant_id) on delete cascade,
 token_id text not null check (char_length(token_id) between 1 and 200),
 expires_at timestamptz not null,
 primary key(grant_id,token_id)
);
create table studio_mcp_private.proposals (
 proposal_id uuid primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 project_id uuid not null references public.studio_projects(project_id) on delete cascade,
 grant_id uuid not null references studio_mcp_private.consents(grant_id) on delete cascade,
 session_id uuid not null,
 client_id text not null check (char_length(client_id) between 1 and 200),
 base_revision bigint not null check(base_revision>0),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 envelope jsonb not null check(jsonb_typeof(envelope)='object' and octet_length(envelope::text)<=196608),
 state text not null default 'pending' check(state in ('pending','approved','rejected')),
 created_at timestamptz not null,
 expires_at timestamptz not null check(expires_at=created_at+interval '24 hours'),
 decided_at timestamptz,
 check((state='pending' and decided_at is null) or (state<>'pending' and decided_at is not null)),
 check(envelope->>'id'=proposal_id::text and envelope->>'ownerId'=owner_id::text and envelope->>'projectId'=project_id::text and envelope->>'digest'=digest and envelope->>'state'='pending')
);
create table studio_mcp_private.audit_events (
 event_id bigint generated always as identity primary key,
 owner_id uuid not null references auth.users(id) on delete cascade,
 project_id uuid not null references public.studio_projects(project_id) on delete cascade,
 proposal_id uuid not null,
 event text not null check(event in ('proposal_created','proposal_approved','proposal_rejected')),
 revision bigint not null check(revision>0),
 occurred_at timestamptz not null
);
create index studio_mcp_consents_owner_idx on studio_mcp_private.consents(owner_id,project_id);
create index studio_mcp_proposals_pending_idx on studio_mcp_private.proposals(owner_id,expires_at) where state='pending';
create index studio_mcp_proposals_expiry_idx on studio_mcp_private.proposals(expires_at);
create index studio_mcp_revoked_expiry_idx on studio_mcp_private.revoked_tokens(expires_at);
create index studio_mcp_audit_owner_idx on studio_mcp_private.audit_events(owner_id,occurred_at);
-- Transaction-local owner is set exclusively by trusted server code after
-- independent token/session verification. Never expose raw SQL to clients.
create function studio_mcp_private.bound_owner() returns uuid
language sql stable security invoker set search_path='' as $$
 select nullif(current_setting('studio_mcp.owner_id',true),'')::uuid
$$;
revoke all on function studio_mcp_private.bound_owner() from public, anon, authenticated;
grant execute on function studio_mcp_private.bound_owner() to studio_mcp_runtime;
do $$
declare n text;
begin
 foreach n in array array['consents','revoked_tokens','proposals','audit_events'] loop
  execute format('alter table studio_mcp_private.%I enable row level security',n);
  execute format('alter table studio_mcp_private.%I force row level security',n);
  execute format('revoke all on studio_mcp_private.%I from public, anon, authenticated',n);
  execute format('create policy owner_boundary on studio_mcp_private.%I for all to studio_mcp_runtime using (owner_id=studio_mcp_private.bound_owner()) with check (owner_id=studio_mcp_private.bound_owner())',n);
 end loop;
end $$;
grant select on studio_mcp_private.consents,studio_mcp_private.revoked_tokens to studio_mcp_runtime;
grant select,insert on studio_mcp_private.proposals to studio_mcp_runtime;
grant update(state,decided_at) on studio_mcp_private.proposals to studio_mcp_runtime;
grant insert(owner_id,project_id,proposal_id,event,revision,occurred_at) on studio_mcp_private.audit_events to studio_mcp_runtime;
grant usage on sequence studio_mcp_private.audit_events_event_id_seq to studio_mcp_runtime;
-- Narrow Studio-only access; no grant on other customer or company tables.
grant select(owner_id,project_id,name,workspace,revision) on public.studio_projects to studio_mcp_runtime;
grant update(workspace,revision,updated_at) on public.studio_projects to studio_mcp_runtime;
create policy studio_mcp_select on public.studio_projects for select to studio_mcp_runtime using(owner_id=studio_mcp_private.bound_owner());
create policy studio_mcp_update on public.studio_projects for update to studio_mcp_runtime using(owner_id=studio_mcp_private.bound_owner()) with check(owner_id=studio_mcp_private.bound_owner());
-- The only elevated function: exact bound owner/session lookup, no access
-- token, password, email, refresh token or other profile data. Non-exposed
-- schema, fixed search_path, explicit privilege revocation, no dynamic SQL.
-- Review managed Auth timeout/inactivity semantics before activation.
create function studio_mcp_private.live_session(p_owner uuid,p_session uuid)
returns table(session_id uuid,owner_id uuid,aal text,anonymous boolean,not_after timestamptz)
language sql volatile security definer set search_path='' as $$
 select s.id,s.user_id,s.aal::text,u.is_anonymous,s.not_after
 from auth.sessions s join auth.users u on u.id=s.user_id
 where p_owner=studio_mcp_private.bound_owner() and s.user_id=p_owner and s.id=p_session
 and s.aal::text='aal2' and u.is_anonymous is false and u.deleted_at is null
 and (u.banned_until is null or u.banned_until<=clock_timestamp())
 and (s.not_after is null or s.not_after>clock_timestamp())
 for share of s,u
$$;
revoke all on function studio_mcp_private.live_session(uuid,uuid) from public, anon, authenticated;
grant execute on function studio_mcp_private.live_session(uuid,uuid) to studio_mcp_runtime;
-- Existing browser saves already send revision + 1. Enforce the version
-- invariant for all future writers; content must not change under the same
-- revision. Test legacy and concurrent writers in staging before applying.
create function public.studio_revision_guard() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.revision<old.revision or new.revision>old.revision+1
  or ((new.workspace is distinct from old.workspace or new.name is distinct from old.name) and new.revision<>old.revision+1) then
  raise exception 'Studio revision conflict' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function public.studio_revision_guard() from public, anon, authenticated;
create trigger studio_revision_guard before update on public.studio_projects for each row execute function public.studio_revision_guard();
commit;
