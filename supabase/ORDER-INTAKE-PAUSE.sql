-- Reviewed rollout script (not applied by static website deployment).
-- Run only against the intended database after isolated verification.
BEGIN;
CREATE OR REPLACE FUNCTION veyrost_ops.reject_new_customer_orders()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $pause$
BEGIN
  RAISE EXCEPTION 'order_intake_paused' USING ERRCODE = '55000';
END;
$pause$;
REVOKE ALL ON FUNCTION veyrost_ops.reject_new_customer_orders() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS reject_new_customer_orders ON public.orders;
CREATE TRIGGER reject_new_customer_orders
BEFORE INSERT ON public.orders
FOR EACH STATEMENT EXECUTE FUNCTION veyrost_ops.reject_new_customer_orders();
COMMIT;
-- Existing SELECT/UPDATE/DELETE grants, RLS and record data are unchanged.
-- Reopening requires owner approval and a separate reviewed migration to remove the trigger.
