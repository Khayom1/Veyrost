-- Customer orders are owned by VEYROST, not assigned to AI agents.
ALTER TABLE public.orders ALTER COLUMN assigned_agent SET DEFAULT 'VEYROST';
ALTER POLICY orders_submit_own ON public.orders WITH CHECK (
  customer_id = (SELECT auth.uid()) AND status = 'submitted' AND assigned_agent = 'VEYROST'
);
DO $migration$
DECLARE f text;
BEGIN
  f := pg_get_functiondef('veyrost_ops.prepare_customer_order()'::regprocedure);
  IF position('new.assigned_agent := ''GPT-01'';' in f) = 0 THEN
    RAISE EXCEPTION 'unexpected_prepare_customer_order_definition';
  END IF;
  EXECUTE replace(f, 'new.assigned_agent := ''GPT-01'';', 'new.assigned_agent := ''VEYROST'';');
  f := pg_get_functiondef('veyrost_ops.enqueue_customer_order()'::regprocedure);
  IF position('''GPT-01'',' in f) = 0 THEN
    RAISE EXCEPTION 'unexpected_enqueue_customer_order_definition';
  END IF;
  EXECUTE replace(f, '''GPT-01'',', 'NULL,');
  f := pg_get_functiondef('veyrost_ops.claim_next_work_item(text,integer)'::regprocedure);
  IF position('where status = ''queued''' in f) = 0 THEN
    RAISE EXCEPTION 'unexpected_claim_next_work_item_definition';
  END IF;
  EXECUTE replace(f, 'where status = ''queued''', 'where status = ''queued'' and source_system <> ''customer_portal''');
END;
$migration$;
UPDATE public.orders SET assigned_agent = 'VEYROST' WHERE assigned_agent <> 'VEYROST';
UPDATE veyrost_ops.work_items SET assigned_agent = NULL, updated_at = now()
WHERE source_system = 'customer_portal' AND assigned_agent IS NOT NULL;
ALTER TABLE public.orders ADD CONSTRAINT orders_managed_by_veyrost CHECK (assigned_agent = 'VEYROST');
ALTER TABLE veyrost_ops.work_items ADD CONSTRAINT customer_portal_no_ai_assignment
CHECK (source_system <> 'customer_portal' OR assigned_agent IS NULL);
