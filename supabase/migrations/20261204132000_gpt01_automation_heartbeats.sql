-- Keep the three GPT-01 automation heartbeats independent.
-- The legacy agent_heartbeats table is keyed only by agent_id and therefore
-- cannot represent three separately scheduled GPT-01 automations.
create table if not exists veyrost_ops.automation_heartbeats (
  agent_id text not null references veyrost_ops.agent_registry(agent_id),
  automation_label text not null check (automation_label in (
    'gpt-01-strategic-product-delivery',
    'gpt-01-engineering-delivery',
    'gpt-01-reliability-release-engineering'
  )),
  last_seen_at timestamptz not null default now(),
  last_run_id uuid references veyrost_ops.agent_runs(id),
  health_status text not null default 'unknown'
    check (health_status in ('healthy', 'degraded', 'offline', 'unknown')),
  details jsonb not null default '{}'::jsonb,
  primary key (agent_id, automation_label),
  constraint automation_heartbeats_gpt01_only check (agent_id = 'GPT-01')
);

alter table veyrost_ops.automation_heartbeats enable row level security;
grant select, insert, update on veyrost_ops.automation_heartbeats to service_role;
