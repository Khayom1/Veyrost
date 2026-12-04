
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.order_staff (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null default 'owner' check(role in ('owner','operator')),
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(), order_number text unique,
 customer_id uuid not null references auth.users(id) on delete restrict,
 customer_email text not null,
 customer_name text not null check(char_length(btrim(customer_name)) between 2 and 120),
 preferred_contact text not null default 'email' check(preferred_contact in ('email','telegram','phone')),
 contact_value text not null check(char_length(btrim(contact_value)) between 3 and 180),
 service_type text not null check(service_type in ('website','web_app','mobile_app','telegram_bot','automation_ai','design','audit','other')),
 project_title text not null check(char_length(btrim(project_title)) between 3 and 140),
 description text not null check(char_length(btrim(description)) between 30 and 5000),
 budget_min numeric(12,2), budget_max numeric(12,2),
 budget_currency text not null default 'TJS' check(budget_currency in ('TJS','USD')),
 deadline date,
 status text not null default 'submitted' check(status in ('submitted','reviewing','accepted','in_progress','awaiting_customer','completed','rejected','cancelled')),
 assigned_agent text not null default 'GPT-01', work_item_id uuid,
 customer_message text not null default '', idempotency_key text not null,
 privacy_consent_at timestamptz not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 constraint orders_budget_range check((budget_min is null or budget_min>=0) and (budget_max is null or budget_max>=0) and (budget_min is null or budget_max is null or budget_max>=budget_min)),
 constraint orders_idempotency_key_unique unique(customer_id,idempotency_key)
);
create table if not exists public.order_events (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 event_type text not null check(event_type in ('submitted','status_changed','message')),
 status_from text, status_to text, message text not null default '', created_at timestamptz not null default now()
);
create index if not exists orders_customer_created_idx on public.orders(customer_id,created_at desc);
create index if not exists orders_status_created_idx on public.orders(status,created_at desc);
create index if not exists order_events_order_created_idx on public.order_events(order_id,created_at asc);
alter table public.order_staff enable row level security;
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
drop policy if exists "order_staff_read_self" on public.order_staff;
create policy "order_staff_read_self" on public.order_staff for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists "orders_read_customer_or_staff" on public.orders;
create policy "orders_read_customer_or_staff" on public.orders for select to authenticated using(
 customer_id=(select auth.uid()) or exists(select 1 from public.order_staff s where s.user_id=(select auth.uid()) and s.is_active=true)
);
drop policy if exists "orders_submit_own" on public.orders;
create policy "orders_submit_own" on public.orders for insert to authenticated with check(customer_id=(select auth.uid()) and status='submitted' and assigned_agent='GPT-01');
drop policy if exists "orders_staff_update" on public.orders;
create policy "orders_staff_update" on public.orders for update to authenticated
using(exists(select 1 from public.order_staff s where s.user_id=(select auth.uid()) and s.is_active=true))
with check(exists(select 1 from public.order_staff s where s.user_id=(select auth.uid()) and s.is_active=true));
drop policy if exists "order_events_read_related" on public.order_events;
create policy "order_events_read_related" on public.order_events for select to authenticated using(
 exists(select 1 from public.orders o where o.id=order_id and
  (o.customer_id=(select auth.uid()) or exists(select 1 from public.order_staff s where s.user_id=(select auth.uid()) and s.is_active=true)))
);
grant select on public.order_staff to authenticated;
grant select,insert,update on public.orders to authenticated;
grant select on public.order_events to authenticated;
revoke insert,update,delete on public.order_staff from anon,authenticated;
revoke insert,update,delete on public.order_events from anon,authenticated;
revoke delete on public.orders from anon,authenticated;
revoke all on public.order_staff,public.orders,public.order_events from anon;

create or replace function veyrost_ops.provision_order_owner()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if lower(coalesce(new.email,''))='prafessorittiloot@gmail.com' and new.email_confirmed_at is not null then
  insert into public.order_staff(user_id,role,is_active) values(new.id,'owner',true)
  on conflict(user_id) do update set role='owner',is_active=true;
 end if;
 return new;
end; $$;
drop trigger if exists veyrost_provision_order_owner on auth.users;
create trigger veyrost_provision_order_owner after insert or update of email,email_confirmed_at on auth.users
for each row execute function veyrost_ops.provision_order_owner();

create or replace function veyrost_ops.prepare_customer_order()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_email text;
begin
 if auth.uid() is null then raise exception 'authentication_required' using errcode='28000'; end if;
 select u.email into v_email from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null;
 if v_email is null then raise exception 'email_confirmation_required' using errcode='28000'; end if;
 new.id:=coalesce(new.id,gen_random_uuid());
 new.order_number:='VYR-'||to_char(now() at time zone 'Asia/Dushanbe','YYYYMMDD')||'-'||upper(substr(replace(new.id::text,'-',''),1,6));
 new.customer_id:=auth.uid(); new.customer_email:=lower(v_email); new.status:='submitted'; new.assigned_agent:='GPT-01';
 new.work_item_id:=null; new.customer_message:=''; new.updated_at:=now();
 if new.privacy_consent_at is null then raise exception 'privacy_consent_required' using errcode='23514'; end if;
 if new.idempotency_key is null or char_length(new.idempotency_key)<12 or char_length(new.idempotency_key)>100 then raise exception 'invalid_idempotency_key' using errcode='23514'; end if;
 return new;
end; $$;

create or replace function veyrost_ops.enqueue_customer_order()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_work_item_id uuid;
begin
 insert into veyrost_ops.work_items(task_type,title,description,status,priority,assigned_agent,created_by,source_system,source_ref,github_repo,idempotency_key,payload)
 values('customer','Customer order '||new.order_number,
 'Review the customer request, confirm scope and feasibility, then provide a clear response and execute only after acceptance.',
 'queued',95,'GPT-01',new.customer_id::text,'customer_portal',new.id::text,'Khayom1/Veyrost','order:'||new.id::text,
 jsonb_build_object('order_id',new.id,'order_number',new.order_number,'customer_id',new.customer_id))
 returning id into v_work_item_id;
 update public.orders set work_item_id=v_work_item_id where id=new.id;
 insert into public.order_events(order_id,actor_id,event_type,status_to,message)
 values(new.id,new.customer_id,'submitted','submitted','Your request was received and added to the review queue.');
 return new;
end; $$;

create or replace function veyrost_ops.record_order_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_type text; v_message text;
begin
 if new.status is distinct from old.status then
  if not ((old.status='submitted' and new.status in ('reviewing','accepted','rejected','awaiting_customer','cancelled')) or
   (old.status='reviewing' and new.status in ('accepted','rejected','awaiting_customer','cancelled')) or
   (old.status='accepted' and new.status in ('in_progress','awaiting_customer','cancelled')) or
   (old.status='in_progress' and new.status in ('awaiting_customer','completed','cancelled')) or
   (old.status='awaiting_customer' and new.status in ('reviewing','in_progress','cancelled'))) then
   raise exception 'invalid_order_status_transition' using errcode='23514';
  end if;
  v_type:='status_changed';
 elsif new.customer_message is distinct from old.customer_message and new.customer_message<>'' then v_type:='message';
 else return new;
 end if;
 v_message:=case
  when new.customer_message is distinct from old.customer_message and new.customer_message<>'' then new.customer_message
  when new.status='reviewing' then 'Your request is being reviewed.'
  when new.status='accepted' then 'Your request has been accepted.'
  when new.status='in_progress' then 'Work on your request has started.'
  when new.status='awaiting_customer' then 'We need additional information from you.'
  when new.status='completed' then 'Your request is marked as completed.'
  when new.status='rejected' then 'We cannot take on this request at this time.'
  when new.status='cancelled' then 'This request was cancelled.'
  else 'Your request status was updated.' end;
 insert into public.order_events(order_id,actor_id,event_type,status_from,status_to,message)
 values(new.id,auth.uid(),v_type,old.status,new.status,v_message);
 new.updated_at:=now(); return new;
end; $$;
drop trigger if exists prepare_customer_order on public.orders;
create trigger prepare_customer_order before insert on public.orders for each row execute function veyrost_ops.prepare_customer_order();
drop trigger if exists enqueue_customer_order on public.orders;
create trigger enqueue_customer_order after insert on public.orders for each row execute function veyrost_ops.enqueue_customer_order();
drop trigger if exists record_order_change on public.orders;
create trigger record_order_change before update of status,customer_message on public.orders for each row execute function veyrost_ops.record_order_change();
revoke all on function veyrost_ops.provision_order_owner() from public,anon,authenticated;
revoke all on function veyrost_ops.prepare_customer_order() from public,anon,authenticated;
revoke all on function veyrost_ops.enqueue_customer_order() from public,anon,authenticated;
revoke all on function veyrost_ops.record_order_change() from public,anon,authenticated;
