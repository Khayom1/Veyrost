#!/usr/bin/env bash
# Operator-only. Never configure this command with live access on a CI runner.
set +x
set -euo pipefail
umask 077
ulimit -c 0
fail(){ printf '%s\n' "Account recovery stopped at $stage. No release approval." >&2; exit 1; }
stage=configuration
postgres_clients_match(){
  local expected=$1 tool version
  local pattern='^(pg_dump|pg_restore|psql) \(PostgreSQL\) ([1-9][0-9])\.[0-9]+([[:space:]].*)?$'
  [[ $expected =~ ^[1-9][0-9]$ ]] || return 1
  for tool in pg_dump pg_restore psql; do
    version=$(LC_ALL=C "$tool" --version 2>/dev/null) || return 1
    [[ $version != *$'\n'* && $version != *$'\r'* && $version =~ $pattern && ${BASH_REMATCH[1]} == "$tool" && ${BASH_REMATCH[2]} == "$expected" ]] || return 1
  done
}
# Token-free client check, also used by the Android wrapper before any key or
# temporary provider login is created. It does not inspect connection settings.
if [[ $# == 2 && $1 == --check-clients ]]; then
  stage=postgres-clients
  postgres_clients_match "$2" || fail
  printf 'PostgreSQL %s client tools match. No database connection or token used.\n' "$2"
  exit 0
fi
# A target name is not an isolation boundary. Reject observable target drift
# before reading the key or executing any archived SQL. Network egress still
# must be disabled independently on the private recovery host.
check_recovery_target(){
  [[ $PGDATABASE == account_restore_fixture && ( $PGHOST == 127.0.0.1 || $PGHOST == /* ) ]] || return 1
  [[ $(PGCONNECT_TIMEOUT=10 PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=5000' \
    psql -XqAtw -v ON_ERROR_STOP=1 -c "
      select current_setting('cluster_name')='veyrost-account-recovery'
      and current_database()='account_restore_fixture'
      and current_user=session_user
      and exists(select from pg_roles where rolname=current_user and rolsuper)
      and (inet_server_addr() is null or inet_server_addr() in ('127.0.0.1'::inet,'::1'::inet))
      and not exists(select from regexp_split_to_table(current_setting('listen_addresses'),',') as l(value)
        where btrim(value) not in ('','localhost','127.0.0.1','::1'))
      and not exists(select from pg_namespace where nspname not in ('pg_catalog','information_schema','public','pg_toast'))
      and to_regnamespace('public') is not null
      and not exists(select from pg_depend where refclassid='pg_namespace'::regclass and refobjid=to_regnamespace('public'))
      and not exists(select from pg_class where relnamespace=to_regnamespace('public'))
      and not exists(select from pg_proc where pronamespace=to_regnamespace('public'))
      and not exists(select from pg_extension where extname<>'plpgsql')
      and not exists(select from pg_event_trigger)
      and not exists(select from pg_foreign_server)
      and not exists(select from pg_subscription)
      and not exists(select from pg_publication)
      and not exists(select from pg_replication_slots)
      and not exists(select from pg_prepared_xacts where database=current_database())
      and not exists(select from pg_stat_activity where datname=current_database()
        and backend_type='client backend' and pid<>pg_backend_pid());" 2>/dev/null) == t ]]
}
[[ -z ${PGSERVICE:-} && -z ${PGHOSTADDR:-} && -z ${PGPASSWORD:-} ]] || fail
[[ ${PGDATABASE:-} =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ && -n ${PGUSER:-} && -n ${PGHOST:-} && $PGHOST != *,* ]] || fail
if [[ $# == 1 && $1 == --check-target ]]; then
  stage=isolation
  unset PGOPTIONS
  check_recovery_target || fail
  printf '%s\n' 'TARGET CATALOG READY. Independently verify network isolation, extension versions and roles. No restore executed.'
  exit 0
fi
[[ $# == 3 ]] || fail
for cmd in age psql pg_dump pg_restore sha256sum realpath cat; do command -v "$cmd" >/dev/null || fail; done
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
-- Bind permissions to object and role names. OIDs and ACL order can change
-- between clusters. Hash the catalog stream together with the physical rows.
with relations as (
 select c.*,n.nspname as schema_name
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname in ('public','auth','storage') and c.relkind in ('r','p')
), privileges as (
 select c.schema_name,c.relname,null::name as col,a.*
 from relations c
 cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
 union all
 select c.schema_name,c.relname,t.attname,a.*
 from relations c join pg_attribute t on t.attrelid=c.oid
 cross join lateral aclexplode(t.attacl) a
 where t.attnum>0 and not t.attisdropped
), security_records as (
 select jsonb_build_array('relation',schema_name,relname,relkind,
   pg_get_userbyid(relowner),relrowsecurity,relforcerowsecurity) as record
 from relations
 union all
 select jsonb_build_array('acl',schema_name,relname,col,pg_get_userbyid(grantor),
   case when grantee<>0 then pg_get_userbyid(grantee) end,privilege_type,is_grantable)
 from privileges
 union all
 select jsonb_build_array('policy',c.schema_name,c.relname,p.polname,
   p.polcmd,p.polpermissive,
   array(select case when role_id<>0 then pg_get_userbyid(role_id)::text end collate "C"
         from unnest(p.polroles) role_id order by 1),
   pg_get_expr(p.polqual,c.oid),pg_get_expr(p.polwithcheck,c.oid))
 from relations c join pg_policy p on p.polrelid=c.oid
)
select 'access:' || encode(sha256(convert_to(record::text,'UTF8')),'hex')
from security_records order by record::text collate "C";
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
  printf 'rows-access-v2 %s' "${sum%% *}"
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
  stage=source-toolchain
  source_major=$(printf '%s\n' "select current_setting('server_version_num')::int / 10000;" | sql)
  postgres_clients_match "$source_major"
  stage=source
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
  check_recovery_target || { false; }
  for file in "$archive" "$manifest" "$folder/SHA256SUMS"; do
   [[ -f $file && -O $file && ! -L $file ]] || { false; }
  done
  [[ -O $key && $(stat -c %a "$key") == 600 ]] || { false; }
  stage=integrity
  cd "$folder"
  [[ ${RECOVERY_MANIFEST_SHA256:-} =~ ^[a-f0-9]{64}$ && $(sha256sum SHA256SUMS) == "$RECOVERY_MANIFEST_SHA256  SHA256SUMS" ]]
  [[ $(sha256sum account.dump.age coverage.age) == "$(cat SHA256SUMS)" ]]
  receipt=$(age -d -i "$key" "$manifest")
  [[ ${receipt%%$'\n'*} == "$(sha256sum account.dump.age)" ]]
  evidence=${receipt#*$'\n'}
  [[ ${evidence#*$'\n'} =~ ^rows-access-v2\ [a-f0-9]{64}$ ]]
  # Reject incompatible clients or targets before executing any restored SQL.
  # A newer pg_dump can read an older server, but its output is not guaranteed
  # to restore to that older major version.
  stage=restore-toolchain
  recorded=${evidence%%$'\n'*}
  [[ $recorded =~ ^\[([1-9][0-9]), ]] || { false; }
  source_major=${BASH_REMATCH[1]}
  postgres_clients_match "$source_major"
  target_major=$(sql -c "select current_setting('server_version_num')::int / 10000;")
  [[ $target_major == "$source_major" ]] || { false; }
  stage=integrity
  # Listing may stop after the TOC. Drain the remainder so age authenticates
  # every encrypted chunk before any archived SQL is executed.
  age -d -i "$key" "$archive" | { pg_restore --list >/dev/null || exit 1; cat >/dev/null; }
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
