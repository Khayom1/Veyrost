-- One non-terminal order per account, enforced even for concurrent API requests.
create unique index orders_one_active_per_customer on public.orders(customer_id)
where status not in ('completed','cancelled','rejected');
create function veyrost_ops.enforce_single_active_order() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.orders o where o.customer_id=new.customer_id and o.status not in ('completed','cancelled','rejected')) then
  raise exception 'order_active_exists' using errcode='P0001';
 end if;
 return new;
end; $$;
revoke all on function veyrost_ops.enforce_single_active_order() from public,anon,authenticated;
create trigger zz_enforce_single_active_order before insert on public.orders for each row execute function veyrost_ops.enforce_single_active_order();

-- A moderator can request a single consolidated, order-specific questionnaire.
create table public.order_questionnaires(
 order_id uuid primary key references public.orders(id) on delete cascade,
 questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 5),
 created_at timestamptz not null default now(),
 answered_at timestamptz
);
alter table public.order_questionnaires enable row level security;
revoke all on public.order_questionnaires from public,anon,authenticated;
grant select(order_id,questions,created_at,answered_at) on public.order_questionnaires to authenticated;
grant select,insert,update on public.order_questionnaires to service_role;
create policy questionnaire_read_own on public.order_questionnaires for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())));

create function veyrost_ops.check_questionnaire_reply() returns trigger language plpgsql security definer set search_path='' as $$
declare q jsonb; a jsonb; item jsonb;
begin
 select questions into q from public.order_questionnaires where order_id=new.order_id and answered_at is null;
 if not found then return new; end if;
 begin a:=new.body::jsonb; exception when others then raise exception 'questionnaire_required' using errcode='P0001'; end;
 if jsonb_typeof(a) is distinct from 'array' then raise exception 'questionnaire_required' using errcode='P0001'; end if;
 if jsonb_array_length(a)<>jsonb_array_length(q) then raise exception 'questionnaire_required' using errcode='P0001'; end if;
 for item in select value from jsonb_array_elements(a) loop
  if jsonb_typeof(item) is distinct from 'string' or char_length(btrim(item#>>'{}')) not between 1 and 450 then raise exception 'questionnaire_required' using errcode='P0001'; end if;
 end loop;
 return new;
end; $$;
create function veyrost_ops.mark_questionnaire_answered() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.order_questionnaires set answered_at=clock_timestamp() where order_id=new.order_id and answered_at is null;
 return new;
end; $$;
revoke all on function veyrost_ops.check_questionnaire_reply(),veyrost_ops.mark_questionnaire_answered() from public,anon,authenticated;
create trigger z_check_questionnaire_reply before insert on public.order_customer_replies for each row execute function veyrost_ops.check_questionnaire_reply();
create trigger z_mark_questionnaire_answered after insert on public.order_customer_replies for each row execute function veyrost_ops.mark_questionnaire_answered();

-- Separate staff boundary. No customer grants on official messages/status.
create schema veyrost_moderation;
revoke all on schema veyrost_moderation from public,anon,authenticated;
grant usage on schema veyrost_moderation to authenticated;
create function veyrost_moderation.require_staff() returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or coalesce(auth.jwt()->>'aal','')<>'aal2' or not exists(select 1 from public.order_staff where user_id=u and is_active and role in ('owner','operator')) then
  raise exception 'moderator_access_required' using errcode='42501';
 end if;
 return u;
end; $$;
create function veyrost_moderation.queue() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff();
begin
 return coalesce((select jsonb_agg(to_jsonb(x)) from (
 select o.id,o.project_title,o.description,o.service_type,o.status,o.created_at,o.updated_at,o.customer_message,
 (select r.body from public.order_customer_replies r where r.order_id=o.id order by r.created_at desc limit 1) as latest_reply,
 (select q.questions from public.order_questionnaires q where q.order_id=o.id) as questions,
 (select q.answered_at from public.order_questionnaires q where q.order_id=o.id) as answered_at
 from public.orders o where o.customer_id<>u and o.status not in ('completed','cancelled','rejected') order by o.created_at limit 100
 ) x),'[]'::jsonb);
end; $$;
create function veyrost_moderation.review(p_order uuid,p_expected timestamptz,p_action text,p_message text,p_questions jsonb default null) returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff(); old_status text; new_status text; item jsonb;
begin
 select status into old_status from public.orders where id=p_order and customer_id<>u and updated_at=p_expected for update;
 if not found then raise exception 'moderator_order_unavailable' using errcode='P0001'; end if;
 if p_message is null or char_length(btrim(p_message)) not between 10 and 1500 then raise exception 'moderator_message_invalid' using errcode='P0001'; end if;
 if p_action='questionnaire' then
  if old_status not in ('submitted','reviewing','accepted','in_progress','awaiting_customer') or exists(select 1 from public.order_questionnaires where order_id=p_order) then raise exception 'questionnaire_already_created' using errcode='P0001'; end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then raise exception 'moderator_questions_invalid' using errcode='P0001'; end if;
  if jsonb_array_length(p_questions) not between 1 and 5 then raise exception 'moderator_questions_invalid' using errcode='P0001'; end if;
  for item in select value from jsonb_array_elements(p_questions) loop
   if jsonb_typeof(item) is distinct from 'string' or char_length(btrim(item#>>'{}')) not between 5 and 200 then raise exception 'moderator_questions_invalid' using errcode='P0001'; end if;
  end loop;
  insert into public.order_questionnaires(order_id,questions) values(p_order,p_questions);
  new_status:='awaiting_customer';
 else
  if exists(select 1 from public.order_questionnaires where order_id=p_order and answered_at is null) and p_action<>'cancel' then raise exception 'questionnaire_pending' using errcode='P0001'; end if;
  new_status:=case p_action when 'review' then 'reviewing' when 'accept' then 'accepted' when 'start' then 'in_progress' when 'complete' then 'completed' when 'reject' then 'rejected' when 'cancel' then 'cancelled' else null end;
  if new_status is null then raise exception 'moderator_action_invalid' using errcode='P0001'; end if;
 end if;
 update public.orders set status=new_status,customer_message=btrim(p_message) where id=p_order;
 return new_status;
end; $$;
revoke all on function veyrost_moderation.require_staff(),veyrost_moderation.queue(),veyrost_moderation.review(uuid,timestamptz,text,text,jsonb) from public,anon,authenticated;
grant execute on function veyrost_moderation.queue(),veyrost_moderation.review(uuid,timestamptz,text,text,jsonb) to authenticated;
create function public.moderator_order_queue() returns jsonb language sql security invoker set search_path='' as $$select veyrost_moderation.queue()$$;
create function public.moderator_review_order(p_order uuid,p_expected timestamptz,p_action text,p_message text,p_questions jsonb default null) returns text language sql security invoker set search_path='' as $$select veyrost_moderation.review(p_order,p_expected,p_action,p_message,p_questions)$$;
revoke all on function public.moderator_order_queue(),public.moderator_review_order(uuid,timestamptz,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.moderator_order_queue(),public.moderator_review_order(uuid,timestamptz,text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
