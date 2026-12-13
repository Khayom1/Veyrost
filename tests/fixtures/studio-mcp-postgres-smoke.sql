-- Run ONLY after the synthetic fixture and MCP candidate SQL on disposable PostgreSQL.
do $$ begin
 if has_schema_privilege('anon','studio_mcp_private','USAGE') or has_schema_privilege('authenticated','studio_mcp_private','USAGE') then raise exception 'Public schema privilege'; end if;
 if has_table_privilege('studio_mcp_runtime','auth.sessions','SELECT') then raise exception 'Broad auth access'; end if;
 if has_table_privilege('studio_mcp_runtime','studio_mcp_private.consents','INSERT') then raise exception 'Runtime consent write'; end if;
end $$;
insert into studio_mcp_private.consents(grant_id,owner_id,project_id,session_id,client_id,scopes,expires_at) values
 ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','fixture-client',array['studio:project:read','studio:project:propose'],clock_timestamp()+interval '10 minutes'),
 ('66666666-6666-4666-8666-666666666666','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','44444444-4444-4444-8444-444444444444','fixture-client',array['studio:project:read'],clock_timestamp()+interval '10 minutes');
set role studio_mcp_runtime;
begin;
do $$ begin
 if (select count(*) from public.studio_projects)<>0 then raise exception 'Unbound project access'; end if;
 if (select count(*) from studio_mcp_private.consents)<>0 then raise exception 'Unbound consent access'; end if;
end $$;
select set_config('studio_mcp.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$ declare n integer; begin
 if (select count(*) from public.studio_projects)<>1 then raise exception 'Project tenant isolation'; end if;
 if (select count(*) from studio_mcp_private.consents)<>1 then raise exception 'Consent tenant isolation'; end if;
 if (select count(*) from studio_mcp_private.live_session('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333'))<>1 then raise exception 'Own MFA session unavailable'; end if;
 if (select count(*) from studio_mcp_private.live_session('22222222-2222-4222-8222-222222222222','44444444-4444-4444-8444-444444444444'))<>0 then raise exception 'Foreign session disclosed'; end if;
 begin
  update public.studio_projects set workspace='{"name":"Fixture A","files":[{"path":"a.txt","source":"test"}],"active":"a.txt"}'::jsonb where project_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  raise exception 'Same-revision write accepted';
 exception when check_violation then null; end;
 update public.studio_projects set revision=2,workspace='{"name":"Fixture A","files":[{"path":"a.txt","source":"test"}],"active":"a.txt"}'::jsonb where project_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and revision=1;
 get diagnostics n=row_count;if n<>1 then raise exception 'Revision CAS failed'; end if;
 update public.studio_projects set revision=2 where project_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 get diagnostics n=row_count;if n<>0 then raise exception 'Foreign update accepted'; end if;
end $$;
insert into studio_mcp_private.proposals(proposal_id,owner_id,project_id,grant_id,session_id,client_id,base_revision,digest,envelope,state,created_at,expires_at)
values('77777777-7777-4777-8777-777777777777','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','55555555-5555-4555-8555-555555555555','33333333-3333-4333-8333-333333333333','fixture-client',2,repeat('a',64),
jsonb_build_object('id','77777777-7777-4777-8777-777777777777','ownerId','11111111-1111-4111-8111-111111111111','projectId','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','digest',repeat('a',64),'state','pending'),'pending',transaction_timestamp(),transaction_timestamp()+interval '24 hours');
do $$ declare n integer; begin
 begin
  update studio_mcp_private.proposals set envelope='{}'::jsonb where proposal_id='77777777-7777-4777-8777-777777777777';
  raise exception 'Immutable envelope modified';
 exception when insufficient_privilege then null; end;
 update studio_mcp_private.proposals set state='approved',decided_at=clock_timestamp() where proposal_id='77777777-7777-4777-8777-777777777777' and state='pending';
 get diagnostics n=row_count;if n<>1 then raise exception 'Proposal decision failed'; end if;
 update studio_mcp_private.proposals set state='approved',decided_at=clock_timestamp() where proposal_id='77777777-7777-4777-8777-777777777777' and state='pending';
 get diagnostics n=row_count;if n<>0 then raise exception 'Replay accepted'; end if;
end $$;
rollback;
reset role;
do $$ begin
 if (select revision from public.studio_projects where project_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')<>1 then raise exception 'Rollback failed'; end if;
 if (select count(*) from studio_mcp_private.proposals)<>0 then raise exception 'Proposal rollback failed'; end if;
end $$;
select 'Studio MCP isolated SQL smoke passed' as result;
