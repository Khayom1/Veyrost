-- Read-only regression checks; run as database owner after VRC migrations.
-- No customer data or mutations. Every passed column must be true.
WITH checks AS (
 SELECT 'private_tables_rls' AS test, count(*)=3 AND coalesce(bool_and(c.relrowsecurity),false) AS passed
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='veyrost_vrc' AND c.relkind='r' AND c.relname IN ('wallets','events','mailbox_claims')
 UNION ALL
 SELECT 'no_client_table_access', bool_and(NOT has_table_privilege(r,t,p))
 FROM unnest(ARRAY['anon','authenticated']) r
 CROSS JOIN unnest(ARRAY['veyrost_vrc.wallets','veyrost_vrc.events','veyrost_vrc.mailbox_claims']) t
 CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
 UNION ALL
 SELECT 'no_client_column_access', bool_and(NOT has_any_column_privilege(r,t,p))
 FROM unnest(ARRAY['anon','authenticated']) r
 CROSS JOIN unnest(ARRAY['veyrost_vrc.wallets','veyrost_vrc.events','veyrost_vrc.mailbox_claims']) t
 CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) p
 UNION ALL
 SELECT 'rpc_permissions', NOT has_function_privilege('anon','public.vrc_wallet()','EXECUTE')
 AND has_function_privilege('authenticated','public.vrc_wallet()','EXECUTE')
 UNION ALL
 SELECT 'internal_function_permissions', count(*)=6 AND bool_and(NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='veyrost_vrc' AND p.proname IN ('charge_order','refund_rejected_order','sync_wallet','claim_mailbox','current_period','mailbox_key')
 UNION ALL
 SELECT 'snapshot_permissions', NOT has_function_privilege('anon','veyrost_vrc.wallet_snapshot()','EXECUTE') AND has_function_privilege('authenticated','veyrost_vrc.wallet_snapshot()','EXECUTE')
 UNION ALL
 SELECT 'order_triggers_enabled', count(*)=2 AND bool_and(tgenabled IN ('O','A'))
 FROM pg_trigger WHERE tgrelid='public.orders'::regclass AND tgname IN ('vrc_charge_order','vrc_refund_rejected_order')
 UNION ALL
 SELECT 'order_idempotency', EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.orders'::regclass AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE (customer_id, idempotency_key)')
 UNION ALL
 SELECT 'ledger_idempotency', EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='veyrost_vrc.events'::regclass AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (user_id, event_key)')
 UNION ALL
 SELECT 'no_client_order_status_update', NOT has_column_privilege('authenticated','public.orders','status','UPDATE') AND NOT has_column_privilege('authenticated','public.orders','customer_id','UPDATE')
 UNION ALL
 SELECT 'gmail_alias_normalization', veyrost_vrc.mailbox_key('fixture.name+test@gmail.com')=veyrost_vrc.mailbox_key('fixturename@googlemail.com')
 UNION ALL
 SELECT 'other_provider_distinct', veyrost_vrc.mailbox_key('fixture.name+test@example.invalid')<>veyrost_vrc.mailbox_key('fixturename@example.invalid')
 UNION ALL
 SELECT 'mailbox_case_and_space', veyrost_vrc.mailbox_key(' FIXTURE@example.invalid ')=veyrost_vrc.mailbox_key('fixture@example.invalid')
 UNION ALL
 SELECT 'dushanbe_period', veyrost_vrc.current_period()=date_trunc('month',now() AT TIME ZONE 'Asia/Dushanbe')::date
)
SELECT test, passed FROM checks ORDER BY test;
