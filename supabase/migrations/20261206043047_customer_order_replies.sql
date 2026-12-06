-- Customer replies are independent of official order events.
create table public.order_customer_replies (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id) on delete cascade,
 customer_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
 client_key uuid not null,
 body text not null check (char_length(btrim(body)) between 10 and 3000),
 created_at timestamptz not null default now(),
 unique(customer_id,client_key)
);
create index order_customer_replies_order_idx on public.order_customer_replies(order_id,created_at);
create index order_customer_replies_customer_idx on public.order_customer_replies(customer_id,created_at);
alter table public.order_customer_replies enable row level security;
revoke all on public.order_customer_replies from public,anon,authenticated;
grant select(order_id,client_key,body,created_at),insert(order_id,client_key,body) on public.order_customer_replies to authenticated;
grant select,insert on public.order_customer_replies to service_role;
create policy customer_reply_read_own on public.order_customer_replies for select to authenticated using(customer_id=(select auth.uid()));
create policy customer_reply_insert_own on public.order_customer_replies for insert to authenticated with check(customer_id=(select auth.uid()));
create function veyrost_ops.validate_customer_reply() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); current_status text; owner_id uuid;
begin
 if u is null or not exists(select 1 from auth.users where id=u and email_confirmed_at is not null) then raise exception 'reply_unavailable' using errcode='P0001'; end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('veyrost:reply:'||u::text,0)) then raise exception 'reply_rate_limited' using errcode='P0001'; end if;
 select customer_id,status into owner_id,current_status from public.orders where id=new.order_id and customer_id=u for update;
 if not found then raise exception 'reply_unavailable' using errcode='P0001'; end if;
 if exists(select 1 from public.order_customer_replies where customer_id=u and client_key=new.client_key) then raise exception 'reply_already_sent' using errcode='23505'; end if;
 if current_status<>'awaiting_customer' then raise exception 'reply_unavailable' using errcode='P0001'; end if;
 if (select count(*) from public.order_customer_replies where customer_id=u and created_at>=clock_timestamp()-interval '10 minutes')>=3 or (select count(*) from public.order_customer_replies where customer_id=u and created_at>=clock_timestamp()-interval '24 hours')>=15 then raise exception 'reply_rate_limited' using errcode='P0001'; end if;
 new.customer_id:=u; new.created_at:=clock_timestamp(); new.body:=btrim(new.body);
 return new;
end; $$;
create function veyrost_ops.receive_customer_reply() returns trigger language plpgsql security definer set search_path='' as $$
begin
 -- Only the server chooses the next status and the official acknowledgement.
 update public.orders set status='reviewing',customer_message='Additional information received. Your reply is queued for review.' where id=new.order_id and customer_id=new.customer_id and status='awaiting_customer';
 if not found then raise exception 'reply_unavailable' using errcode='P0001'; end if;
 return new;
end; $$;
revoke all on function veyrost_ops.validate_customer_reply(),veyrost_ops.receive_customer_reply() from public,anon,authenticated;
create trigger validate_customer_reply before insert on public.order_customer_replies for each row execute function veyrost_ops.validate_customer_reply();
create trigger receive_customer_reply after insert on public.order_customer_replies for each row execute function veyrost_ops.receive_customer_reply();
notify pgrst,'reload schema';
