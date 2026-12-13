#!/usr/bin/env bash
set -euo pipefail
bin="$(pg_config --bindir)"
root="$(mktemp -d /tmp/tmp.XXXXXXXXXX)"
cleanup(){
 "$bin/pg_ctl" -D "$root/data" -m immediate stop >/dev/null 2>&1 || true
 rm -rf -- "$root"
}
trap cleanup EXIT
mkdir "$root/socket"
"$bin/initdb" -D "$root/data" --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
"$bin/pg_ctl" -D "$root/data" -l "$root/log" -o "-h '' -k $root/socket -p 55432" -w start
export PGHOST="$root/socket" PGPORT=55432 PGDATABASE=postgres
unset PGUSER PGSERVICE PGHOSTADDR
"$bin/psql" -Xq -v ON_ERROR_STOP=1 -f tests/fixtures/studio-cloud-repository-fixture.sql \
 -f studio/cloud-repository-candidate.sql -f studio/pages-candidate.sql -f studio/resource-reservations.sql \
 -c 'create role studio_repo_runtime_test login noinherit in role studio_repo_runtime;
     create role studio_edge_test login inherit in role studio_pages_edge;'
node scripts/studio-pages-smoke.mjs
# Keep the archive under the private disposable cluster directory. Restore to
# a distinct database and verify both data integrity and non-publication.
"$bin/pg_dump" -Fc -f "$root/archive" postgres
"$bin/createdb" restored
"$bin/pg_restore" --exit-on-error -d restored "$root/archive"
"$bin/psql" -Xq -v ON_ERROR_STOP=1 -d restored <<'SQL'
do $$
begin
 if (select count(*) from studio_repo_private.repositories)<>4
  or (select count(*) from studio_repo_private.commits)<>8
  or exists(select 1 from studio_repo_private.commits
    where content_sha256<>encode(sha256(convert_to(workspace::text,'UTF8')),'hex'))
  or (select count(*) from studio_repo_private.deployments)<>5
  or exists(select 1 from studio_repo_private.sites where active is not null
    or studio_repo_private.page_file(site_id,'index.html') is not null)
  or (select count(*) from studio_repo_private.resource_receipts)<>2
  then raise exception 'Invalid restored state'; end if;
end $$;
begin;
set local role studio_repo_runtime;
set local studio_repo.owner_id='22222222-2222-4222-8222-222222222222';
do $$
begin
 if exists(select 1 from studio_repo_private.commits) or exists(select 1 from studio_repo_private.deployments)
  then raise exception 'Invalid restored tenant boundary'; end if;
end $$;
rollback;
SQL
echo 'PASS isolated PostgreSQL restore, tenant isolation, commit hashes, quota receipts and unpublished state'
