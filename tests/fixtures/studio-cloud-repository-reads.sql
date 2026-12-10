-- Synthetic isolated PostgreSQL: real owner-scoped pinned source reads and recursive history.
\set ON_ERROR_STOP on
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare o uuid:='11111111-1111-4111-8111-111111111111'; foreign_owner uuid:='22222222-2222-4222-8222-222222222222';
 r uuid; other uuid; root uuid; modified uuid; removed uuid; other_head uuid; v bigint;
 n integer; sources text[];
 w jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"one"}],"active":"a.txt"}';
 w2 jsonb:='{"name":"Fixture","files":[{"path":"a.txt","source":"two"}],"active":"a.txt"}';
 w3 jsonb:='{"name":"Fixture","files":[],"active":null}';
begin
 select x.repository_id,x.head,x.revision into r,root,v from studio_repo_private.create_repository('Read fixture',w) x;
 v:=studio_repo_private.create_branch(r,v,'feature',root);
 select x.head,x.revision into modified,v from studio_repo_private.append_commit(r,v,'feature',root,w2,'Modify fixture') x;
 select x.head,x.revision into removed,v from studio_repo_private.append_commit(r,v,'feature',modified,w3,'Remove fixture') x;
 select x.repository_id,x.head into other,other_head from studio_repo_private.create_repository('Other fixture',w) x;
 -- Same predicates as snapshot and comparison paths; cross-repository pins cannot join.
 select count(*) into n from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id in (root,modified);
 if n<>2 then raise exception 'missing pinned pair'; end if;
 select count(*) into n from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id in (root,other_head);
 if n<>1 then raise exception 'cross-repository pin leaked'; end if;
 -- Same bounded recursive parent traversal and scalar file extraction as the store.
 with recursive chain as (
  select commit_id,parent_id,workspace,1 as depth from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=removed
  union all
  select c.commit_id,c.parent_id,c.workspace,h.depth+1 from studio_repo_private.commits c join chain h on c.commit_id=h.parent_id where c.owner_id=o and c.repository_id=r and h.depth<32
 ) select array_agg((select f->>'source' from jsonb_array_elements(workspace->'files') f where f->>'path'='a.txt') order by depth) into sources from chain;
 if sources is distinct from array[null::text,'two','one'] then raise exception 'wrong history'; end if;
 -- Another tenant cannot read the pinned pair or history, even with known UUIDs.
 perform set_config('studio_repo.owner_id',foreign_owner::text,true);
 select count(*) into n from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id in (root,modified);
 if n<>0 then raise exception 'foreign pin leak'; end if;
 with recursive chain as (
  select commit_id,parent_id,workspace,1 as depth from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=removed
  union all
  select c.commit_id,c.parent_id,c.workspace,h.depth+1 from studio_repo_private.commits c join chain h on c.commit_id=h.parent_id where c.owner_id=o and c.repository_id=r and h.depth<32
 ) select count(*) into n from chain;
 if n<>0 then raise exception 'foreign history leak'; end if;
 -- No source read mutated the revision, refs or audit.
 perform set_config('studio_repo.owner_id',o::text,true);
 if not exists(select 1 from studio_repo_private.repositories where owner_id=o and repository_id=r and revision=v) then raise exception 'read changed revision';end if;
 if not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name='feature' and head=removed) then raise exception 'read changed ref';end if;
 if (select count(*) from studio_repo_private.audit where owner_id=o and repository_id=r)<>4 then raise exception 'read changed audit';end if;
 raise notice 'PASS pinned pair, cross-repository denial, recursive history, cross-owner denial and unchanged state';
end $$;
rollback;


-- Independent disposable transaction: exact integrity-report SQL projections.
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
do $$
declare o uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222';
 r uuid; root uuid; h uuid; p uuid; other uuid; other_head uuid; v bigint; n integer; hashes_ok boolean;
 w jsonb:='{"name":"Integrity","files":[{"path":"a.txt","source":"Салом\n"}],"active":"a.txt"}';
 w2 jsonb:='{"name":"Integrity","files":[{"path":"a.txt","source":"Салом, VEYROST"}],"active":"a.txt"}';
begin
 select x.repository_id,x.head,x.revision into r,root,v from studio_repo_private.create_repository('Integrity fixture',w) x;
 v:=studio_repo_private.create_branch(r,v,'feature',root);
 select x.head,x.revision into h,v from studio_repo_private.append_commit(r,v,'feature',root,w2,'Change') x;
 v:=studio_repo_private.create_tag(r,v,'v1',root);
 select x.pull_id,x.revision into p,v from studio_repo_private.open_pull(r,v,'feature','main',h,root,'Review') x;
 select x.repository_id,x.head into other,other_head from studio_repo_private.create_repository('Other integrity fixture',w) x;
 -- Same scoped, bounded SQL projections as verify_repository.
 select count(*),bool_and(hash_valid) into n,hashes_ok from (
  select commit_id,parent_id,content_sha256=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(workspace::text,'UTF8')),'hex') as hash_valid from studio_repo_private.commits where owner_id=o and repository_id=r limit 33
 ) q;
 if n<>2 or hashes_ok is distinct from true then raise exception 'integrity hash projection mismatch';end if;
 select count(*) into n from (select name,head,protected from studio_repo_private.refs where owner_id=o and repository_id=r limit 17) q;
 if n<>2 then raise exception 'integrity branch projection mismatch';end if;
 if not exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r and name='main' and protected and head=root) then raise exception 'integrity main protection';end if;
 if (select count(*) from (select name,commit_id from studio_repo_private.tags where owner_id=o and repository_id=r limit 65) q)<>1 then raise exception 'integrity tag projection mismatch';end if;
 if not exists(select 1 from (select pull_id,source_ref,target_ref,source_head,target_head,state from studio_repo_private.pulls where owner_id=o and repository_id=r limit 65) q where q.pull_id=p and q.source_head=h and q.target_head=root and q.state='open') then raise exception 'integrity pull projection mismatch';end if;
 if exists(select 1 from studio_repo_private.commits where owner_id=o and repository_id=r and commit_id=other_head) then raise exception 'integrity cross-repository leak';end if;
 perform set_config('studio_repo.owner_id',b::text,true);
 if exists(select 1 from studio_repo_private.repositories where owner_id=o and repository_id=r)
 or exists(select 1 from studio_repo_private.commits where owner_id=o and repository_id=r)
 or exists(select 1 from studio_repo_private.refs where owner_id=o and repository_id=r)
 or exists(select 1 from studio_repo_private.tags where owner_id=o and repository_id=r)
 or exists(select 1 from studio_repo_private.pulls where owner_id=o and repository_id=r) then raise exception 'integrity cross-tenant leak';end if;
 perform set_config('studio_repo.owner_id',o::text,true);
 if not exists(select 1 from studio_repo_private.repositories where owner_id=o and repository_id=r and revision=v) then raise exception 'integrity read mutated revision';end if;
 if (select count(*) from studio_repo_private.audit where owner_id=o and repository_id=r)<>v then raise exception 'integrity read mutated audit';end if;
 raise notice 'PASS integrity SQL: JSONB hashes, protected main, tag/review pins, tenant and repository scope, unchanged state';
end $$;
rollback;
