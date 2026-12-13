\set ON_ERROR_STOP on
-- Disposable database only. No hosted credentials. Compact schema fixture mirrors referenced columns.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE SCHEMA veyrost_vrc;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,phone text,created_at timestamptz,updated_at timestamptz,email_confirmed_at timestamptz,phone_confirmed_at timestamptz,last_sign_in_at timestamptz,raw_user_meta_data jsonb,deleted_at timestamptz,encrypted_password text);
CREATE TABLE auth.identities(user_id uuid REFERENCES auth.users ON DELETE CASCADE,provider text,created_at timestamptz,last_sign_in_at timestamptz,identity_data jsonb);
CREATE TABLE auth.sessions(user_id uuid REFERENCES auth.users ON DELETE CASCADE,created_at timestamptz,updated_at timestamptz,not_after timestamptz,aal text,user_agent text,ip inet,refresh_token_hmac_key text);
CREATE TABLE auth.mfa_factors(user_id uuid REFERENCES auth.users ON DELETE CASCADE,factor_type text,status text,created_at timestamptz,secret text);
CREATE TABLE auth.oauth_consents(user_id uuid REFERENCES auth.users ON DELETE CASCADE,client_id uuid,scopes text,granted_at timestamptz,revoked_at timestamptz);
CREATE TABLE public.orders(id int PRIMARY KEY,customer_id uuid REFERENCES auth.users ON DELETE RESTRICT,order_number text,customer_email text,customer_name text,preferred_contact text,contact_value text,service_type text,project_title text,description text,budget_min numeric,budget_max numeric,budget_currency text,deadline date,status text,customer_message text,privacy_consent_at timestamptz,created_at timestamptz,updated_at timestamptz);
CREATE TABLE public.order_customer_replies(order_id int REFERENCES public.orders ON DELETE CASCADE,customer_id uuid REFERENCES auth.users ON DELETE RESTRICT,body text,created_at timestamptz);
CREATE TABLE public.order_events(order_id int REFERENCES public.orders ON DELETE CASCADE,actor_id uuid REFERENCES auth.users ON DELETE SET NULL,event_type text,status_from text,status_to text,created_at timestamptz,message text);
CREATE TABLE public.order_questionnaires(order_id int REFERENCES public.orders ON DELETE CASCADE,questions jsonb,created_at timestamptz,answered_at timestamptz);
CREATE TABLE public.order_project_releases(order_id int REFERENCES public.orders ON DELETE CASCADE,version int,stage text,feedback text,public_consent bool,public_title text,public_summary text,updated_at timestamptz,published_at timestamptz);
CREATE TABLE public.order_staff(user_id uuid REFERENCES auth.users ON DELETE CASCADE);
CREATE TABLE public.add_cars_listings(id int,seller_id uuid REFERENCES auth.users ON DELETE CASCADE,make text,model text,year int,price numeric,city text,mileage int,description text,photo text,status text,sold bool,created_at timestamptz,updated_at timestamptz);
CREATE TABLE public.studio_projects(owner_id uuid REFERENCES auth.users ON DELETE CASCADE,project_id uuid,name text,slot int,workspace jsonb,revision int,created_at timestamptz,updated_at timestamptz);
CREATE TABLE veyrost_vrc.wallets(user_id uuid REFERENCES auth.users ON DELETE CASCADE,period text,monthly int,bonus int,created_at timestamptz);
CREATE TABLE veyrost_vrc.events(user_id uuid REFERENCES auth.users ON DELETE CASCADE,period text,monthly_delta int,bonus_delta int,created_at timestamptz);
CREATE TABLE veyrost_vrc.mailbox_claims(user_id uuid REFERENCES auth.users ON DELETE SET NULL,mailbox_key text);
CREATE TABLE storage.objects(owner_id text,owner uuid,bucket_id text,name text,created_at timestamptz,updated_at timestamptz);
INSERT INTO auth.users(id,email,encrypted_password,raw_user_meta_data) VALUES
 ('00000000-0000-4000-8000-000000000001','a@example.test','DO_NOT_EXPORT_SECRET','{"full_name":"Alice","token":"DO_NOT_EXPORT_SECRET"}'),
 ('00000000-0000-4000-8000-000000000002','b@example.test','DO_NOT_EXPORT_SECRET','{"full_name":"BOB_PRIVATE_MARKER"}');
INSERT INTO public.orders(id,customer_id,description) VALUES (1,'00000000-0000-4000-8000-000000000001','Alice order'),(2,'00000000-0000-4000-8000-000000000002','BOB_PRIVATE_MARKER');
INSERT INTO public.order_customer_replies(order_id,customer_id,body) VALUES (1,'00000000-0000-4000-8000-000000000001','Alice reply'),(1,'00000000-0000-4000-8000-000000000002','BOB_PRIVATE_MARKER'),(2,'00000000-0000-4000-8000-000000000001','wrong order');
INSERT INTO public.order_events(order_id,actor_id,event_type,message) VALUES (1,'00000000-0000-4000-8000-000000000002','changed','DO_NOT_EXPORT_SECRET'),(2,'00000000-0000-4000-8000-000000000002','BOB_PRIVATE_MARKER','private');
INSERT INTO auth.sessions(user_id,refresh_token_hmac_key) VALUES ('00000000-0000-4000-8000-000000000001','DO_NOT_EXPORT_SECRET');
INSERT INTO auth.mfa_factors(user_id,secret) VALUES ('00000000-0000-4000-8000-000000000001','DO_NOT_EXPORT_SECRET');
INSERT INTO storage.objects(owner_id,name) VALUES ('00000000-0000-4000-8000-000000000001','alice-file'),('00000000-0000-4000-8000-000000000002','BOB_PRIVATE_MARKER');
INSERT INTO storage.objects(owner_id,owner,name) VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','BOB_PRIVATE_MARKER');
INSERT INTO veyrost_vrc.mailbox_claims VALUES ('00000000-0000-4000-8000-000000000001','DO_NOT_EXPORT_SECRET');
INSERT INTO public.studio_projects(owner_id,name,workspace) VALUES ('00000000-0000-4000-8000-000000000002','BOB_PRIVATE_MARKER','{}');
\ir ../supabase/ACCOUNT-PRIVACY-CANDIDATE.sql
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; b uuid:='00000000-0000-4000-8000-000000000002'; exported jsonb; plan jsonb;
BEGIN
  exported:=veyrost_privacy.collect_subject(a);
  IF exported::text LIKE '%BOB_PRIVATE_MARKER%' OR exported::text LIKE '%DO_NOT_EXPORT_SECRET%' OR exported::text LIKE '%wrong order%' THEN RAISE EXCEPTION 'export leaked foreign/secret data'; END IF;
  IF jsonb_array_length(exported->'orders')<>1 OR jsonb_array_length(exported->'replies')<>1 OR jsonb_array_length(exported->'storage_metadata')<>1 THEN RAISE EXCEPTION 'missing owned records'; END IF;
  IF veyrost_privacy.collect_subject(b)::text LIKE '%Alice order%' THEN RAISE EXCEPTION 'reverse isolation failed'; END IF;
  plan:=veyrost_privacy.erasure_preflight(a);
  IF plan->>'automatic_erasure_allowed'<>'false' OR plan#>>'{counts,orders}'<>'1' OR plan#>>'{counts,mailbox_claims}'<>'1' THEN RAISE EXCEPTION 'unsafe erasure plan'; END IF;
  BEGIN
    DELETE FROM auth.users WHERE id=a;
    RAISE EXCEPTION 'order restriction failed';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  IF (SELECT count(*) FROM auth.users)<>2 THEN RAISE EXCEPTION 'subject deleted'; END IF;
  FOR exported IN SELECT jsonb_build_object('role',r) FROM unnest(ARRAY['anon','authenticated','service_role']) r LOOP
    IF has_schema_privilege(exported->>'role','veyrost_privacy','USAGE') OR has_function_privilege(exported->>'role','veyrost_privacy.collect_subject(uuid)','EXECUTE') OR has_function_privilege(exported->>'role','veyrost_privacy.erasure_preflight(uuid)','EXECUTE') THEN RAISE EXCEPTION 'unexpected caller privilege'; END IF;
  END LOOP;
  BEGIN
    PERFORM veyrost_privacy.collect_subject('00000000-0000-4000-8000-000000000003');
    RAISE EXCEPTION 'unknown subject accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $test$;

-- Page collection has an explicit read-only consistent snapshot requirement.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
DO $test$
DECLARE a uuid:='00000000-0000-4000-8000-000000000001'; page jsonb;
BEGIN
 -- Check every declared category against the original explicit projection on a single snapshot.
 DECLARE
  legacy jsonb := veyrost_privacy.collect_subject(a);
  category text;
  expected jsonb;
  actual jsonb;
 BEGIN
  FOREACH category IN ARRAY ARRAY['profile','identities','sessions','mfa','consents','orders','replies','order_status_history','questionnaires','releases','listings','studio','credit_wallets','credit_events','storage_metadata'] LOOP
   expected:=CASE category WHEN 'profile' THEN jsonb_build_array(legacy->'profile')
    WHEN 'credit_wallets' THEN legacy#>'{credits,wallets}'
    WHEN 'credit_events' THEN legacy#>'{credits,events}'
    ELSE legacy->category END;
   actual:=veyrost_privacy.collect_page(a,category,100,0)->'items';
   IF expected IS NULL OR actual IS NULL OR jsonb_array_length(expected)<>jsonb_array_length(actual) OR NOT (expected @> actual AND actual @> expected) THEN RAISE EXCEPTION 'category projection mismatch: %',category; END IF;
   IF actual::text LIKE '%BOB_PRIVATE_MARKER%' OR actual::text LIKE '%DO_NOT_EXPORT_SECRET%' THEN RAISE EXCEPTION 'category leaks data: %',category; END IF;
  END LOOP;
 END;
 page:=veyrost_privacy.collect_structured_snapshot(a);
 IF page->>'structured_database_complete'<>'true' OR page->>'full_export_complete'<>'false' OR page->>'subject'<>a::text OR (SELECT count(*) FROM jsonb_object_keys(page->'data'))<>15 OR page::text LIKE '%BOB_PRIVATE_MARKER%' OR page::text LIKE '%DO_NOT_EXPORT_SECRET%' THEN RAISE EXCEPTION 'structured snapshot boundary failed'; END IF;
 BEGIN
  PERFORM veyrost_privacy.collect_structured_snapshot(a,1,16777216);
  RAISE EXCEPTION 'row budget not enforced';
 EXCEPTION WHEN program_limit_exceeded THEN NULL; END;
 BEGIN
  PERFORM veyrost_privacy.collect_structured_snapshot(a,10000,20);
  RAISE EXCEPTION 'byte budget not enforced';
 EXCEPTION WHEN program_limit_exceeded THEN NULL; END;
 page:=veyrost_privacy.collect_page(a,'orders',1,0);
 IF jsonb_array_length(page->'items')<>1 OR page::text LIKE '%BOB_PRIVATE_MARKER%' OR page->>'next_offset' IS NOT NULL THEN RAISE EXCEPTION 'page isolation failed'; END IF;
 IF jsonb_array_length(veyrost_privacy.collect_page(a,'orders',1,1)->'items')<>0 THEN RAISE EXCEPTION 'unexpected second page'; END IF;
 BEGIN
  PERFORM veyrost_privacy.collect_page(a,'orders',101,0);
  RAISE EXCEPTION 'invalid page accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM veyrost_privacy.collect_page(a,'orders; DROP TABLE auth.users',1,0);
  RAISE EXCEPTION 'unlisted category accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $test$;
COMMIT;
-- Add a separate subject with only product data, and verify B survives.
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-4000-8000-000000000003','c@example.test');
INSERT INTO public.add_cars_listings(id,seller_id,make) VALUES (3,'00000000-0000-4000-8000-000000000003','fixture C'),(4,'00000000-0000-4000-8000-000000000002','fixture B');
INSERT INTO public.studio_projects(owner_id,name,workspace) VALUES ('00000000-0000-4000-8000-000000000003','fixture C','{}');
BEGIN ISOLATION LEVEL SERIALIZABLE;
DO $test$
DECLARE c uuid:='00000000-0000-4000-8000-000000000003'; b uuid:='00000000-0000-4000-8000-000000000002'; plan jsonb; result jsonb;
BEGIN
 plan:=veyrost_privacy.erasure_preflight(c)->'counts';
 BEGIN
  PERFORM veyrost_privacy.erase_owned_product_rows(c,plan,false);
  RAISE EXCEPTION 'unapproved erasure accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM veyrost_privacy.erase_owned_product_rows(c,plan||'{"studio":0}'::jsonb,true);
  RAISE EXCEPTION 'stale erasure accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 result:=veyrost_privacy.erase_owned_product_rows(c,plan,true);
 IF result->>'listings'<>'1' OR result->>'studio'<>'1' OR result->>'account_erased'<>'false' THEN RAISE EXCEPTION 'unexpected receipt'; END IF;
 IF EXISTS(SELECT 1 FROM public.add_cars_listings WHERE seller_id=c) OR EXISTS(SELECT 1 FROM public.studio_projects WHERE owner_id=c) THEN RAISE EXCEPTION 'product erasure failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.add_cars_listings WHERE seller_id=b) OR NOT EXISTS(SELECT 1 FROM public.studio_projects WHERE owner_id=b) OR (SELECT count(*) FROM auth.users)<>3 OR (SELECT count(*) FROM public.orders)<>2 THEN RAISE EXCEPTION 'unrelated rows or identity altered'; END IF;
END $test$;
COMMIT;
\echo PASS: bounded consistent pages and actual scoped product erasure of synthetic subject; other subjects and Auth preserved.

-- Product child FK must block deletion even if not directly related to auth.users.
CREATE UNIQUE INDEX fixture_listings_id ON public.add_cars_listings(id);
CREATE TABLE public.future_listing_child(listing_id int REFERENCES public.add_cars_listings(id) ON DELETE CASCADE);
INSERT INTO public.future_listing_child VALUES (4);
BEGIN ISOLATION LEVEL SERIALIZABLE;
DO $test$
DECLARE b uuid:='00000000-0000-4000-8000-000000000002'; plan jsonb;
BEGIN
 plan:=veyrost_privacy.erasure_preflight(b)->'counts';
 BEGIN
  PERFORM veyrost_privacy.erase_owned_product_rows(b,plan,true);
  RAISE EXCEPTION 'child FK accepted';
 EXCEPTION WHEN object_not_in_prerequisite_state THEN
  IF SQLERRM<>'unclassified_product_child_relation' THEN RAISE; END IF;
 END;
 IF NOT EXISTS(SELECT 1 FROM public.future_listing_child WHERE listing_id=4) THEN RAISE EXCEPTION 'child row lost'; END IF;
END $test$;
COMMIT;
DROP TABLE public.future_listing_child;
DO $test$
DECLARE role_name text;
BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF has_function_privilege(role_name,'veyrost_privacy.collect_page(uuid,text,integer,integer)','EXECUTE') OR has_function_privilege(role_name,'veyrost_privacy.collect_structured_snapshot(uuid,integer,integer)','EXECUTE') OR has_function_privilege(role_name,'veyrost_privacy.erase_owned_product_rows(uuid,jsonb,boolean)','EXECUTE') THEN RAISE EXCEPTION 'new function privilege leak'; END IF;
 END LOOP;
END $test$;
\echo PASS: complete bounded structured snapshot, budgets, child FK protection and restricted functions.
CREATE TABLE public.future_unknown(subject uuid REFERENCES auth.users);
DO $test$ BEGIN
  IF veyrost_privacy.erasure_preflight('00000000-0000-4000-8000-000000000001')#>>'{counts,unclassified_foreign_keys}'<>'1' THEN RAISE EXCEPTION 'unknown dependency not detected'; END IF;
END $test$;
\echo PASS: explicit export projections, A/B isolation, privilege denial, retention blockers, and unknown FK detection.
