-- Owner-only personal projects on the dedicated Studio database. No login,
-- route, organization, membership, publication or background job is enabled.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
do $guard$ begin
 if current_database()<>'veyrost_studio' or current_setting('server_version_num')::int<170000
 or to_regnamespace('auth') is not null or to_regclass('studio_identity_private.subjects') is null
 or to_regprocedure('studio_collab_private.actor()') is null
 then raise exception 'Reviewed dedicated Studio identity and collaboration roles required'; end if;
end $guard$;

create schema studio_personal_private;
revoke all on schema studio_personal_private from public;
grant usage on schema studio_personal_private to studio_collab_owner,studio_collab_runtime;
create table studio_personal_private.projects(
 subject_id uuid not null references studio_identity_private.subjects(id) on delete restrict,
 id uuid not null,
 name text not null check(length(btrim(name)) between 1 and 80 and name !~ '[[:cntrl:]]'),
 description text not null check(length(description)<=300 and description !~ '[[:cntrl:]]'),
 revision integer not null default 1 check(revision between 1 and 8192),
 created_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,id)
);
create table studio_personal_private.tasks(
 subject_id uuid not null, project_id uuid not null, id uuid not null,
 title text not null check(length(btrim(title)) between 1 and 160 and title !~ '[[:cntrl:]]'),
 done boolean not null default false,
 revision integer not null default 1 check(revision between 1 and 8192),
 created_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,project_id,id),
 foreign key(subject_id,project_id) references studio_personal_private.projects(subject_id,id) on delete restrict
);
-- Count-only shared budget; contains no project or actor identifiers. A single
-- transactional increment enforces the free-tier cap across serving processes.
create table studio_personal_private.budget(
 singleton boolean primary key default true check(singleton),
 projects integer not null default 0 check(projects between 0 and 512),
 tasks integer not null default 0 check(tasks between 0 and 4096)
);
insert into studio_personal_private.budget default values;
do $tables$ declare n text; begin
 foreach n in array array['projects','tasks','budget'] loop
  execute format('alter table studio_personal_private.%I owner to studio_collab_owner',n);
  execute format('alter table studio_personal_private.%I enable row level security',n);
  execute format('alter table studio_personal_private.%I force row level security',n);
  execute format('revoke all on studio_personal_private.%I from public,studio_collab_runtime,studio_collab_runtime_backend',n);
 end loop;
end $tables$;
create policy personal_projects_only on studio_personal_private.projects to studio_collab_owner
 using (subject_id::text = current_setting('studio_collab.subject_id',true))
 with check (subject_id::text = current_setting('studio_collab.subject_id',true));
create policy personal_tasks_only on studio_personal_private.tasks to studio_collab_owner
 using (subject_id::text = current_setting('studio_collab.subject_id',true))
 with check (subject_id::text = current_setting('studio_collab.subject_id',true));
create policy personal_budget_internal on studio_personal_private.budget to studio_collab_owner using(true) with check(true);

create function studio_personal_private.command(act text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' set row_security=on as $command$
declare who uuid:=studio_collab_private.actor(); needed text[]; project_id_value uuid;
 task_id_value uuid; new_name text; new_description text; new_title text; new_done boolean; rev integer;
 r studio_personal_private.projects%rowtype; t studio_personal_private.tasks%rowtype;
begin
 needed:=case act when 'list' then array[]::text[] when 'get' then array['projectId']
  when 'create' then array['projectId','name','description']
  when 'update' then array['projectId','revision','name','description']
  when 'addTask' then array['projectId','taskId','title']
  when 'setTask' then array['projectId','taskId','revision','done'] else null end;
 if needed is null or jsonb_typeof(p) is distinct from 'object' or not(p ?& needed)
 or exists(select from jsonb_object_keys(p) k where not(k=any(needed)))
 then raise exception 'Invalid command' using errcode='22023'; end if;
 if act='list' then
  return jsonb_build_object('projects',coalesce((
   select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,
    'done',(select count(*) from studio_personal_private.tasks x where x.subject_id=who and x.project_id=v.id and x.done),
    'total',(select count(*) from studio_personal_private.tasks x where x.subject_id=who and x.project_id=v.id))
    order by v.created_at desc,v.id) from studio_personal_private.projects v where v.subject_id=who),'[]'::jsonb));
 end if;
 project_id_value:=studio_collab_private.arg_uuid(p,'projectId');
 if act in ('addTask','setTask') then task_id_value:=studio_collab_private.arg_uuid(p,'taskId'); end if;
 if act in ('create','update') then
  new_name:=btrim(studio_collab_private.arg_text(p,'name',1,80));
  new_description:=studio_collab_private.arg_text(p,'description',0,300);
  if new_name='' then raise exception 'Invalid project name' using errcode='22023'; end if;
 end if;
 if act='addTask' then
  new_title:=btrim(studio_collab_private.arg_text(p,'title',1,160));
  if new_title='' then raise exception 'Invalid task title' using errcode='22023'; end if;
 end if;
 if act in ('setTask','update') then
  if jsonb_typeof(p->'revision') is distinct from 'number' or (p->>'revision') !~ '^[1-9][0-9]{0,3}$'
   or (p->>'revision')::int>8192 then raise exception 'Invalid revision' using errcode='22023'; end if;
  rev:=(p->>'revision')::int;
 end if;
 if act='setTask' then
  if jsonb_typeof(p->'done') is distinct from 'boolean' then raise exception 'Invalid task state' using errcode='22023'; end if;
  new_done:=(p->>'done')::boolean;
 end if;

 if act='create' then
  -- Duplicate submissions serialize per actor before touching the shared budget.
  perform pg_advisory_xact_lock(87125914,hashtext(who::text));
  select * into r from studio_personal_private.projects x where x.subject_id=who and x.id=project_id_value for update;
  if not found then
   if (select count(*) from studio_personal_private.projects x where x.subject_id=who)>=16
   then raise exception 'Capacity reached' using errcode='54000'; end if;
   update studio_personal_private.budget set projects=projects+1 where singleton and projects<512;
   if not found then raise exception 'Capacity reached' using errcode='54000'; end if;
   insert into studio_personal_private.projects(subject_id,id,name,description)
    values(who,project_id_value,new_name,new_description) returning * into r;
  elsif r.name<>new_name or r.description<>new_description then raise exception 'Request changed' using errcode='40001';
  end if;
 elsif act='get' then
  select * into r from studio_personal_private.projects x where x.subject_id=who and x.id=project_id_value for share;
  if not found then raise exception 'Project unavailable' using errcode='42501'; end if;
 else
  select * into r from studio_personal_private.projects x where x.subject_id=who and x.id=project_id_value for update;
  if not found then raise exception 'Project unavailable' using errcode='42501'; end if;
  if act='update' then
   if r.revision<>rev then raise exception 'Project changed' using errcode='40001'; end if;
   if r.name<>new_name or r.description<>new_description then
    if r.revision>=8192 then raise exception 'Capacity reached' using errcode='54000'; end if;
    update studio_personal_private.projects x set name=new_name,description=new_description,revision=x.revision+1
     where x.subject_id=who and x.id=project_id_value returning * into r;
   end if;
  else
   select * into t from studio_personal_private.tasks x where x.subject_id=who and x.project_id=project_id_value and x.id=task_id_value;
   if act='addTask' then
    if not found then
     if (select count(*) from studio_personal_private.tasks x where x.subject_id=who and x.project_id=project_id_value)>=40
     then raise exception 'Capacity reached' using errcode='54000'; end if;
     update studio_personal_private.budget set tasks=tasks+1 where singleton and tasks<4096;
     if not found then raise exception 'Capacity reached' using errcode='54000'; end if;
     insert into studio_personal_private.tasks(subject_id,project_id,id,title) values(who,project_id_value,task_id_value,new_title);
    elsif t.title<>new_title then raise exception 'Request changed' using errcode='40001'; end if;
   else
    if not found then raise exception 'Task unavailable' using errcode='42501'; end if;
    if t.revision<>rev then raise exception 'Task changed' using errcode='40001'; end if;
    if t.done<>new_done then
     if t.revision>=8192 then raise exception 'Capacity reached' using errcode='54000'; end if;
     update studio_personal_private.tasks x set done=new_done,revision=x.revision+1
      where x.subject_id=who and x.project_id=project_id_value and x.id=task_id_value;
    end if;
   end if;
  end if;
 end if;
 perform studio_collab_private.actor();
 return jsonb_build_object('project',jsonb_build_object('id',r.id,'name',r.name,'description',r.description,'revision',r.revision,'tasks',coalesce((
   select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'done',x.done,'revision',x.revision) order by x.created_at,x.id)
    from studio_personal_private.tasks x where x.subject_id=who and x.project_id=project_id_value),'[]'::jsonb)));
end $command$;
alter function studio_personal_private.command(text,jsonb) owner to studio_collab_owner;
revoke all on function studio_personal_private.command(text,jsonb) from public,studio_collab_runtime_backend;
grant execute on function studio_personal_private.command(text,jsonb) to studio_collab_runtime;
commit;
