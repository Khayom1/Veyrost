-- Staff-only database capacity indicators; not a billing/egress meter.
create function veyrost_moderation.hosting_capacity() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff();
begin
 return jsonb_build_object('database_bytes',pg_database_size(current_database()),'database_guard_bytes',350*1024*1024,'add_cars_rows',(select count(*) from public.add_cars_listings),'add_cars_row_limit',500,'photo_max_chars',100000,'live_projects',(select count(*) from public.order_project_releases where stage='live'),'public_reports',(select count(*) from public.hosted_project_reports));
end; $$;
revoke all on function veyrost_moderation.hosting_capacity() from public,anon,authenticated;
grant execute on function veyrost_moderation.hosting_capacity() to authenticated;
create function public.hosting_capacity() returns jsonb language sql security invoker set search_path='' as $$select veyrost_moderation.hosting_capacity()$$;
revoke all on function public.hosting_capacity() from public,anon,authenticated;
grant execute on function public.hosting_capacity() to authenticated;
notify pgrst,'reload schema';
