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

-- Independent lifecycle transaction; no production data.
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare r uuid; root uuid; first_head uuid; second_head uuid; old_pull uuid; new_pull uuid; copy_r uuid; copy_h uuid; v bigint; cv bigint;
 w jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"one"}],"active":"a.txt"}';
 w2 jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"two"}],"active":"a.txt"}';
 w3 jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"three"}],"active":"a.txt"}';
begin
 select x.repository_id,x.head,x.revision into r,root,v from studio_repo_private.create_repository('Original',w) x;
 v:=studio_repo_private.create_branch(r,v,'scratch',root);
 begin perform studio_repo_private.rename_branch(r,v,'main',root,'other');raise exception 'protected rename accepted';exception when insufficient_privilege then null;end;
 v:=studio_repo_private.rename_branch(r,v,'scratch',root,'temporary');
 if exists(select 1 from studio_repo_private.refs where repository_id=r and name='scratch') then raise exception 'old ref retained';end if;
 begin perform studio_repo_private.remove_branch(r,v-1,'temporary',root);raise exception 'stale delete';exception when serialization_failure then null;end;
 v:=studio_repo_private.remove_branch(r,v,'temporary',root);
 if exists(select 1 from studio_repo_private.refs where repository_id=r and name='temporary') then raise exception 'ref not removed';end if;
 v:=studio_repo_private.create_branch(r,v,'feature',root);
 select x.head,x.revision into first_head,v from studio_repo_private.append_commit(r,v,'feature',root,w2,'Change') x;
 begin perform studio_repo_private.remove_branch(r,v,'feature',first_head);raise exception 'unmerged branch removed';exception when unique_violation then null;end;
 select x.pull_id,x.revision into old_pull,v from studio_repo_private.open_pull(r,v,'feature','main',first_head,root,'Review') x;
 begin perform studio_repo_private.rename_branch(r,v,'feature',first_head,'moved');raise exception 'review ref renamed';exception when unique_violation then null;end;
 select x.head,x.revision into second_head,v from studio_repo_private.append_commit(r,v,'feature',first_head,w3,'Update') x;
 begin perform studio_repo_private.refresh_pull(r,v,old_pull,first_head,root,first_head,root);raise exception 'unchanged refresh';exception when serialization_failure then null;end;
 select x.pull_id,x.revision into new_pull,v from studio_repo_private.refresh_pull(r,v,old_pull,first_head,root,second_head,root) x;
 if new_pull=old_pull or not exists(select 1 from studio_repo_private.pulls where repository_id=r and pull_id=old_pull and state='closed' and source_head=first_head) or not exists(select 1 from studio_repo_private.pulls where repository_id=r and pull_id=new_pull and state='open' and source_head=second_head) then raise exception 'review history not preserved';end if;
 v:=studio_repo_private.create_tag(r,v,'v1',first_head);
 select x.repository_id,x.head,x.revision into copy_r,copy_h,cv from studio_repo_private.fork_repository(r,v,'Copy') x;
 if copy_r=r or copy_h<>root or cv<>1 then raise exception 'fork root mismatch';end if;
 if (select count(*) from studio_repo_private.commits where repository_id=copy_r)<>3 or (select count(*) from studio_repo_private.refs where repository_id=copy_r)<>2 or (select count(*) from studio_repo_private.tags where repository_id=copy_r)<>1 or exists(select 1 from studio_repo_private.pulls where repository_id=copy_r) then raise exception 'fork graph mismatch';end if;
 if not exists(select 1 from studio_repo_private.commits where repository_id=copy_r and commit_id=second_head and parent_id=first_head and workspace=w3) then raise exception 'fork history mismatch';end if;
 perform studio_repo_private.rename_branch(copy_r,cv,'feature',second_head,'copy-only');
 if not exists(select 1 from studio_repo_private.refs where repository_id=r and name='feature' and head=second_head) then raise exception 'fork not independent';end if;
 perform set_config('studio_repo.owner_id','22222222-2222-4222-8222-222222222222',true);
 begin perform studio_repo_private.fork_repository(r,v,'Foreign');raise exception 'foreign fork';exception when insufficient_privilege then null;end;
 begin perform studio_repo_private.remove_branch(r,v,'feature',second_head);raise exception 'foreign delete';exception when insufficient_privilege then null;end;
 begin perform studio_repo_private.refresh_pull(r,v,new_pull,second_head,root,first_head,root);raise exception 'foreign refresh';exception when insufficient_privilege then null;end;
 raise notice 'PASS revision-pinned branch lifecycle, preserved review renewal, independent full fork';
end $$;
reset role;
do $$begin
 if (select repositories from studio_repo_private.global_budget where singleton)<>2 then raise exception 'full fork budget count';end if;
 if (select source_bytes from studio_repo_private.global_budget where singleton)<>(select sum(octet_length(workspace::text)) from studio_repo_private.commits) then raise exception 'full fork budget mismatch';end if;
end$$;
rollback;
