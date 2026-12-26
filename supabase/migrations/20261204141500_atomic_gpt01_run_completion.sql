-- Complete a GPT-01 run and its automation heartbeat as one transaction.
-- A failed heartbeat write must not leave the run permanently finished without telemetry.
create or replace function veyrost_ops.complete_gpt01_run(
  p_run_id uuid,
  p_automation_label text,
  p_status text,
  p_finished_at timestamptz,
  p_summary text,
  p_evidence jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated_id uuid;
begin
  if p_automation_label not in (
    'gpt-01-strategic-product-delivery',
    'gpt-01-engineering-delivery',
    'gpt-01-reliability-release-engineering'
  ) then
    raise exception 'invalid_gpt01_automation';
  end if;

  if p_status not in ('succeeded', 'failed', 'partial', 'skipped') then
    raise exception 'invalid_terminal_run_status';
  end if;

  update veyrost_ops.agent_runs
  set status = p_status,
      finished_at = p_finished_at,
      summary = p_summary,
      evidence = coalesce(p_evidence, '{}'::jsonb)
  where id = p_run_id
    and agent_id = 'GPT-01'
    and automation_label = p_automation_label
    and status = 'started'
  returning id into v_updated_id;

  if v_updated_id is null then
    return false;
  end if;

  insert into veyrost_ops.automation_heartbeats (
    agent_id, automation_label, last_seen_at, last_run_id, health_status, details
  ) values (
    'GPT-01',
    p_automation_label,
    p_finished_at,
    p_run_id,
    case when p_status = 'succeeded' then 'healthy' else 'degraded' end,
    jsonb_build_object('automation_label', p_automation_label, 'last_status', p_status)
  )
  on conflict (agent_id, automation_label) do update
  set last_seen_at = excluded.last_seen_at,
      last_run_id = excluded.last_run_id,
      health_status = excluded.health_status,
      details = excluded.details;

  return true;
end;
$function$;

revoke all on function veyrost_ops.complete_gpt01_run(uuid, text, text, timestamptz, text, jsonb) from public;
revoke all on function veyrost_ops.complete_gpt01_run(uuid, text, text, timestamptz, text, jsonb) from anon, authenticated;
grant execute on function veyrost_ops.complete_gpt01_run(uuid, text, text, timestamptz, text, jsonb) to service_role;
