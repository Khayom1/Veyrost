#!/usr/bin/env bash
set -euo pipefail
# Arguments are supplied only by the disposable PostgreSQL workflow.
psqlbin="$1"; socket="$2"; port="$3"; tmp="$4"
args=(-X -qAt -v ON_ERROR_STOP=1 -h "$socket" -p "$port" -d postgres)
ids=$("$psqlbin" "${args[@]}" -f tests/fixtures/studio-cloud-repository-race.sql | tail -n 1)
read -r repo head <<< "$ids"
uuid='^[0-9a-f-]{36}$'
[[ "$repo" =~ $uuid && "$head" =~ $uuid ]]
writer(){
 "$psqlbin" "${args[@]}" -v repo="$repo" -v head="$head" -v value="$1" <<'SQL'
\set VERBOSITY verbose
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
select * from studio_repo_private.append_commit(:'repo',2,'feature',:'head',jsonb_build_object('name','Race','files',jsonb_build_array(jsonb_build_object('path','a.txt','source',:'value')),'active','a.txt'),'Race change');
select pg_sleep(0.25);
commit;
SQL
}
set +e
writer one > "$tmp/writer-one.log" 2>&1 & one=$!
writer two > "$tmp/writer-two.log" 2>&1 & two=$!
wait "$one"; a=$?
wait "$two"; b=$?
set -e
if [[ "$a" == 0 && "$b" != 0 ]]; then grep -q '40001' "$tmp/writer-two.log"
elif [[ "$a" != 0 && "$b" == 0 ]]; then grep -q '40001' "$tmp/writer-one.log"
else echo "Expected exactly one writer to succeed" >&2; exit 1; fi
"$psqlbin" "${args[@]}" -v repo="$repo" <<'SQL'
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id','11111111-1111-4111-8111-111111111111',true);
select set_config('studio_repo.fixture_repo',:'repo',true);
do $$
declare r uuid:=current_setting('studio_repo.fixture_repo')::uuid;
begin
 if (select revision from studio_repo_private.repositories where repository_id=r)<>3 or (select count(*) from studio_repo_private.commits where repository_id=r)<>2 or (select count(*) from studio_repo_private.audit where repository_id=r)<>3 then raise exception 'race left partial state'; end if;
end $$;
rollback;
SQL
echo "PASS concurrent clients: exactly one revision-CAS writer, no partial state"
