-- Disposable/staging review candidate; requires mcp-storage-candidate.sql.
-- The issuer cannot read or mutate project source or proposal contents.
begin;
set local lock_timeout='3s';
set local statement_timeout='15s';
create role studio_mcp_issuer nologin noinherit nobypassrls;
grant usage on schema studio_mcp_private to studio_mcp_issuer;
grant execute on function studio_mcp_private.bound_owner() to studio_mcp_issuer;
grant execute on function studio_mcp_private.live_session(uuid,uuid) to studio_mcp_issuer;
grant select(owner_id,project_id,name,revision) on public.studio_projects to studio_mcp_issuer;
create policy studio_mcp_issuer_select on public.studio_projects for select to studio_mcp_issuer using(owner_id=studio_mcp_private.bound_owner());
grant select,insert on studio_mcp_private.consents to studio_mcp_issuer;
grant update(revoked) on studio_mcp_private.consents to studio_mcp_issuer;
create policy issuer_consent_boundary on studio_mcp_private.consents for all to studio_mcp_issuer using(owner_id=studio_mcp_private.bound_owner()) with check(owner_id=studio_mcp_private.bound_owner() and exists(select 1 from public.studio_projects p where p.owner_id=consents.owner_id and p.project_id=consents.project_id));
create table studio_mcp_private.authorization_requests(
 request_hash text primary key check(request_hash ~ '^[A-Za-z0-9_-]{43}$'),
 params jsonb not null check(jsonb_typeof(params)='object' and octet_length(params::text)<=4096),
 created_at timestamptz not null,
 expires_at timestamptz not null check(expires_at=created_at+interval '10 minutes'),
 review_owner_id uuid references auth.users(id) on delete cascade,
 review_session_id uuid,
 check((review_owner_id is null)=(review_session_id is null))
);
create table studio_mcp_private.authorization_codes(
 code_hash text primary key check(code_hash ~ '^[A-Za-z0-9_-]{43}$'),
 grant_id uuid not null references studio_mcp_private.consents(grant_id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 client_id text not null check(char_length(client_id) between 1 and 200),
 redirect_uri text not null check(char_length(redirect_uri) between 1 and 500),
 resource text not null check(resource='https://studio.veyrost.com/mcp'),
 challenge text not null check(challenge ~ '^[A-Za-z0-9_-]{43}$'),
 expires_at timestamptz not null
);
create index studio_mcp_requests_expiry_idx on studio_mcp_private.authorization_requests(expires_at);
create index studio_mcp_codes_expiry_idx on studio_mcp_private.authorization_codes(expires_at);
alter table studio_mcp_private.authorization_requests enable row level security;
alter table studio_mcp_private.authorization_requests force row level security;
alter table studio_mcp_private.authorization_codes enable row level security;
alter table studio_mcp_private.authorization_codes force row level security;
revoke all on studio_mcp_private.authorization_requests,studio_mcp_private.authorization_codes from public,anon,authenticated,studio_mcp_runtime;
grant select,insert,delete on studio_mcp_private.authorization_requests,studio_mcp_private.authorization_codes to studio_mcp_issuer;
grant update(review_owner_id,review_session_id) on studio_mcp_private.authorization_requests to studio_mcp_issuer;
-- Requests/codes contain only opaque hashes and protocol metadata, never
-- tokens, passwords or project source. Trusted issuer only; no client SQL.
-- The global request quota uses an advisory lock and a bounded expiry window.
create policy issuer_requests on studio_mcp_private.authorization_requests for all to studio_mcp_issuer using(true) with check(true);
create policy issuer_codes_select on studio_mcp_private.authorization_codes for select to studio_mcp_issuer
 using(code_hash=nullif(current_setting('studio_mcp.code_hash',true),'') or expires_at<=clock_timestamp());
create policy issuer_codes_insert on studio_mcp_private.authorization_codes for insert to studio_mcp_issuer
 with check(owner_id=studio_mcp_private.bound_owner() and exists(select 1 from studio_mcp_private.consents c where c.grant_id=authorization_codes.grant_id and c.owner_id=authorization_codes.owner_id and c.client_id=authorization_codes.client_id and not c.revoked));
create policy issuer_codes_delete on studio_mcp_private.authorization_codes for delete to studio_mcp_issuer
 using((owner_id=studio_mcp_private.bound_owner() and code_hash=nullif(current_setting('studio_mcp.code_hash',true),'')) or expires_at<=clock_timestamp());
commit;
