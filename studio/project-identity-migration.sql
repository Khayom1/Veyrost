-- Additive Studio-only migration. Existing workspace slots remain compatible.
-- Run once, under migration control. Never reuse the project identity for a new row.
set local lock_timeout = '3s';
set local statement_timeout = '15s';
alter table public.studio_projects
  add column project_id uuid not null default gen_random_uuid(),
  add constraint studio_projects_project_id_unique unique (project_id);
revoke insert on public.studio_projects from authenticated;
grant insert (owner_id, slot, name, workspace, revision, created_at, updated_at)
  on public.studio_projects to authenticated;
create function public.studio_project_identity_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.project_id := pg_catalog.gen_random_uuid();
    return new;
  end if;
  if new.project_id is distinct from old.project_id
    or new.owner_id is distinct from old.owner_id
    or new.slot is distinct from old.slot
    or new.created_at is distinct from old.created_at then
    raise exception 'Studio project identity is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.studio_project_identity_guard() from public, anon, authenticated;
create trigger studio_project_identity_guard
before insert or update on public.studio_projects
for each row execute function public.studio_project_identity_guard();
