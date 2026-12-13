-- Create one shared disposable repository for two simultaneous writers.
\set ON_ERROR_STOP on
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
select repository_id,head,revision from studio_repo_private.create_repository('Race fixture','{"name":"Race","files":[{"path":"a.txt","source":"initial"}],"active":"a.txt"}') \gset
select studio_repo_private.create_branch(:'repository_id',1,'feature',:'head');
commit;
\echo :repository_id :head
