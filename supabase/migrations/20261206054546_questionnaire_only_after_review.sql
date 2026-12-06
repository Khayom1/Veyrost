-- Require review before requesting missing information; reject repeated questions.
create or replace function veyrost_moderation.review(p_order uuid,p_expected timestamptz,p_action text,p_message text,p_questions jsonb default null) returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=veyrost_moderation.require_staff(); old_status text; new_status text; item jsonb;
begin
 select status into old_status from public.orders where id=p_order and customer_id<>u and updated_at=p_expected for update;
 if not found then raise exception 'moderator_order_unavailable' using errcode='P0001'; end if;
 if p_message is null or char_length(btrim(p_message)) not between 10 and 1500 then raise exception 'moderator_message_invalid' using errcode='P0001'; end if;
 if p_action='questionnaire' then
  if old_status<>'reviewing' then raise exception 'questionnaire_requires_review' using errcode='P0001'; end if;
  if exists(select 1 from public.order_questionnaires where order_id=p_order) then raise exception 'questionnaire_already_created' using errcode='P0001'; end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then raise exception 'moderator_questions_invalid' using errcode='P0001'; end if;
  if jsonb_array_length(p_questions) not between 1 and 5 then raise exception 'moderator_questions_invalid' using errcode='P0001'; end if;
  for item in select value from jsonb_array_elements(p_questions) loop
   if jsonb_typeof(item) is distinct from 'string' or char_length(btrim(item#>>'{}')) not between 5 and 200 then raise exception 'moderator_questions_invalid' using errcode='P0001'; end if;
  end loop;
  if (select count(distinct lower(btrim(split_part(value#>>'{}',' | ',1)))) from jsonb_array_elements(p_questions))<>jsonb_array_length(p_questions) then raise exception 'questionnaire_duplicate_questions' using errcode='P0001'; end if;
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
