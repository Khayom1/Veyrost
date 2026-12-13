\set ON_ERROR_STOP on
-- Local Supabase CLI stack only. Load the actual customer, reply and staff policies.
create schema veyrost_ops;
\ir ../supabase/migrations/20261204230000_create_customer_order_portal.sql
\ir ../supabase/migrations/20261206041129_customer_portal_server_only_updates.sql
\ir ../supabase/migrations/20261206041641_protect_order_submission_from_spam.sql
\ir ../supabase/migrations/20261206043047_customer_order_replies.sql
\ir ../supabase/migrations/20261206052813_single_active_order_and_moderated_questionnaires.sql
\ir ../supabase/migrations/20261206054546_questionnaire_only_after_review.sql
\ir ../supabase/migrations/20261206055304_add_cars_shared_catalog.sql
\ir ../supabase/migrations/20261206062227_hosted_project_release_workflow.sql
\ir ../supabase/migrations/20261206062326_hosted_release_paths_and_staff_queue.sql
\ir ../supabase/migrations/20261206062609_hosting_capacity_indicators.sql
\ir ../supabase/migrations/20261206064942_catalog_owner_privacy_and_index.sql
\ir ../supabase/migrations/20261206065247_hide_catalog_seller_identifiers.sql
\ir ../studio/schema-candidate.sql
\ir ../supabase/ORDER-INTAKE-PAUSE.sql
\ir ../supabase/ACCOUNT-PRODUCT-BOUNDARY.sql
begin;
-- Seed pre-existing orders without executing external work-queue triggers.
insert into auth.users(id,email,email_confirmed_at)
select id, id::text||'@example.invalid', now()
from unnest(array['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333']::uuid[]) id;
insert into public.order_staff(user_id,role) values('33333333-3333-4333-8333-333333333333','operator');
alter table public.orders disable trigger user;
insert into public.orders(customer_id,customer_email,customer_name,contact_value,service_type,project_title,description,idempotency_key,privacy_consent_at)
select id,email,'Fixture',email,'other','Example',repeat('a',32),id::text,now() from auth.users where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
alter table public.orders enable trigger user;
insert into public.studio_projects(owner_id,slot,name,workspace)
select customer_id,1,'Fixture','{"name":"Fixture","files":[]}'::jsonb from public.orders;
create policy fixture_storage_read on storage.objects for select to authenticated using (bucket_id='isolated-fixture');
insert into storage.buckets(id,name) values('isolated-fixture','isolated-fixture');
insert into storage.objects(bucket_id,name) values('isolated-fixture','example.txt');
set local role authenticated;
do $test$
declare sub text;
begin
 foreach sub in array array['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'] loop
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sub,'role','authenticated','aal','aal2')::text,true);
  perform account_guard.require_direct_session();
  if (select count(id) from public.orders)<>1 or exists(select id from public.orders where customer_id<>auth.uid()) then raise exception 'wrong customer data'; end if;
  if (select count(*) from public.studio_projects)<>1 or exists(select from public.studio_projects where owner_id<>auth.uid()) then
   raise exception 'Studio owner isolation failed';
  end if;
  begin perform public.moderator_order_queue(); raise exception 'customer read staff queue'; exception when insufficient_privilege then null; end;
  begin update public.orders set status='accepted'; raise exception 'customer wrote official status'; exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal1"}',true);
 begin perform public.moderator_order_queue(); raise exception 'staff without MFA'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","aal":"aal2"}',true);
 if jsonb_array_length(public.moderator_order_queue())<>2 then raise exception 'staff queue unavailable'; end if;
 if not exists(select 1 from storage.objects where bucket_id='isolated-fixture') then raise exception 'storage fixture unavailable'; end if;
 perform set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal2","client_id":"other-product"}',true);
 update public.studio_projects set revision=revision+1;
 if found or exists(select from public.studio_projects) then raise exception 'delegated Studio access'; end if;
 if exists(select id from public.orders) or exists(select 1 from storage.objects) then raise exception 'delegated read'; end if;
 begin perform account_guard.require_direct_session(); raise exception 'delegated RPC'; exception when insufficient_privilege then null; end;
end $test$;
reset role;
rollback;
