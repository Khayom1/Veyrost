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
case "$mode" in
 backup)
  stage=source
  [[ $PGHOST == 127.0.0.1 || $PGHOST == /* || ${PGSSLMODE:-} == verify-full ]] || { false; }
  [[ $(cat "$key") =~ ^age1[a-z0-9]{58}$ ]] || { false; }
  [[ ${BACKUP_RECIPIENT_SHA256:-} =~ ^[a-f0-9]{64}$ && $(sha256sum < "$key") == "$BACKUP_RECIPIENT_SHA256  -" ]]
  [[ ! -e $archive && ! -e $manifest && ! -e $folder/SHA256SUMS ]] || { false; }
  work=$(mktemp -d "$folder/.partial.XXXXXXXX")
  trap 'rm -f -- "$work/account.dump.age" "$work/coverage.age" "$work/SHA256SUMS"; rmdir "$work"' EXIT
  export PGOPTIONS='-c default_transaction_read_only=on -c idle_in_transaction_session_timeout=900000'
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
  stage=archive
  pg_dump -w -Fc --lock-wait-timeout=5s --snapshot="$snapshot" | age -R "$key" -o "$work/account.dump.age"
  printf '%s\n' 'rollback;' '\q' >&"$input"
  wait "$backend"
  (
   cd "$work"
   digest=$(sha256sum account.dump.age)
   printf '%s\n%s\n' "$digest" "$receipt" | age -R "$key" -o coverage.age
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
  age -d -i "$key" "$archive" | pg_restore --list >/dev/null
  stage=restore
  age -d -i "$key" "$archive" | pg_restore -w --exit-on-error --single-transaction -d account_restore_fixture >/dev/null
  stage=coverage
  [[ $(sql -c "$coverage") == "${receipt#*$'\n'}" ]]
  printf '%s\n' 'Isolated restore matched the encrypted coverage record. Suppression, provider and application checks remain required.'
  ;;
 *) false ;;
esac
