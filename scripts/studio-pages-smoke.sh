#!/usr/bin/env bash
set -euo pipefail
bin="$(pg_config --bindir)"
root="$(mktemp -d)"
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
