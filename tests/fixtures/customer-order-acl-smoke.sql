-- Tests the actual current server-only migration on synthetic A/B records.
set role authenticated;
do $$
declare owner uuid; visible uuid; expected_staff integer;
begin
 for owner in select unnest(array['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002']::uuid[]) loop
  perform set_config('fixture.uid',owner::text,false);
  if (select count(id) from public.orders)<>1 then raise exception 'customer order isolation failed'; end if;
  if exists(select id from public.orders where customer_id<>owner) then raise exception 'unexpected order owner'; end if;
  if exists(select user_id from public.order_staff where user_id<>owner) then raise exception 'staff row isolation failed'; end if;
  expected_staff := case when owner='00000000-0000-0000-0000-000000000001'::uuid then 1 else 0 end;
  if (select count(user_id) from public.order_staff)<>expected_staff then raise exception 'staff visibility contract failed'; end if;
  select id into visible from public.orders;
  if (select count(order_id) from public.order_events)<>1 or exists(select order_id from public.order_events where order_id<>visible) then raise exception 'event isolation failed'; end if;
 end loop;
 perform set_config('fixture.uid','',false);
 if (select count(id) from public.orders)<>0 then raise exception 'missing owner not denied'; end if;
end $$;
reset role;
do $$
begin
 if has_table_privilege('anon','public.order_staff','SELECT') or
 has_table_privilege('authenticated','public.order_staff','UPDATE') or
 has_table_privilege('authenticated','public.order_staff','TRUNCATE') or
 not has_table_privilege('authenticated','public.order_staff','SELECT') or
 has_column_privilege('authenticated','public.orders','status','UPDATE') or
 has_column_privilege('authenticated','public.orders','customer_id','INSERT') or
 has_column_privilege('anon','public.orders','id','SELECT') or
 has_column_privilege('authenticated','public.order_events','message','INSERT') then
 raise exception 'customer operation privilege exceeds contract';
 end if;
end $$;
-- Newly created objects must require explicit public API grants.
create sequence public.fixture_default_sequence;
create function public.fixture_default_function() returns integer language sql as $$select 1$$;
do $$
begin
 if has_sequence_privilege('anon','public.fixture_default_sequence','USAGE') or
 has_sequence_privilege('authenticated','public.fixture_default_sequence','USAGE') or
 has_function_privilege('anon','public.fixture_default_function()','EXECUTE') or
 has_function_privilege('authenticated','public.fixture_default_function()','EXECUTE') then
 raise exception 'future object ACL not fail-closed'; end if;
end $$;

-- The historical table-default revocation must also apply to future tables.
create table public.fixture_default_table(id integer);
do $$
begin
 if has_table_privilege('anon','public.fixture_default_table','SELECT') or
 has_table_privilege('authenticated','public.fixture_default_table','SELECT') or
 has_table_privilege('authenticated','public.fixture_default_table','TRUNCATE') then
 raise exception 'future table ACL not fail-closed';
 end if;
end $$;
