-- Disposable PostgreSQL only. Verify lifecycle CAS, immutable pins, quota and tenancy.
\set ON_ERROR_STOP on
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare o uuid:='11111111-1111-4111-8111-111111111111';
 r uuid; root uuid; newer uuid; restored uuid; fork_id uuid; fork_head uuid; v bigint; fv bigint;
 w jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"one"}],"active":"a.txt"}';
 w2 jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"two"}],"active":"a.txt"}';
begin
 select x.repository_id,x.head,x.revision into r,root,v from studio_repo_private.create_repository('Original',w) x;
 v:=studio_repo_private.create_branch(r,v,'feature',root);
 select x.head,x.revision into newer,v from studio_repo_private.append_commit(r,v,'feature',root,w2,'Change') x;
 v:=studio_repo_private.create_tag(r,v,'v1.0',root);
 if v<>4 then raise exception 'tag revision';end if;
 if not exists(select 1 from studio_repo_private.tags where owner_id=o and repository_id=r and name='v1.0' and commit_id=root) then raise exception 'tag missing';end if;
 begin perform studio_repo_private.create_tag(r,v,'v1.0',newer);raise exception 'tag moved';exception when unique_violation then null;end;
 begin perform studio_repo_private.create_tag(r,v,'v1.0/sub',newer);raise exception 'tag prefix conflict accepted';exception when unique_violation then null;end;
 begin update studio_repo_private.tags set commit_id=newer where repository_id=r;raise exception 'direct tag mutation';exception when insufficient_privilege then null;end;
 begin perform studio_repo_private.rename_repository(r,v-1,'Stale');raise exception 'stale rename';exception when serialization_failure then null;end;
 v:=studio_repo_private.rename_repository(r,v,'Renamed');
 if not exists(select 1 from studio_repo_private.repositories where repository_id=r and name='Renamed' and revision=v) then raise exception 'rename missing';end if;
 begin perform studio_repo_private.restore_snapshot(r,v,'main',root,newer,'Forbidden');raise exception 'protected restore';exception when insufficient_privilege then null;end;
 begin perform studio_repo_private.restore_snapshot(r,v,'feature',root,root,'Stale');raise exception 'stale restore';exception when serialization_failure then null;end;
 select x.head,x.revision into restored,v from studio_repo_private.restore_snapshot(r,v,'feature',newer,root,'Restore') x;
 if restored in (root,newer) or v<>6 then raise exception 'restore pin/revision';end if;
 if not exists(select 1 from studio_repo_private.commits where repository_id=r and commit_id=restored and parent_id=newer and workspace=w) then raise exception 'restore history lost';end if;
 if not exists(select 1 from studio_repo_private.commits where repository_id=r and commit_id=newer and workspace=w2) then raise exception 'original history lost';end if;
 select x.repository_id,x.head,x.revision into fork_id,fork_head,fv from studio_repo_private.fork_snapshot(r,newer,'Forked') x;
 if fork_id=r or fork_head in (root,newer,restored) or fv<>1 then raise exception 'fork identity';end if;
 if not exists(select 1 from studio_repo_private.commits where repository_id=fork_id and commit_id=fork_head and parent_id is null and workspace=w2) then raise exception 'fork snapshot';end if;
 if not exists(select 1 from studio_repo_private.refs where repository_id=fork_id and name='main' and protected and head=fork_head) then raise exception 'fork protection';end if;
 if (select count(*) from studio_repo_private.audit where repository_id=r)<>6 then raise exception 'incorrect original audit';end if;
 begin perform studio_repo_private.create_tag(r,v,'cross',fork_head);raise exception 'foreign repository tag';exception when invalid_parameter_value then null;end;
 begin perform studio_repo_private.restore_snapshot(r,v,'feature',restored,fork_head,'Cross');raise exception 'foreign repository restore';exception when invalid_parameter_value then null;end;
 perform set_config('studio_repo.owner_id','22222222-2222-4222-8222-222222222222',true);
 if exists(select 1 from studio_repo_private.tags where repository_id=r) then raise exception 'tag leak';end if;
 begin perform studio_repo_private.fork_snapshot(r,root,'Foreign');raise exception 'foreign fork';exception when insufficient_privilege then null;end;
 begin perform studio_repo_private.rename_repository(r,v,'Foreign');raise exception 'foreign rename';exception when insufficient_privilege then null;end;
 raise notice 'PASS tags, CAS rename, protected non-destructive recovery, owner snapshot fork and tenant isolation';
end $$;
reset role;
do $$begin
 if (select repositories from studio_repo_private.global_budget where singleton)<>2 then raise exception 'fork budget count';end if;
 if (select source_bytes from studio_repo_private.global_budget where singleton)<>(select sum(octet_length(workspace::text)) from studio_repo_private.commits) then raise exception 'fork/restore budget mismatch';end if;
end$$;
rollback;
