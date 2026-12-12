\set ON_ERROR_STOP on
-- This fixture must only run on a disposable, isolated PostgreSQL instance.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA veyrost_ops;
CREATE TABLE public.orders(id integer PRIMARY KEY, customer_id text NOT NULL, status text NOT NULL);
INSERT INTO public.orders VALUES (1,'alice','submitted'), (2,'bob','completed');
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON public.orders FOR SELECT TO authenticated USING (customer_id=current_setting('request.jwt.claim.sub',true));
CREATE POLICY fixture_insert ON public.orders FOR INSERT TO authenticated WITH CHECK (customer_id=current_setting('request.jwt.claim.sub',true));
GRANT SELECT, INSERT ON public.orders TO authenticated;
GRANT INSERT ON public.orders TO anon;
GRANT SELECT, INSERT, UPDATE ON public.orders TO service_role;
\ir ../supabase/ORDER-INTAKE-PAUSE.sql
SET ROLE anon;
DO $test$ BEGIN
  BEGIN
    INSERT INTO public.orders VALUES (3,'guest','submitted');
    RAISE EXCEPTION 'anonymous insert unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    IF SQLERRM <> 'order_intake_paused' THEN RAISE; END IF;
  END;
END $test$;
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = 'alice';
DO $test$ BEGIN
  IF (SELECT count(*) FROM public.orders) <> 1 OR NOT EXISTS (SELECT 1 FROM public.orders WHERE id=1) THEN
    RAISE EXCEPTION 'owner read isolation failed';
  END IF;
  BEGIN
    INSERT INTO public.orders VALUES (4,'alice','submitted');
    RAISE EXCEPTION 'authenticated insert unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    IF SQLERRM <> 'order_intake_paused' THEN RAISE; END IF;
  END;
END $test$;
RESET ROLE;
SET ROLE service_role;
DO $test$ BEGIN
  BEGIN
    INSERT INTO public.orders VALUES (5,'alice','submitted');
    RAISE EXCEPTION 'privileged insert unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    IF SQLERRM <> 'order_intake_paused' THEN RAISE; END IF;
  END;
  UPDATE public.orders SET status='review' WHERE id=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'existing order update failed'; END IF;
END $test$;
RESET ROLE;
DO $test$ BEGIN
  IF (SELECT count(*) FROM public.orders) <> 2
     OR NOT EXISTS (SELECT 1 FROM public.orders WHERE id=1 AND status='review')
     OR NOT EXISTS (SELECT 1 FROM public.orders WHERE id=2 AND status='completed') THEN
    RAISE EXCEPTION 'existing order preservation failed';
  END IF;
END $test$;
\echo PASS: new inserts rejected for three roles; existing owner read isolation, staff update and both records preserved.
