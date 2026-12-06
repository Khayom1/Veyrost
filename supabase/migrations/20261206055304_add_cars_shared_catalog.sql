-- Add Cars: isolated listing data. Only approved, non-sold listings are public.
create table public.add_cars_listings (
 id uuid primary key default gen_random_uuid(),
 seller_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 make text not null check(char_length(btrim(make)) between 1 and 40),
 model text not null check(char_length(btrim(model)) between 1 and 50),
 year integer not null check(year between 1980 and 2027),
 price integer not null check(price between 1 and 100000000),
 city text not null check(city in ('Душанбе','Хуҷанд','Бохтар','Истаравшан','Кӯлоб','Дигар')),
 mileage integer not null check(mileage between 0 and 2000000),
 description text not null check(char_length(btrim(description)) between 10 and 700),
 photo text check(photo is null or (char_length(photo)<=220000 and photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$')),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 sold boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index add_cars_public_idx on public.add_cars_listings(status,sold,created_at desc);
create index add_cars_seller_idx on public.add_cars_listings(seller_id,created_at desc);
alter table public.add_cars_listings enable row level security;
revoke all on public.add_cars_listings from public,anon,authenticated;
grant select(id,make,model,year,price,city,mileage,description,photo,status,sold,created_at,updated_at) on public.add_cars_listings to anon,authenticated;
grant select(seller_id),insert(make,model,year,price,city,mileage,description,photo),update(make,model,year,price,city,mileage,description,photo,sold),delete on public.add_cars_listings to authenticated;
grant all on public.add_cars_listings to service_role;
create policy add_cars_public_read on public.add_cars_listings for select to anon,authenticated using(status='approved' and not sold);
create policy add_cars_owner_read on public.add_cars_listings for select to authenticated using(seller_id=(select auth.uid()));
create policy add_cars_owner_insert on public.add_cars_listings for insert to authenticated with check(seller_id=(select auth.uid()) and status='pending' and not sold);
create policy add_cars_owner_update on public.add_cars_listings for update to authenticated using(seller_id=(select auth.uid())) with check(seller_id=(select auth.uid()));
create policy add_cars_owner_delete on public.add_cars_listings for delete to authenticated using(seller_id=(select auth.uid()));
create function veyrost_ops.guard_add_cars_listing() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if current_user is null then raise exception 'listing_unavailable'; end if;
 if auth.role()='authenticated' and not exists(select 1 from auth.users where id=u and email_confirmed_at is not null) then raise exception 'listing_verified_email_required' using errcode='P0001'; end if;
 if tg_op='INSERT' then
  if u is null or new.seller_id is distinct from u then raise exception 'listing_unavailable' using errcode='P0001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('add-cars:'||u::text,0));
  if (select count(*) from public.add_cars_listings where seller_id=u)>=20 or (select count(*) from public.add_cars_listings where seller_id=u and created_at>=now()-interval '1 hour')>=5 then raise exception 'listing_rate_limited' using errcode='P0001'; end if;
  new.status:='pending';new.sold:=false;new.created_at:=clock_timestamp();
 elsif row(new.make,new.model,new.year,new.price,new.city,new.mileage,new.description,new.photo) is distinct from row(old.make,old.model,old.year,old.price,old.city,old.mileage,old.description,old.photo) then
  new.status:='pending';
 end if;
 new.make:=btrim(new.make);new.model:=btrim(new.model);new.description:=btrim(new.description);new.updated_at:=clock_timestamp();
 return new;
end; $$;
revoke all on function veyrost_ops.guard_add_cars_listing() from public,anon,authenticated;
create trigger add_cars_listing_guard before insert or update on public.add_cars_listings for each row execute function veyrost_ops.guard_add_cars_listing();
create function veyrost_moderation.add_cars_queue() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff();
begin
 return coalesce((select jsonb_agg(to_jsonb(x)) from (select id,make,model,year,price,city,mileage,description,photo,status,updated_at from public.add_cars_listings where status='pending' and not sold and seller_id<>u order by created_at limit 50)x),'[]'::jsonb);
end; $$;
create function veyrost_moderation.add_cars_decide(p_id uuid,p_expected timestamptz,p_status text) returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff();
begin
 if p_status not in ('approved','rejected') then raise exception 'listing_invalid_decision' using errcode='P0001';end if;
 update public.add_cars_listings set status=p_status where id=p_id and seller_id<>u and status='pending' and not sold and updated_at=p_expected;
 if not found then raise exception 'listing_unavailable' using errcode='P0001';end if;
 return p_status;
end; $$;
revoke all on function veyrost_moderation.add_cars_queue(),veyrost_moderation.add_cars_decide(uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function veyrost_moderation.add_cars_queue(),veyrost_moderation.add_cars_decide(uuid,timestamptz,text) to authenticated;
create function public.add_cars_moderation_queue() returns jsonb language sql security invoker set search_path='' as $$select veyrost_moderation.add_cars_queue()$$;
create function public.add_cars_moderation_decide(p_id uuid,p_expected timestamptz,p_status text) returns text language sql security invoker set search_path='' as $$select veyrost_moderation.add_cars_decide(p_id,p_expected,p_status)$$;
revoke all on function public.add_cars_moderation_queue(),public.add_cars_moderation_decide(uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.add_cars_moderation_queue(),public.add_cars_moderation_decide(uuid,timestamptz,text) to authenticated;
notify pgrst,'reload schema';
