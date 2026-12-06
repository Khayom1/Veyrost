-- Consolidate listing visibility rules and index foreign-key lookups.
create index if not exists order_events_actor_id_idx on public.order_events(actor_id);
alter policy add_cars_public_read on public.add_cars_listings to anon;
alter policy add_cars_owner_read on public.add_cars_listings using ((seller_id=(select auth.uid())) or (status='approved' and not sold));
-- Public data remains readable but private ownership is checked server-side for the personal dashboard.
create function veyrost_moderation.add_cars_my_listings() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'listing_unavailable' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x)) from (select id,make,model,year,price,city,mileage,description,status,sold,created_at,updated_at from public.add_cars_listings where seller_id=u order by created_at desc limit 20)x),'[]'::jsonb);
end; $$;
revoke all on function veyrost_moderation.add_cars_my_listings() from public,anon,authenticated;
grant execute on function veyrost_moderation.add_cars_my_listings() to authenticated;
create function public.add_cars_my_listings() returns jsonb language sql security invoker set search_path='' as $$select veyrost_moderation.add_cars_my_listings()$$;
revoke all on function public.add_cars_my_listings() from public,anon,authenticated;
grant execute on function public.add_cars_my_listings() to authenticated;
notify pgrst,'reload schema';
