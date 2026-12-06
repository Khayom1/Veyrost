-- Internal, nontransferable request credits. Not money or cryptocurrency.
create schema veyrost_vrc;
revoke all on schema veyrost_vrc from public, anon, authenticated;
grant usage on schema veyrost_vrc to authenticated;
create table veyrost_vrc.wallets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 period date not null,
 monthly integer not null check(monthly between 0 and 100),
 bonus integer not null check(bonus >= 0),
 created_at timestamptz not null default now()
);
create table veyrost_vrc.events (
 user_id uuid not null references auth.users(id) on delete cascade,
 event_key text not null,
 period date not null,
 monthly_delta integer not null,
 bonus_delta integer not null,
 created_at timestamptz not null default now(),
 primary key(user_id,event_key)
);
alter table veyrost_vrc.wallets enable row level security;
alter table veyrost_vrc.events enable row level security;
revoke all on all tables in schema veyrost_vrc from public, anon, authenticated;

create function veyrost_vrc.current_period() returns date language sql stable set search_path='' as $$
 select date_trunc('month',now() at time zone 'Asia/Dushanbe')::date
$$;
create function veyrost_vrc.sync_wallet(p_user uuid) returns veyrost_vrc.wallets
language plpgsql security definer set search_path='' as $$
declare w veyrost_vrc.wallets; m date:=veyrost_vrc.current_period(); n integer; 
begin
 if p_user is null or p_user is distinct from auth.uid() or not exists(select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null and coalesce(u.is_anonymous,false)=false) then
  raise exception 'vrc_auth_required' using errcode='28000';
 end if;
 insert into veyrost_vrc.wallets(user_id,period,monthly,bonus) values(p_user,m,100,20) on conflict do nothing;
 get diagnostics n=row_count;
 if n=1 then
  insert into veyrost_vrc.events(user_id,event_key,period,monthly_delta,bonus_delta) values(p_user,'welcome',m,100,20);
 end if;
 select * into strict w from veyrost_vrc.wallets where user_id=p_user for update;
 if w.period<m then
  insert into veyrost_vrc.events(user_id,event_key,period,monthly_delta,bonus_delta) values(p_user,'month:'||m::text,m,100-w.monthly,0);
  update veyrost_vrc.wallets set period=m,monthly=100 where user_id=p_user returning * into w;
 end if;
 -- Verified account and project facts, no external social-media credentials or claims.
 if exists(select 1 from auth.users u where u.id=p_user and char_length(btrim(coalesce(u.raw_user_meta_data->>'full_name',''))) between 2 and 120) then
  insert into veyrost_vrc.events(user_id,event_key,period,monthly_delta,bonus_delta) values(p_user,'profile',m,0,10) on conflict do nothing;
  get diagnostics n=row_count;
  if n=1 then update veyrost_vrc.wallets set bonus=bonus+10 where user_id=p_user returning * into w; end if;
 end if;
 if exists(select 1 from public.orders o where o.customer_id=p_user and o.status='completed') then
  insert into veyrost_vrc.events(user_id,event_key,period,monthly_delta,bonus_delta) values(p_user,'first_completed',m,0,20) on conflict do nothing;
  get diagnostics n=row_count;
  if n=1 then update veyrost_vrc.wallets set bonus=bonus+20 where user_id=p_user returning * into w; end if;
 end if;
 return w;
end $$;
create function veyrost_vrc.wallet_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare w veyrost_vrc.wallets; u uuid:=auth.uid();
begin
 w:=veyrost_vrc.sync_wallet(u);
 return jsonb_build_object('monthly',w.monthly,'bonus',w.bonus,'balance',w.monthly+w.bonus,'request_cost',20,'monthly_allowance',100,'welcome_bonus',20,'next_refill',(w.period+interval '1 month')::date,'profile_reward',exists(select 1 from veyrost_vrc.events e where e.user_id=u and e.event_key='profile'),'completed_reward',exists(select 1 from veyrost_vrc.events e where e.user_id=u and e.event_key='first_completed'),'history',coalesce((select jsonb_agg(jsonb_build_object('type',case when e.event_key like 'order:%' then 'request' when e.event_key like 'refund:%' then 'refund' when e.event_key like 'month:%' then 'monthly' else e.event_key end,'monthly_delta',e.monthly_delta,'bonus_delta',e.bonus_delta,'date',e.created_at) order by e.created_at desc) from (select * from veyrost_vrc.events where user_id=u order by created_at desc,event_key limit 12) e),'[]'::jsonb));
end $$;
create function public.vrc_wallet() returns jsonb language sql security invoker set search_path='' as $$ select veyrost_vrc.wallet_snapshot() $$;
create function veyrost_vrc.charge_order() returns trigger language plpgsql security definer set search_path='' as $$
declare w veyrost_vrc.wallets; a integer; b integer;
begin
 w:=veyrost_vrc.sync_wallet(new.customer_id);
 if w.monthly+w.bonus<20 then raise exception 'vrc_insufficient_balance' using errcode='P0001'; end if;
 a:=least(w.monthly,20); b:=20-a;
 insert into veyrost_vrc.events(user_id,event_key,period,monthly_delta,bonus_delta) values(new.customer_id,'order:'||new.id::text,w.period,-a,-b);
 update veyrost_vrc.wallets set monthly=monthly-a,bonus=bonus-b where user_id=new.customer_id;
 return new;
end $$;
create trigger vrc_charge_order after insert on public.orders for each row execute function veyrost_vrc.charge_order();
create function veyrost_vrc.refund_rejected_order() returns trigger language plpgsql security definer set search_path='' as $$
declare e veyrost_vrc.events; w veyrost_vrc.wallets; a integer; b integer; n integer;
begin
 if new.status<>'rejected' or old.status='rejected' then return new; end if;
 select * into e from veyrost_vrc.events where user_id=new.customer_id and event_key='order:'||new.id::text;
 if not found then return new; end if;
 select * into w from veyrost_vrc.wallets where user_id=new.customer_id for update;
 if not found then return new; end if;
 a:=case when w.period=e.period and w.period=veyrost_vrc.current_period() then least(-e.monthly_delta,100-w.monthly) else 0 end;
 b:=-e.bonus_delta;
 insert into veyrost_vrc.events(user_id,event_key,period,monthly_delta,bonus_delta) values(new.customer_id,'refund:'||new.id::text,veyrost_vrc.current_period(),a,b) on conflict do nothing;
 get diagnostics n=row_count;
 if n=1 then update veyrost_vrc.wallets set monthly=monthly+a,bonus=bonus+b where user_id=new.customer_id; end if;
 return new;
end $$;
create trigger vrc_refund_rejected_order after update of status on public.orders for each row execute function veyrost_vrc.refund_rejected_order();
revoke all on all functions in schema veyrost_vrc from public,anon,authenticated;
grant execute on function veyrost_vrc.wallet_snapshot() to authenticated;
revoke all on function public.vrc_wallet() from public,anon,authenticated;
grant execute on function public.vrc_wallet() to authenticated;
