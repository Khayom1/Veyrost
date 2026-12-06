alter table public.order_project_releases drop constraint order_project_releases_live_path_check, add constraint order_project_releases_live_path_check CHECK (((live_path ~ '^/[a-zA-Z0-9][a-zA-Z0-9._/-]*[a-zA-Z0-9._/-]$'::text) AND (POSITION(('..'::text) IN (live_path)) = 0) AND (POSITION(('//'::text) IN (live_path)) = 0)));
alter table public.order_project_releases drop constraint order_project_releases_preview_path_check, add constraint order_project_releases_preview_path_check CHECK (((preview_path ~ '^/[a-zA-Z0-9][a-zA-Z0-9._/-]*[a-zA-Z0-9._/-]$'::text) AND (POSITION(('..'::text) IN (preview_path)) = 0) AND (POSITION(('//'::text) IN (preview_path)) = 0)));
alter table public.hosted_project_reports drop constraint hosted_project_reports_path_check, add constraint hosted_project_reports_path_check CHECK (((path ~ '^/[a-zA-Z0-9][a-zA-Z0-9._/-]*[a-zA-Z0-9._/-]$'::text) AND (POSITION(('..'::text) IN (path)) = 0) AND (POSITION(('//'::text) IN (path)) = 0)));
CREATE OR REPLACE FUNCTION veyrost_moderation.staff_project_release(p_order uuid, p_action text, p_path text, p_title text DEFAULT NULL::text, p_summary text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=veyrost_moderation.require_staff(); o public.orders%rowtype; r public.order_project_releases%rowtype;
begin
 select * into o from public.orders where id=p_order and customer_id<>u and status='in_progress' for update;
 if not found then raise exception 'project_unavailable' using errcode='42501';end if;
 select * into r from public.order_project_releases where order_id=p_order for update;
 if p_path is null or p_path !~ '^/[a-zA-Z0-9][a-zA-Z0-9._/-]*[a-zA-Z0-9._/-]$' or position('..' in p_path)>0 or position('//' in p_path)>0 then raise exception 'invalid_project_path' using errcode='P0001';end if;
 if p_action='preview' then
  if r.order_id is not null and r.stage not in ('changes_requested','preview') then raise exception 'project_stage_invalid' using errcode='P0001';end if;
  insert into public.order_project_releases(order_id,preview_path) values(p_order,p_path)
  on conflict(order_id) do update set preview_path=excluded.preview_path,version=public.order_project_releases.version+1,stage='preview',feedback=null,public_consent=false,updated_at=now();
  update public.orders set customer_message='A project preview is ready. Review it and approve or request changes.' where id=p_order;
  return 'preview';
 elsif p_action='publish' then
  if r.stage is distinct from 'approved' then raise exception 'preview_approval_required' using errcode='P0001';end if;
  if pg_database_size(current_database())>=350*1024*1024 then raise exception 'hosting_capacity_reached' using errcode='P0001';end if;
  if r.public_consent then
   if coalesce(char_length(btrim(p_title)),0) not between 3 and 100 or coalesce(char_length(btrim(p_summary)),0) not between 10 and 400 then raise exception 'report_invalid' using errcode='P0001';end if;
   insert into public.hosted_project_reports(slug,title,summary,path,published_at) values(gen_random_uuid()::text,btrim(p_title),btrim(p_summary),p_path,now());
  end if;
  update public.order_project_releases set stage='live',live_path=p_path,public_title=case when r.public_consent then p_title end,public_summary=case when r.public_consent then p_summary end,published_at=now(),updated_at=now() where order_id=p_order;
  update public.orders set status='completed',customer_message='Project published: https://veyrost.is-a.dev'||p_path where id=p_order;
  return 'live';
 end if;
 raise exception 'invalid_release_action' using errcode='P0001';
end; $function$
;
CREATE OR REPLACE FUNCTION veyrost_moderation.queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=veyrost_moderation.require_staff();
begin
 return coalesce((select jsonb_agg(to_jsonb(x)) from (
 select o.id,o.project_title,o.description,o.service_type,o.status,o.created_at,o.updated_at,o.customer_message,
 (select jsonb_build_object('stage',r.stage,'version',r.version,'preview_path',r.preview_path,'feedback',r.feedback,'public_consent',r.public_consent) from public.order_project_releases r where r.order_id=o.id) as release,
 (select r.body from public.order_customer_replies r where r.order_id=o.id order by r.created_at desc limit 1) as latest_reply,
 (select q.questions from public.order_questionnaires q where q.order_id=o.id) as questions,
 (select q.answered_at from public.order_questionnaires q where q.order_id=o.id) as answered_at
 from public.orders o where o.customer_id<>u and o.status not in ('completed','cancelled','rejected') order by o.created_at limit 100
 ) x),'[]'::jsonb);
end; $function$
;
notify pgrst,'reload schema';