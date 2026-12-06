-- Server-side order submission guard. Runs after prepare_customer_order.
create or replace function veyrost_ops.protect_customer_order_submission()
returns trigger language plpgsql security definer set search_path='' as $guard$
declare v_user uuid:=auth.uid(); v_now timestamptz:=clock_timestamp(); v_contact text; v_ten integer; v_day integer;
begin
 if v_user is null or new.customer_id is distinct from v_user then
  raise exception 'order_auth_required' using errcode='28000';
 end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('veyrost:order:'||v_user::text,0)) then
  raise exception 'order_rate_limited' using errcode='P0001';
 end if;
 new.created_at:=v_now; new.updated_at:=v_now;
 new.project_title:=btrim(new.project_title); new.description:=btrim(new.description);
 new.contact_value:=btrim(new.contact_value); v_contact:=new.contact_value;
 if new.idempotency_key is null or new.idempotency_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
  raise exception 'order_invalid_input' using errcode='23514';
 end if;
 if new.privacy_consent_at is null then raise exception 'order_invalid_input' using errcode='23514'; end if;
 new.privacy_consent_at:=v_now;
 if new.deadline is not null and new.deadline < (v_now at time zone 'Asia/Dushanbe')::date then
  raise exception 'order_invalid_input' using errcode='23514';
 end if;
 if new.budget_min::text in ('NaN','Infinity','-Infinity') or new.budget_max::text in ('NaN','Infinity','-Infinity') then
  raise exception 'order_invalid_input' using errcode='23514';
 end if;
 if not coalesce(case new.preferred_contact
 when 'email' then v_contact ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 when 'telegram' then v_contact ~ '^@?[A-Za-z0-9_]{5,32}$'
 when 'phone' then v_contact ~ '^\+?[0-9 ().-]{7,25}$' and length(regexp_replace(v_contact,'[^0-9]','','g')) between 7 and 15
 else false end,false) then raise exception 'order_invalid_input' using errcode='23514'; end if;
 if exists(select 1 from public.orders o where o.customer_id=v_user and o.idempotency_key=new.idempotency_key) then
  raise exception 'order_already_submitted' using errcode='23505';
 end if;
 select count(*) filter(where o.created_at>=v_now-interval '10 minutes'),count(*)
 into v_ten,v_day from public.orders o where o.customer_id=v_user and o.created_at>=v_now-interval '24 hours';
 if v_ten>=3 or v_day>=10 then raise exception 'order_rate_limited' using errcode='P0001'; end if;
 if exists(select 1 from public.orders o where o.customer_id=v_user and o.created_at>=v_now-interval '10 minutes'
 and o.service_type=new.service_type
 and lower(regexp_replace(btrim(o.project_title),'[[:space:]]+',' ','g'))=lower(regexp_replace(new.project_title,'[[:space:]]+',' ','g'))
 and lower(regexp_replace(btrim(o.description),'[[:space:]]+',' ','g'))=lower(regexp_replace(new.description,'[[:space:]]+',' ','g'))) then
  raise exception 'order_duplicate_request' using errcode='P0001';
 end if;
 return new;
end;
$guard$;
revoke all on function veyrost_ops.protect_customer_order_submission() from public,anon,authenticated;
create trigger z_protect_customer_order_submission before insert on public.orders for each row execute function veyrost_ops.protect_customer_order_submission();
