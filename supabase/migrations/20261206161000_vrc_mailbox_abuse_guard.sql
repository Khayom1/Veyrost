-- Private mailbox claims: one active VRC identity per confirmed mailbox.
-- No raw mailbox, phone, IP, browser fingerprint or social account is collected.
create table veyrost_vrc.mailbox_claims (
 mailbox_key bytea primary key check(octet_length(mailbox_key)=32),
 user_id uuid references auth.users(id) on delete set null,
 last_period date not null
);
alter table veyrost_vrc.mailbox_claims enable row level security;
revoke all on veyrost_vrc.mailbox_claims from public, anon, authenticated;
create index vrc_mailbox_owner_idx on veyrost_vrc.mailbox_claims(user_id);
create index vrc_mailbox_deleted_period_idx on veyrost_vrc.mailbox_claims(last_period) where user_id is null;

create function veyrost_vrc.mailbox_key(p_email text) returns bytea
language plpgsql immutable strict set search_path='' as $$
declare e text:=lower(btrim(p_email)); local_part text; domain_part text;
begin
 if e !~ '^[^@[:space:]]+@[^@[:space:]]+$' then
  raise exception 'vrc_auth_required' using errcode='28000';
 end if;
 local_part:=split_part(e,'@',1); domain_part:=split_part(e,'@',2);
 -- Only normalize aliases with known provider semantics; do not strip + or dots elsewhere.
 if domain_part in ('gmail.com','googlemail.com') then
  local_part:=replace(split_part(local_part,'+',1),'.',''); domain_part:='gmail.com';
 end if;
 return pg_catalog.sha256(pg_catalog.convert_to('veyrost-vrc-mailbox-v1:'||local_part||'@'||domain_part,'UTF8'));
end $$;

create function veyrost_vrc.claim_mailbox(p_user uuid,p_period date) returns void
language plpgsql security definer set search_path='' as $$
declare k bytea; owner_id uuid;
begin
 if p_user is null or p_user is distinct from auth.uid() or p_period is distinct from veyrost_vrc.current_period() then
  raise exception 'vrc_auth_required' using errcode='28000';
 end if;
 select veyrost_vrc.mailbox_key(u.email) into k from auth.users u
 where u.id=p_user and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=now()) and u.deleted_at is null;
 if k is null then raise exception 'vrc_auth_required' using errcode='28000'; end if;
 -- Serialize ownership changes; existing legitimate wallets keep their balances.
 insert into veyrost_vrc.mailbox_claims(mailbox_key,user_id,last_period) values(k,p_user,p_period)
 on conflict(mailbox_key) do update set user_id=excluded.user_id,last_period=excluded.last_period
 where veyrost_vrc.mailbox_claims.user_id=excluded.user_id
    or (veyrost_vrc.mailbox_claims.user_id is null and veyrost_vrc.mailbox_claims.last_period<excluded.last_period);
 select user_id into owner_id from veyrost_vrc.mailbox_claims where mailbox_key=k;
 if owner_id is distinct from p_user then raise exception 'vrc_identity_already_used' using errcode='P0001'; end if;
 -- Retain deleted-account claims only through the current allowance period.
 delete from veyrost_vrc.mailbox_claims where mailbox_key in (
  select mailbox_key from veyrost_vrc.mailbox_claims where user_id is null and last_period<p_period limit 100
 );
end $$;
revoke all on function veyrost_vrc.mailbox_key(text),veyrost_vrc.claim_mailbox(uuid,date) from public,anon,authenticated;
-- Enforce the published lifetime bonus cap, independent of client behavior.
alter table veyrost_vrc.wallets add constraint vrc_bonus_cap check(bonus<=50);
create or replace function veyrost_vrc.sync_wallet(p_user uuid) returns veyrost_vrc.wallets
language plpgsql security definer set search_path='' as $$
declare w veyrost_vrc.wallets; m date:=veyrost_vrc.current_period(); n integer; 
begin
 if p_user is null or p_user is distinct from auth.uid() or not exists(select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null and coalesce(u.is_anonymous,false)=false) then
  raise exception 'vrc_auth_required' using errcode='28000';
 end if;
 perform veyrost_vrc.claim_mailbox(p_user,m);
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
