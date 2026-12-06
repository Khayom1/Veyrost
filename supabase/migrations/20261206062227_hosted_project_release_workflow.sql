-- Versioned customer preview decisions and separately approved hosted projects.
create table public.order_project_releases (
 order_id uuid primary key references public.orders(id) on delete cascade,
 version integer not null default 1 check(version between 1 and 100),
 stage text not null default 'preview' check(stage in ('preview','changes_requested','approved','live','paused')),
 preview_path text not null check(preview_path ~ '^/[a-zA-Z0-9][a-zA-Z0-9/_-]*[a-zA-Z0-9._/-]$' and position('..' in preview_path)=0 and position('//' in preview_path)=0),
 live_path text check(live_path ~ '^/[a-zA-Z0-9][a-zA-Z0-9/_-]*[a-zA-Z0-9._/-]$' and position('..' in live_path)=0 and position('//' in live_path)=0),
 feedback text check(char_length(feedback)<=2000),
 public_consent boolean not null default false,
 public_title text check(char_length(public_title) between 3 and 100),
 public_summary text check(char_length(public_summary) between 10 and 400),
 updated_at timestamptz not null default now(),
 published_at timestamptz
);
alter table public.order_project_releases enable row level security;
revoke all on public.order_project_releases from public,anon,authenticated;
grant select on public.order_project_releases to authenticated;
grant all on public.order_project_releases to service_role;
create policy project_release_owner_read on public.order_project_releases for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())));
create table public.hosted_project_reports(
 slug text primary key check(slug ~ '^[a-z0-9-]{3,80}$'),
 title text not null check(char_length(title) between 3 and 100),
 summary text not null check(char_length(summary) between 10 and 400),
 path text not null check(path ~ '^/[a-zA-Z0-9][a-zA-Z0-9/_-]*[a-zA-Z0-9._/-]$' and position('..' in path)=0 and position('//' in path)=0),
 published_at timestamptz not null
);
alter table public.hosted_project_reports enable row level security;
revoke all on public.hosted_project_reports from public,anon,authenticated;
grant select on public.hosted_project_reports to anon,authenticated;
grant all on public.hosted_project_reports to service_role;
create policy reports_public_read on public.hosted_project_reports for select to anon,authenticated using(true);
create function veyrost_moderation.customer_project_decision(p_order uuid,p_version integer,p_decision text,p_feedback text,p_public boolean) returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.order_project_releases%rowtype;
begin
 if u is null or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null) then raise exception 'project_unavailable' using errcode='42501';end if;
 perform 1 from public.orders where id=p_order and customer_id=u and status='in_progress' for update;
 if not found then raise exception 'project_unavailable' using errcode='42501';end if;
 select * into r from public.order_project_releases where order_id=p_order for update;
 if not found or r.stage<>'preview' or r.version<>p_version then raise exception 'preview_outdated' using errcode='P0001';end if;
 if p_decision not in ('approved','changes_requested') or (p_decision='changes_requested' and coalesce(char_length(btrim(p_feedback)),0) not between 10 and 2000) then raise exception 'decision_invalid' using errcode='P0001';end if;
 update public.order_project_releases set stage=p_decision,feedback=case when p_decision='changes_requested' then btrim(p_feedback) else null end,public_consent=case when p_decision='approved' then coalesce(p_public,false) else false end,updated_at=now() where order_id=p_order;
 return p_decision;
end; $$;
create function veyrost_moderation.staff_project_release(p_order uuid,p_action text,p_path text,p_title text default null,p_summary text default null) returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff(); o public.orders%rowtype; r public.order_project_releases%rowtype;
begin
 select * into o from public.orders where id=p_order and customer_id<>u and status='in_progress' for update;
 if not found then raise exception 'project_unavailable' using errcode='42501';end if;
 select * into r from public.order_project_releases where order_id=p_order for update;
 if p_path is null or p_path !~ '^/[a-zA-Z0-9][a-zA-Z0-9/_-]*[a-zA-Z0-9._/-]$' or position('..' in p_path)>0 or position('//' in p_path)>0 then raise exception 'invalid_project_path' using errcode='P0001';end if;
 if p_action='preview' then
  if r.order_id is not null and r.stage not in ('changes_requested','preview') then raise exception 'project_stage_invalid' using errcode='P0001';end if;
  insert into public.order_project_releases(order_id,preview_path) values(p_order,p_path)
  on conflict(order_id) do update set preview_path=excluded.preview_path,version=public.order_project_releases.version+1,stage='preview',feedback=null,public_consent=false,updated_at=now();
  update public.orders set customer_message='A project preview is ready. Review it and approve or request changes.' where id=p_order;
  return 'preview';
 elsif p_action='publish' then
  if r.stage is distinct from 'approved' then raise exception 'preview_approval_required' using errcode='P0001';end if;
  if pg_database_size(current_database())>=350*1024*1024 then raise exception 'hosting_capacity_reached' using errcode='P0001';end if;
  if r.public_consent then
   if coalesce(char_length(btrim(p_title)),0) not between 3 and 100 or coalesce(char_length(btrim(p_summary)),0) not between 10 and 400 then raise exception 'report_invalid' using errcode='P0001';end if;
   insert into public.hosted_project_reports(slug,title,summary,path,published_at) values(p_order::text,btrim(p_title),btrim(p_summary),p_path,now());
  end if;
  update public.order_project_releases set stage='live',live_path=p_path,public_title=case when r.public_consent then p_title end,public_summary=case when r.public_consent then p_summary end,published_at=now(),updated_at=now() where order_id=p_order;
  update public.orders set status='completed',customer_message='Project published: https://veyrost.is-a.dev'||p_path where id=p_order;
  return 'live';
 end if;
 raise exception 'invalid_release_action' using errcode='P0001';
end; $$;
revoke all on function veyrost_moderation.customer_project_decision(uuid,integer,text,text,boolean),veyrost_moderation.staff_project_release(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function veyrost_moderation.customer_project_decision(uuid,integer,text,text,boolean),veyrost_moderation.staff_project_release(uuid,text,text,text,text) to authenticated;
create function public.customer_project_decision(p_order uuid,p_version integer,p_decision text,p_feedback text default null,p_public boolean default false) returns text language sql security invoker set search_path='' as $$select veyrost_moderation.customer_project_decision(p_order,p_version,p_decision,p_feedback,p_public)$$;
create function public.staff_project_release(p_order uuid,p_action text,p_path text,p_title text default null,p_summary text default null) returns text language sql security invoker set search_path='' as $$select veyrost_moderation.staff_project_release(p_order,p_action,p_path,p_title,p_summary)$$;
revoke all on function public.customer_project_decision(uuid,integer,text,text,boolean),public.staff_project_release(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.customer_project_decision(uuid,integer,text,text,boolean),public.staff_project_release(uuid,text,text,text,text) to authenticated;
-- Prevent the old moderation endpoint from skipping the preview stage for new orders.
create function veyrost_ops.require_release_before_completion() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='completed' and old.status<>'completed' and not exists(select 1 from public.order_project_releases where order_id=new.id and stage='live') then raise exception 'published_project_required' using errcode='P0001';end if;
 return new;
end; $$;
revoke all on function veyrost_ops.require_release_before_completion() from public,anon,authenticated;
create trigger a_require_release_before_completion before update of status on public.orders for each row execute function veyrost_ops.require_release_before_completion();
-- Conservative database guard for Add Cars, including data returned through the existing API.
create function veyrost_ops.hosted_write_capacity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('veyrost:hosted:add-cars',0));
 if pg_database_size(current_database())>=350*1024*1024 then raise exception 'hosting_capacity_reached' using errcode='P0001';end if;
 if tg_op='INSERT' and (select count(*) from public.add_cars_listings)>=500 then raise exception 'hosting_project_quota' using errcode='P0001';end if;
 if new.photo is not null and char_length(new.photo)>100000 then
 if tg_op='INSERT' then raise exception 'hosting_photo_quota' using errcode='P0001';end if;
 if new.photo is distinct from old.photo then raise exception 'hosting_photo_quota' using errcode='P0001';end if;
 end if;
 return new;
end; $$;
revoke all on function veyrost_ops.hosted_write_capacity() from public,anon,authenticated;
create trigger a_hosted_write_capacity before insert or update on public.add_cars_listings for each row execute function veyrost_ops.hosted_write_capacity();
notify pgrst,'reload schema';
;
