# GPT-01 Operations Bridge

This function is a narrow server-to-server adapter for the three GPT-01 scheduled automations. It targets the existing `veyrost_ops` schema in Supabase project `ausqyjwouxfkbnzbyogf`. It is separate from the product auth/proxy functions, whose configured project reference remains unchanged.

## Actions

All requests are POST JSON with `Authorization: Bearer <automation-key>`.

- `read_queue`: reads at most 50 active work items assigned to `GPT-01`; it does not claim or mutate work.
- `start_run`: creates an `agent_runs` row with a server-derived automation label.
- `finish_run`: conditionally completes only a started run belonging to `GPT-01`, then upserts the GPT-01 heartbeat.
- `write_report`: appends an audit report with the server-derived automation label in evidence.
- `heartbeat`: upserts only the GPT-01 heartbeat.

Heartbeats are stored by the composite key `(agent_id, automation_label)`, so the three GPT-01 schedules cannot overwrite one another. The legacy agent-level heartbeat is not used as per-automation telemetry. The function cannot create work items, assign other agents, access customer records, modify registry entries, or execute arbitrary SQL.

## Required server secrets

Set these only in Supabase Edge Function Secrets. Generate three independent random values of at least 32 characters; never reuse a password or commit the values.

- `SUPABASE_URL` (Supabase-provided)
- `SUPABASE_SERVICE_ROLE_KEY` (Supabase-provided; server-side only)
- `VEYROST_GPT01_STRATEGIC_KEY`
- `VEYROST_GPT01_ENGINEERING_KEY`
- `VEYROST_GPT01_RELIABILITY_KEY`

Each key is mapped to a fixed automation label in source. Callers cannot supply or override the label. Keys are checked with a constant-time comparison for equal-length strings. Rotate a key by replacing its corresponding function secret.

## Deployment

This function is intentionally not added to the product project's automatic deploy list. Deploy explicitly to the operations project after the three secrets have been configured:

```sh
supabase functions deploy veyrost-ops-bridge --project-ref ausqyjwouxfkbnzbyogf --no-verify-jwt
```

The Supabase gateway JWT check is disabled only for this function because it authenticates with its own three independent bearer secrets. The handler rejects all requests without a configured automation key. Do not expose the service-role key or automation keys to browsers, GitHub, or logs.

## Validation

Run the Deno tests:

```sh
deno test supabase/functions/veyrost-ops-bridge/ops-core_test.ts
```

The tests use mocked PostgREST responses and test credentials. They do not access production data. Deployment and live acceptance remain separate gates.
