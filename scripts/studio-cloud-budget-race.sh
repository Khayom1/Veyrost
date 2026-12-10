#!/usr/bin/env bash
set -euo pipefail
# Only for the freshly initialized disposable CI cluster, after the CAS test.
psqlbin="$1"; socket="$2"; port="$3"; tmp="$4"
args=(-X -qAt -v ON_ERROR_STOP=1 -h "$socket" -p "$port" -d postgres)
# Simulate one remaining creation slot, independently of existing test fixture size.
"$psqlbin" "${args[@]}" -c 'update studio_repo_private.global_budget set repositories=99'
writer(){
 "$psqlbin" "${args[@]}" -v who="$1" <<'SQL'
\set VERBOSITY verbose
begin;
set local role studio_repo_runtime;
select set_config('studio_repo.owner_id',:'who',true);
select * from studio_repo_private.create_repository('Budget race','{"name":"Budget race","files":[],"active":null}');
select pg_sleep(0.25);
commit;
SQL
}
set +e
writer 11111111-1111-4111-8111-111111111111 > "$tmp/budget-a.log" 2>&1 & a=$!
writer 22222222-2222-4222-8222-222222222222 > "$tmp/budget-b.log" 2>&1 & b=$!
wait "$a"; x=$?
wait "$b"; y=$?
set -e
if [[ "$x" == 0 && "$y" != 0 ]]; then grep -q '54000' "$tmp/budget-b.log"
elif [[ "$x" != 0 && "$y" == 0 ]]; then grep -q '54000' "$tmp/budget-a.log"
else echo "Expected exactly one owner to acquire final global slot" >&2; exit 1; fi
"$psqlbin" "${args[@]}" <<'SQL'
do $$
begin
 if (select repositories from studio_repo_private.global_budget)<>100 then raise exception 'global quota exceeded or not reserved';end if;
 if (select count(*) from studio_repo_private.repositories where name='Budget race')<>1 then raise exception 'unexpected repository count';end if;
 if (select sum(source_bytes) from studio_repo_private.owner_budget)<>(select source_bytes from studio_repo_private.global_budget) then raise exception 'quota ledger mismatch';end if;
 if (select sum(octet_length(workspace::text)) from studio_repo_private.commits)<>(select source_bytes from studio_repo_private.global_budget) then raise exception 'partial source reservation';end if;
 if (select count(*) from studio_repo_private.commits c join studio_repo_private.repositories r using(owner_id,repository_id) where r.name='Budget race')<>1 then raise exception 'partial root commit';end if;
 if (select count(*) from studio_repo_private.audit a join studio_repo_private.repositories r using(owner_id,repository_id) where r.name='Budget race')<>1 then raise exception 'partial audit';end if;
end $$;
SQL
echo "PASS global quota: two independent owners compete for final slot; exactly one succeeds"
