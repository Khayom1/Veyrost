#!/usr/bin/env bash
# Operator-only. Never configure this command with live access on a CI runner.
set +x
set -euo pipefail
umask 077
ulimit -c 0
fail(){ printf '%s\n' "Account recovery stopped at $stage. No release approval." >&2; exit 1; }
stage=configuration
[[ $# == 3 && -z ${PGSERVICE:-} && -z ${PGHOSTADDR:-} && -z ${PGPASSWORD:-} ]] || fail
[[ ${PGDATABASE:-} =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ && -n ${PGUSER:-} && -n ${PGHOST:-} ]] || fail
for cmd in age psql pg_dump pg_restore sha256sum realpath; do command -v "$cmd" >/dev/null || fail; done
mode=$1
folder=$(realpath -e -- "$2")
key=$(realpath -e -- "$3")
[[ -d $folder && -O $folder && $(stat -c %a "$folder") == 700 && -f $key && $key != "$folder/"* ]] || fail
[[ $folder != "$(cd "$(dirname "$0")/.." && pwd -P)"* ]] || fail
archive=$folder/account.dump.age
manifest=$folder/coverage.age
export PGCONNECT_TIMEOUT=10
unset PGOPTIONS
# All output from libpq, age and restored SQL is private. Only progress stages
# leave this process. Never print a row, a password, an endpoint or a key.
exec 3>&2 2>/dev/null
trap 'printf "Account recovery stopped at %s. No release approval.\n" "$stage" >&3' ERR
sql(){ psql -XqAtw -v ON_ERROR_STOP=1 "$@"; }
coverage="select json_build_array(
 current_setting('server_version_num')::int / 10000,
 (select count(*) from auth.users),
 (select count(*) from auth.identities),
 (select count(*) from auth.mfa_factors),
 (select count(*) from auth.users where encrypted_password is not null),
 (select count(*) from storage.buckets),
 (select count(*) from storage.objects),
 (select count(*) from public.orders),
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and relrowsecurity),
 (select count(*) from pg_policies where schemaname in ('public','storage'))
)::text;"
# Stream ordered row digests, never row data, into one private checksum. Include
# each physical table's name even when empty. Partition leaves are visited once.
fingerprint(){
  local snap=${1:-} sum importing=false
  [[ -z $snap || $snap =~ ^[A-Fa-f0-9]+-[A-Fa-f0-9]+-[0-9]+$ ]] || return 1
  if [[ -n $snap ]]; then importing=true; fi
  sum=$(sql -v snapshot="$snap" -v importing="$importing" <<'SQL' | sha256sum
begin isolation level repeatable read read only;
\if :importing
set transaction snapshot :'snapshot';
\endif
set local search_path=pg_catalog;
set local timezone='UTC';
set local datestyle='ISO, YMD';
set local intervalstyle='iso_8601';
set local bytea_output='hex';
set local extra_float_digits=3;
set local row_security=off;
select format($stmt$
  select 'table:' || encode(convert_to(%L, 'UTF8'),'hex');
  copy (select sha256(convert_to(to_jsonb(t)::text,'UTF8')) as digest
        from only %I.%I as t order by digest) to stdout;
$stmt$,format('%I.%I',n.nspname,c.relname),n.nspname,c.relname)
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','auth','storage') and c.relkind='r'
order by n.nspname::text collate "C", c.relname::text collate "C"
\gexec
rollback;
SQL
  ) || return 1
  [[ $sum =~ ^[0-9a-f]{64}\ \ -$ ]] || return 1
  printf 'rows-v1 %s' "${sum%% *}"
}
case "$mode" in
 backup)
  stage=source
  [[ $PGHOST == 127.0.0.1 || $PGHOST == /* || ${PGSSLMODE:-} == verify-full ]] || { false; }
  recipient=$(cat "$key")
  # age 1.4 generates hybrid ML-KEM-768 + X25519 recipients by default.
  # Keep a single native recipient and let age validate the Bech32 checksum.
  [[ $recipient =~ ^age1[a-z0-9]{58}$ || $recipient =~ ^age1pq1[a-z0-9]{1952}$ ]] || { false; }
  [[ ${BACKUP_RECIPIENT_SHA256:-} =~ ^[a-f0-9]{64}$ && $(sha256sum < "$key") == "$BACKUP_RECIPIENT_SHA256  -" ]]
  # Encrypt to the exact pinned bytes even if another process rotates the file.
  [[ $(printf '%s' "$recipient" | sha256sum) == "$BACKUP_RECIPIENT_SHA256  -" ||
     $(printf '%s\n' "$recipient" | sha256sum) == "$BACKUP_RECIPIENT_SHA256  -" ]]
  [[ ! -e $archive && ! -e $manifest && ! -e $folder/SHA256SUMS ]] || { false; }
  work=$(mktemp -d "$folder/.partial.XXXXXXXX")
  trap 'rm -f -- "$work/account.dump.age" "$work/coverage.age" "$work/SHA256SUMS"; rmdir "$work"' EXIT
  export PGOPTIONS='-c default_transaction_read_only=on -c row_security=off -c idle_in_transaction_session_timeout=900000'
  dump_role=()
  if [[ ${ACCOUNT_CLI_READER:-} == 1 ]]; then
   # The temporary login can be a member of the managed reader. Role
   # attributes such as BYPASSRLS do not propagate through inheritance.
   sql(){ psql -XqAtw -v ON_ERROR_STOP=1 "$@" -c 'set role supabase_read_only_user' -f -; }
   dump_role=(--role=supabase_read_only_user)
  fi
  coproc SNAPSHOT { sql; }
  backend=$SNAPSHOT_PID
  input=${SNAPSHOT[1]}
  output=${SNAPSHOT[0]}
  printf '%s\n' 'begin isolation level repeatable read read only;' 'select pg_export_snapshot();' "$coverage" 'select count(*) from storage.objects;' >&"$input"
  read -r snapshot <&"$output"
  read -r receipt <&"$output"
  read -r objects <&"$output"
  stage=storage
  [[ $objects == 0 ]] || { false; }
  stage=fingerprint
  [[ -n $snapshot ]]
  rows=$(fingerprint "$snapshot")
  stage=archive
  pg_dump -w -Fc "${dump_role[@]}" --lock-wait-timeout=5s --snapshot="$snapshot" | age -r "$recipient" -o "$work/account.dump.age"
  printf '%s\n' 'rollback;' '\q' >&"$input"
  wait "$backend"
  (
   cd "$work"
   digest=$(sha256sum account.dump.age)
   printf '%s\n%s\n%s\n' "$digest" "$receipt" "$rows" | age -r "$recipient" -o coverage.age
   sha256sum account.dump.age coverage.age > SHA256SUMS
   for f in account.dump.age coverage.age SHA256SUMS; do ln "$f" "$folder/$f"; done
  )
  printf '%s\n' 'Encrypted logical dump created. Separate restore verification is required.'
  ;;
 restore)
  stage=isolation
  [[ $PGDATABASE == account_restore_fixture && ( $PGHOST == 127.0.0.1 || $PGHOST == /* ) ]] || { false; }
  [[ -O $key && $(stat -c %a "$key") == 600 ]] || { false; }
  [[ $(sql -c "select current_setting('cluster_name')='veyrost-account-recovery'
   and current_database()='account_restore_fixture' and to_regnamespace('auth') is null
   and to_regnamespace('storage') is null and not exists(select from pg_class where relnamespace='public'::regnamespace);") == t ]] || { false; }
  stage=integrity
  cd "$folder"
  [[ ${RECOVERY_MANIFEST_SHA256:-} =~ ^[a-f0-9]{64}$ && $(sha256sum SHA256SUMS) == "$RECOVERY_MANIFEST_SHA256  SHA256SUMS" ]]
  [[ $(sha256sum account.dump.age coverage.age) == "$(cat SHA256SUMS)" ]]
  receipt=$(age -d -i "$key" "$manifest")
  [[ ${receipt%%$'\n'*} == "$(sha256sum account.dump.age)" ]]
  evidence=${receipt#*$'\n'}
  [[ ${evidence#*$'\n'} =~ ^rows-v1\ [a-f0-9]{64}$ ]]
  age -d -i "$key" "$archive" | pg_restore --list >/dev/null
  stage=restore
  age -d -i "$key" "$archive" | pg_restore -w --exit-on-error --single-transaction -d account_restore_fixture >/dev/null
  stage=coverage
  [[ $(sql -c "$coverage") == "${evidence%%$'\n'*}" ]]
  stage=fingerprint
  verified=$(fingerprint)
  [[ $verified == "${evidence#*$'\n'}" ]]
  printf '%s\n' 'Isolated restore matched the encrypted coverage record. Suppression, provider and application checks remain required.'
  ;;
 *) false ;;
esac
