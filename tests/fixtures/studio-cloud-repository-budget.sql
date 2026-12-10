-- Synthetic test only, no production connection. Each scenario rolls back.
\set ON_ERROR_STOP on
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare r uuid; h uuid; w jsonb:='{"name":"Budget","files":[{"path":"a.txt","source":"one"}],"active":"a.txt"}';
begin
 select x.repository_id,x.head into r,h from studio_repo_private.create_repository('Budget',w) x;
 begin perform 1 from studio_repo_private.global_budget;raise exception 'global ledger exposed';exception when insufficient_privilege then null;end;
 begin perform 1 from studio_repo_private.owner_budget;raise exception 'owner ledger exposed';exception when insufficient_privilege then null;end;
 begin perform studio_repo_private.reserve_budget('11111111-1111-4111-8111-111111111111',1,true);raise exception 'direct quota helper exposed';exception when insufficient_privilege then null;end;
 if studio_repo_private.create_branch(r,1,'feature',h)<>2 then raise exception 'branch';end if;
 begin perform studio_repo_private.append_commit(r,2,'feature',h,w,'No change');raise exception 'unchanged accepted';exception when invalid_parameter_value then null;end;
end $$;
reset role;
do $$
declare expected bigint:=octet_length('{"name":"Budget","files":[{"path":"a.txt","source":"one"}],"active":"a.txt"}'::jsonb::text);
begin
 if not exists(select 1 from studio_repo_private.global_budget where repositories=1 and source_bytes=expected) then raise exception 'global charge mismatch';end if;
 if not exists(select 1 from studio_repo_private.owner_budget where repositories=1 and source_bytes=expected) then raise exception 'owner charge mismatch';end if;
end $$;
rollback;
begin;
update studio_repo_private.global_budget set source_bytes=52428800;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$begin
 begin perform studio_repo_private.create_repository('Full','{"name":"Full","files":[],"active":null}');raise exception 'global full accepted';exception when program_limit_exceeded then null;end;
 if exists(select 1 from studio_repo_private.repositories) then raise exception 'partial create';end if;
end $$;
reset role;
do $$begin if exists(select 1 from studio_repo_private.owner_budget) then raise exception 'partial owner charge';end if;end$$;
rollback;
begin;
insert into studio_repo_private.owner_budget values('11111111-1111-4111-8111-111111111111',10485760,1);
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$begin
 begin perform studio_repo_private.create_repository('Full','{"name":"Full","files":[],"active":null}');raise exception 'owner full accepted';exception when program_limit_exceeded then null;end;
 if exists(select 1 from studio_repo_private.repositories) then raise exception 'partial owner create';end if;
end$$;
reset role;
do $$begin
 if not exists(select 1 from studio_repo_private.global_budget where source_bytes=0 and repositories=0) then raise exception 'global charge was not rolled back';end if;
end$$;
rollback;
begin;
update studio_repo_private.global_budget set repositories=100;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$begin
 begin perform studio_repo_private.create_repository('Full','{"name":"Full","files":[],"active":null}');raise exception 'global repository cap ignored';exception when program_limit_exceeded then null;end;
end$$;
rollback;
-- Repeated writes approach the per-repository cap without requiring large fixtures.
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare r uuid; h uuid; v bigint; i int; w jsonb; rejected boolean:=false; before_bytes bigint;
begin
 select x.repository_id,x.head into r,h from studio_repo_private.create_repository('Large','{"name":"Large","files":[],"active":null}') x;
 v:=studio_repo_private.create_branch(r,1,'feature',h);
 for i in 1..20 loop
  w:=jsonb_build_object('name','Large','active','a1.txt','files',(select jsonb_agg(jsonb_build_object('path','a'||j||'.txt','source',repeat(chr(65+i),60000))) from generate_series(1,7) j));
  begin
   select x.head,x.revision into h,v from studio_repo_private.append_commit(r,v,'feature',h,w,'Change') x;
  exception when program_limit_exceeded then rejected:=true;exit;
  end;
 end loop;
 if not rejected or i<10 then raise exception 'per-repo cap not exercised';end if;
 if (select sum(octet_length(workspace::text)) from studio_repo_private.commits where repository_id=r)>5242880 then raise exception 'repository byte cap exceeded';end if;
 if not exists(select 1 from studio_repo_private.refs where repository_id=r and name='feature' and head=h) then raise exception 'failed write moved ref';end if;
 if not exists(select 1 from studio_repo_private.repositories where repository_id=r and revision=v) then raise exception 'failed write bumped revision';end if;
end$$;
reset role;
do $$begin
 if (select source_bytes from studio_repo_private.global_budget)<>(select sum(octet_length(workspace::text)) from studio_repo_private.commits) then raise exception 'failed append leaked charge';end if;
end$$;
rollback;
\echo PASS global/owner/repository logical quota, rollback, hidden ledger, read preservation
