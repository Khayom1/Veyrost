-- Private Studio workspaces. Cloud access requires MFA (aal2).
-- No service-role key in the browser; only the authenticated user's JWT.
create table public.studio_projects (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slot smallint not null check (slot between 1 and 10),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  workspace jsonb not null check (
    jsonb_typeof(workspace) = 'object'
    and octet_length(workspace::text) <= 524288
    and workspace->>'name' = name
    and case when jsonb_typeof(workspace->'files') = 'array'
      then jsonb_array_length(workspace->'files') <= 30 else false end
  ),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, slot)
);
alter table public.studio_projects enable row level security;
alter table public.studio_projects force row level security;
revoke all on public.studio_projects from public, anon, authenticated;
grant select, insert, delete on public.studio_projects to authenticated;
grant update (name, workspace, revision, updated_at) on public.studio_projects to authenticated;
create policy studio_projects_select on public.studio_projects for select to authenticated
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select auth.jwt()->>'aal') = 'aal2');
create policy studio_projects_insert on public.studio_projects for insert to authenticated
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select auth.jwt()->>'aal') = 'aal2');
create policy studio_projects_update on public.studio_projects for update to authenticated
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select auth.jwt()->>'aal') = 'aal2')
  with check ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select auth.jwt()->>'aal') = 'aal2');
create policy studio_projects_delete on public.studio_projects for delete to authenticated
  using ((select auth.uid()) = owner_id and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select auth.jwt()->>'aal') = 'aal2');
