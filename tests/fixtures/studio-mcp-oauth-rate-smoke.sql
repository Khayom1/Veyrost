-- Synthetic PostgreSQL only. OAuth issuer and limiter roles must not read source.
do $$ begin
 if has_column_privilege('studio_mcp_issuer','public.studio_projects','workspace','SELECT') then raise exception 'Issuer can read source'; end if;
 if has_table_privilege('studio_mcp_issuer','public.studio_projects','UPDATE') then raise exception 'Issuer can update source'; end if;
 if has_column_privilege('studio_mcp_issuer','public.studio_projects','workspace','UPDATE') then raise exception 'Issuer can mutate source'; end if;
 if has_table_privilege('studio_mcp_issuer','studio_mcp_private.proposals','SELECT') then raise exception 'Issuer can read proposals'; end if;
 if has_table_privilege('studio_mcp_runtime','studio_mcp_private.authorization_codes','SELECT') then raise exception 'Runtime can read authorization codes'; end if;
 if has_table_privilege('studio_mcp_limiter','studio_mcp_private.consents','SELECT') then raise exception 'Limiter can read grants'; end if;
 if has_column_privilege('studio_mcp_limiter','public.studio_projects','workspace','SELECT') then raise exception 'Limiter can read source'; end if;
 if has_table_privilege('authenticated','studio_mcp_private.authorization_requests','SELECT') or has_table_privilege('anon','studio_mcp_private.request_counters','SELECT') then raise exception 'Public API exposure'; end if;
end $$;
set role studio_mcp_issuer;
begin;
select set_config('studio_mcp.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 if (select count(project_id) from public.studio_projects)<>1 then raise exception 'Issuer project tenant boundary'; end if;
 begin
  perform workspace from public.studio_projects;
  raise exception 'Source leaked';
 exception when insufficient_privilege then null; end;
end $$;
insert into studio_mcp_private.authorization_requests(request_hash,params,created_at,expires_at)
values(repeat('A',43),'{"client_id":"fixture"}',transaction_timestamp(),transaction_timestamp()+interval '10 minutes');
insert into studio_mcp_private.consents(grant_id,owner_id,project_id,session_id,client_id,scopes,expires_at)
values('88888888-8888-4888-8888-888888888888','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','fixture-client',array['studio:project:read'],clock_timestamp()+interval '10 minutes');
insert into studio_mcp_private.authorization_codes(code_hash,grant_id,owner_id,client_id,redirect_uri,resource,challenge,expires_at)
values(repeat('B',43),'88888888-8888-4888-8888-888888888888','11111111-1111-4111-8111-111111111111','fixture-client','https://client.example.test/callback','https://studio.veyrost.com/mcp',repeat('C',43),clock_timestamp()+interval '2 minutes');
do $$ declare n integer; begin
 if (select count(*) from studio_mcp_private.authorization_codes)<>0 then raise exception 'Unbound code disclosed'; end if;
 perform set_config('studio_mcp.code_hash',repeat('D',43),true);
 if (select count(*) from studio_mcp_private.authorization_codes)<>0 then raise exception 'Wrong code disclosed'; end if;
 perform set_config('studio_mcp.code_hash',repeat('B',43),true);
 if (select count(*) from studio_mcp_private.authorization_codes)<>1 then raise exception 'Bound code unavailable'; end if;
 delete from studio_mcp_private.authorization_codes where code_hash=repeat('B',43);
 get diagnostics n=row_count;if n<>1 then raise exception 'Code consumption failed'; end if;
 delete from studio_mcp_private.authorization_codes where code_hash=repeat('B',43);
 get diagnostics n=row_count;if n<>0 then raise exception 'Code replay accepted'; end if;
 delete from studio_mcp_private.authorization_requests where request_hash=repeat('A',43);
 get diagnostics n=row_count;if n<>1 then raise exception 'Request consumption failed'; end if;
 update studio_mcp_private.consents set revoked=true where grant_id='88888888-8888-4888-8888-888888888888';
 get diagnostics n=row_count;if n<>1 then raise exception 'Grant revoke failed'; end if;
 update studio_mcp_private.consents set revoked=true where owner_id='22222222-2222-4222-8222-222222222222';
 get diagnostics n=row_count;if n<>0 then raise exception 'Foreign grant revoked'; end if;
end $$;
rollback;
reset role;
set role studio_mcp_limiter;
begin;
insert into studio_mcp_private.request_counters(bucket,identity_hash,window_start,hits)
values('mcp',repeat('a',64),100,1);
do $$ declare n integer; begin
 insert into studio_mcp_private.request_counters(bucket,identity_hash,window_start,hits)
 values('mcp',repeat('a',64),100,1)
 on conflict(bucket,identity_hash,window_start) do update set hits=studio_mcp_private.request_counters.hits+1 where studio_mcp_private.request_counters.hits<2;
 get diagnostics n=row_count;if n<>1 then raise exception 'Counter increment failed'; end if;
 insert into studio_mcp_private.request_counters(bucket,identity_hash,window_start,hits)
 values('mcp',repeat('a',64),100,1)
 on conflict(bucket,identity_hash,window_start) do update set hits=studio_mcp_private.request_counters.hits+1 where studio_mcp_private.request_counters.hits<2;
 get diagnostics n=row_count;if n<>0 then raise exception 'Quota exceeded'; end if;
 if (select hits from studio_mcp_private.request_counters where bucket='mcp' and identity_hash=repeat('a',64) and window_start=100)<>2 then raise exception 'Wrong counter'; end if;
 delete from studio_mcp_private.request_counters where window_start<101;
 if (select count(*) from studio_mcp_private.request_counters)<>0 then raise exception 'Cleanup failed'; end if;
end $$;
rollback;
reset role;
select 'Studio OAuth and rate-limit role isolation smoke passed' as result;

-- Explicit role graph invariants: no dedicated service role can inherit another.
do $$ declare r text; s text; begin
 foreach r in array array['studio_mcp_runtime','studio_mcp_issuer','studio_mcp_limiter'] loop
  if exists (select 1 from pg_catalog.pg_roles where rolname=r and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication or rolinherit or rolcanlogin)) then raise exception 'Unsafe MCP service role %',r; end if;
  foreach s in array array['studio_mcp_runtime','studio_mcp_issuer','studio_mcp_limiter'] loop
   if r<>s and pg_has_role(r,s,'MEMBER') then raise exception 'Unexpected MCP role membership: % -> %',r,s; end if;
  end loop;
 end loop;
end $$;
