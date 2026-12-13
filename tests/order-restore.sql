\set ON_ERROR_STOP on
-- Use only after restoring the synthetic order-intake-pause.sql database.
BEGIN READ ONLY;
DO $check$ BEGIN
  IF current_database() <> 'veyrost_restore_fixture' OR
     (SELECT count(*) FROM public.orders) <> 2 OR
     NOT EXISTS (SELECT 1 FROM public.orders WHERE id=1 AND customer_id='alice' AND status='review') OR
     NOT EXISTS (SELECT 1 FROM public.orders WHERE id=2 AND customer_id='bob' AND status='completed')
  THEN RAISE EXCEPTION 'Unexpected restore target or order data'; END IF;
END $check$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'alice';
DO $check$ BEGIN
  IF (SELECT array_agg(id) FROM public.orders) IS DISTINCT FROM ARRAY[1]
  THEN RAISE EXCEPTION 'Restored owner A isolation failed'; END IF;
END $check$;
SET LOCAL request.jwt.claim.sub = 'bob';
DO $check$ BEGIN
  IF (SELECT array_agg(id) FROM public.orders) IS DISTINCT FROM ARRAY[2]
  THEN RAISE EXCEPTION 'Restored owner B isolation failed'; END IF;
END $check$;
SET LOCAL request.jwt.claim.sub = 'unrelated';
DO $check$ BEGIN
  IF EXISTS (SELECT 1 FROM public.orders)
  THEN RAISE EXCEPTION 'Unexpected access to restored history'; END IF;
END $check$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE service_role;
DO $check$ BEGIN
  BEGIN
    INSERT INTO public.orders VALUES (3,'alice','submitted');
    RAISE EXCEPTION 'Restored intake accepted a new order';
  EXCEPTION WHEN SQLSTATE '55000' THEN
    IF SQLERRM <> 'order_intake_paused' THEN RAISE; END IF;
  END;
END $check$;
ROLLBACK;
\echo PASS restored history, A/B isolation, unrelated user denial and paused intake
