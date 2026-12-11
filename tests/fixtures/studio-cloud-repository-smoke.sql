-- All tests run against synthetic owners and source, no live credentials.
\set ON_ERROR_STOP on
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare r uuid; h uuid; h2 uuid; p uuid; v bigint; n int;
 w jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"one"}],"active":"a.txt"}';
 w2 jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"two"}],"active":"a.txt"}';
begin
 select x.repository_id,x.head,x.revision into r,h,v from studio_repo_private.create_repository('Fixture',w) x;
 if v<>1 then raise exception 'create revision'; end if;
 if not exists(select 1 from studio_repo_private.refs where repository_id=r and name='main' and protected and head=h) then raise exception 'main protection'; end if;
 begin perform studio_repo_private.append_commit(r,1,'main',h,w2,'Direct'); raise exception 'protected main accepted'; exception when insufficient_privilege then null; end;
 if studio_repo_private.create_branch(r,1,'feature',h)<>2 then raise exception 'branch revision'; end if;
 begin perform studio_repo_private.create_branch(r,2,'feature/sub',h); raise exception 'prefix collision accepted'; exception when unique_violation then null; end;
 begin perform studio_repo_private.append_commit(r,2,'feature',h,'{"name":"x","files":[{"path":".env","source":"fixture"}],"active":".env"}','Bad'); raise exception 'reserved path accepted'; exception when invalid_parameter_value then null; end;
 begin perform studio_repo_private.append_commit(r,2,'feature',h,'{"name":"x","files":[{"path":"Dir/a","source":"a"},{"path":"dir/A","source":"b"}],"active":"Dir/a"}','Bad'); raise exception 'duplicate path accepted'; exception when invalid_parameter_value then null; end;
 select x.head,x.revision into h2,v from studio_repo_private.append_commit(r,2,'feature',h,w2,'Feature') x;
 if v<>3 or h=h2 then raise exception 'commit result'; end if;
 begin perform studio_repo_private.append_commit(r,2,'feature',h,w,'Stale'); raise exception 'stale revision accepted'; exception when serialization_failure then null; end;
 begin perform studio_repo_private.append_commit(r,3,'feature',h,w,'Stale head'); raise exception 'stale head accepted'; exception when serialization_failure then null; end;
 begin update studio_repo_private.commits set message='Changed' where repository_id=r; raise exception 'immutable commit write accepted'; exception when insufficient_privilege then null; end;
 begin update studio_repo_private.refs set head=h2 where repository_id=r and name='main'; raise exception 'direct ref write accepted'; exception when insufficient_privilege then null; end;
 select x.pull_id,x.revision into p,v from studio_repo_private.open_pull(r,3,'feature','main',h2,h,'Review') x;
 if v<>4 then raise exception 'pull revision'; end if;
 begin perform studio_repo_private.decide_pull(r,4,p,h,h,true); raise exception 'wrong pins accepted'; exception when serialization_failure then null; end;
 if studio_repo_private.decide_pull(r,4,p,h2,h,true)<>5 then raise exception 'merge revision'; end if;
 if not exists(select 1 from studio_repo_private.refs where repository_id=r and name='main' and head=h2) then raise exception 'merge head'; end if;
 if not exists(select 1 from studio_repo_private.commits where repository_id=r and commit_id=h and workspace=w) then raise exception 'history lost'; end if;
 select count(*) into n from studio_repo_private.audit where repository_id=r;
 if n<>5 then raise exception 'audit count %',n; end if;
 begin perform studio_repo_private.decide_pull(r,5,p,h2,h,true); raise exception 'replay accepted'; exception when serialization_failure then null; end;
 perform set_config('studio_repo.owner_id','22222222-2222-4222-8222-222222222222',true);
 if exists(select 1 from studio_repo_private.repositories where repository_id=r) or exists(select 1 from studio_repo_private.commits where repository_id=r) or exists(select 1 from studio_repo_private.refs where repository_id=r) or exists(select 1 from studio_repo_private.pulls where repository_id=r) or exists(select 1 from studio_repo_private.audit where repository_id=r) then raise exception 'tenant leak'; end if;
 begin perform studio_repo_private.create_branch(r,5,'foreign',h2); raise exception 'foreign write accepted'; exception when insufficient_privilege then null; end;
 perform set_config('studio_repo.owner_id','',true);
 if exists(select 1 from studio_repo_private.repositories) then raise exception 'unbound read'; end if;
 begin perform studio_repo_private.create_repository('No owner',w); raise exception 'unbound write'; exception when insufficient_privilege then null; end;
 raise notice 'PASS owner isolation, protected refs, immutable snapshots, pinned PR, CAS, audit and invalid paths';
end $$;
rollback;
begin;
set local role authenticated;
do $$begin
 begin perform studio_repo_private.create_repository('Forbidden','{}'); raise exception 'browser role granted access'; exception when insufficient_privilege then null; end;
 raise notice 'PASS browser role denied';
end$$;
rollback;
