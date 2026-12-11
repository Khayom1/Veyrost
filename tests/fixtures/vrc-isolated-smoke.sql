-- Exercise real VRC migrations on synthetic data, not the production order-preparation trigger.
set role authenticated;
do $$
declare first jsonb; again jsonb; other jsonb;
begin
 perform set_config('fixture.uid','00000000-0000-0000-0000-000000000001',false);
 first:=public.vrc_wallet();again:=public.vrc_wallet();
 if (first->>'balance')::int<>120 or first is distinct from again then raise exception 'wallet initialization is not idempotent';end if;
 perform set_config('fixture.uid','00000000-0000-0000-0000-000000000002',false);
 other:=public.vrc_wallet();
 if (other->>'balance')::int<>120 then raise exception 'separate wallet initialization failed';end if;
end $$;
reset role;
-- The fixture owner supplies the verified customer ID and exercises the real ledger trigger.
select set_config('fixture.uid','00000000-0000-0000-0000-000000000001',false);
insert into public.orders(id,customer_id,idempotency_key,project_title,status)
 values('00000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-000000000001','fixture-order-001','fixture request','submitted');
do $$
begin
 if (select monthly+bonus from veyrost_vrc.wallets where user_id=auth.uid())<>100 then raise exception 'request debit incorrect';end if;
 if (select monthly+bonus from veyrost_vrc.wallets where user_id='00000000-0000-0000-0000-000000000002')<>120 then raise exception 'unrelated wallet changed';end if;
end $$;
update public.orders set status='rejected' where id='00000000-0000-0000-0000-000000000033';
update public.orders set status='reviewing' where id='00000000-0000-0000-0000-000000000033';
update public.orders set status='rejected' where id='00000000-0000-0000-0000-000000000033';
do $$
begin
 if (select monthly+bonus from veyrost_vrc.wallets where user_id=auth.uid())<>120 then raise exception 'refund did not remain idempotent';end if;
 if (select count(*) from veyrost_vrc.events where user_id=auth.uid() and event_key like 'refund:%')<>1 then raise exception 'duplicate ledger refund';end if;
end $$;
