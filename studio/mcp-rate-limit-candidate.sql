-- REVIEW CANDIDATE ONLY. Private, short-lived counters; no source, tokens or raw IPs.
begin;
set local lock_timeout='3s';
set local statement_timeout='15s';
create role studio_mcp_limiter nologin noinherit nobypassrls;
grant usage on schema studio_mcp_private to studio_mcp_limiter;
create table studio_mcp_private.request_counters(
 bucket text not null check(bucket in ('discovery','authorize','token','owner','mcp','review')),
 identity_hash text not null check(identity_hash ~ '^[0-9a-f]{64}$'),
 window_start bigint not null check(window_start>=0),
 hits integer not null check(hits between 1 and 100000),
 primary key(bucket,identity_hash,window_start)
);
create index studio_mcp_counters_expiry_idx on studio_mcp_private.request_counters(window_start);
alter table studio_mcp_private.request_counters enable row level security;
alter table studio_mcp_private.request_counters force row level security;
revoke all on studio_mcp_private.request_counters from public,anon,authenticated,studio_mcp_runtime,studio_mcp_issuer;
grant select,insert,update(hits),delete on studio_mcp_private.request_counters to studio_mcp_limiter;
create policy limiter_only on studio_mcp_private.request_counters for all to studio_mcp_limiter using(true) with check(true);
commit;
