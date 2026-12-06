-- Hosting control plane: no browser role can attest a deployment.
create table veyrost_ops.hosting_deployments (
 order_id uuid not null references public.orders(id) on delete cascade,
 release_version integer not null check(release_version between 1 and 100),
 source_path text not null check(char_length(source_path)<=200 and source_path ~ '^/[a-zA-Z0-9][a-zA-Z0-9._/-]*[a-zA-Z0-9._/-]$' and position('..' in source_path)=0 and position('//' in source_path)=0),
 external_url text not null unique check(external_url ~ '^https://veyrost-p-[a-z0-9]{16}\.pages\.dev/$'),
 provider text not null default 'cloudflare-pages' check(provider='cloudflare-pages'),
 source_commit text not null check(source_commit ~ '^[a-f0-9]{40}$'),
 artifact_sha256 text not null check(artifact_sha256 ~ '^[a-f0-9]{64}$'),
 provider_deployment_id text not null check(char_length(provider_deployment_id) between 8 and 100),
 state text not null default 'verified' check(state in ('verified','revoked')),
 verified_at timestamptz not null default now(),
 primary key(order_id,release_version)
);
alter table veyrost_ops.hosting_deployments enable row level security;
revoke all on veyrost_ops.hosting_deployments from public,anon,authenticated;
grant select,insert,update on veyrost_ops.hosting_deployments to service_role;
alter table public.order_project_releases add column external_url text check(external_url ~ '^https://veyrost-p-[a-z0-9]{16}\.pages\.dev/$');
alter table public.hosted_project_reports add column external_url text check(external_url ~ '^https://veyrost-p-[a-z0-9]{16}\.pages\.dev/$');
-- Prevent privileged workflows from accidentally completing with a same-origin link.
create function veyrost_ops.require_isolated_hosting() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.stage='live' and (tg_op='INSERT' or old.stage is distinct from 'live' or old.external_url is distinct from new.external_url or old.version is distinct from new.version) then
  if not exists(select 1 from veyrost_ops.hosting_deployments d where d.order_id=new.order_id and d.release_version=new.version and d.external_url=new.external_url and d.source_path=new.live_path and d.state='verified' and d.verified_at>=now()-interval '24 hours') then raise exception 'isolated_hosting_verification_required' using errcode='P0001';end if;
 end if;
 return new;
end; $$;
revoke all on function veyrost_ops.require_isolated_hosting() from public,anon,authenticated;
create trigger require_isolated_hosting before insert or update on public.order_project_releases for each row execute function veyrost_ops.require_isolated_hosting();
CREATE OR REPLACE FUNCTION veyrost_moderation.staff_project_release(p_order uuid, p_action text, p_path text, p_title text DEFAULT NULL::text, p_summary text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=veyrost_moderation.require_staff(); o public.orders%rowtype; r public.order_project_releases%rowtype; d veyrost_ops.hosting_deployments%rowtype;
begin
 select * into o from public.orders where id=p_order and customer_id<>u and status='in_progress' for update;
 if not found then raise exception 'project_unavailable' using errcode='42501';end if;
 select * into r from public.order_project_releases where order_id=p_order for update;
 if p_path is null or p_path !~ '^/[a-zA-Z0-9][a-zA-Z0-9._/-]*[a-zA-Z0-9._/-]$' or position('..' in p_path)>0 or position('//' in p_path)>0 then raise exception 'invalid_project_path' using errcode='P0001';end if;
 if p_action='preview' then
  if r.order_id is not null and r.stage not in ('changes_requested','preview') then raise exception 'project_stage_invalid' using errcode='P0001';end if;
  insert into public.order_project_releases(order_id,preview_path) values(p_order,p_path)
  on conflict(order_id) do update set preview_path=excluded.preview_path,version=public.order_project_releases.version+1,stage='preview',feedback=null,public_consent=false,updated_at=now();
  update public.orders set customer_message='A project preview is ready. Review it and approve or request changes.' where id=p_order;
  return 'preview';
 elsif p_action='publish' then
  if r.stage is distinct from 'approved' then raise exception 'preview_approval_required' using errcode='P0001';end if;
  select * into d from veyrost_ops.hosting_deployments where order_id=p_order and release_version=r.version and state='verified' and source_path=p_path and verified_at>=now()-interval '24 hours' for update;
  if not found then raise exception 'isolated_hosting_verification_required' using errcode='P0001';end if;
  if pg_database_size(current_database())>=350*1024*1024 then raise exception 'hosting_capacity_reached' using errcode='P0001';end if;
  if r.public_consent then
   if coalesce(char_length(btrim(p_title)),0) not between 3 and 100 or coalesce(char_length(btrim(p_summary)),0) not between 10 and 400 then raise exception 'report_invalid' using errcode='P0001';end if;
   insert into public.hosted_project_reports(slug,title,summary,path,published_at,external_url) values(gen_random_uuid()::text,btrim(p_title),btrim(p_summary),p_path,now(),d.external_url);
  end if;
  update public.order_project_releases set stage='live',live_path=p_path,external_url=d.external_url,public_title=case when r.public_consent then p_title end,public_summary=case when r.public_consent then p_summary end,published_at=now(),updated_at=now() where order_id=p_order;
  update public.orders set status='completed',customer_message='Project published: '||d.external_url where id=p_order;
  return 'live';
 end if;
 raise exception 'invalid_release_action' using errcode='P0001';
end; $function$
;
notify pgrst,'reload schema';
