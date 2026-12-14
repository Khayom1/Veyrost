#!/usr/bin/env bash
# Run interactively on the owner's private device. No provider secret in argv.
set +x
set -euo pipefail
umask 077
ulimit -c 0
stage=setup
stop(){ printf 'STOP %s. Revoke temporary access in Supabase.\n' "$stage" >&2; exit 1; }
trap stop ERR
stage=terminal
[[ -t 0 && -t 1 ]] || stop
stage=arguments
[[ $# == 0 || ( $# == 1 && $1 == --check ) ]] || stop
stage=private-home
[[ $HOME == /* && -O $HOME ]] || stop
for tool in curl jq age age-keygen sha256sum pg_dump pg_restore psql; do
  stage="missing-$tool"
  command -v "$tool" >/dev/null || stop
done
stage=operator-hash
dir=$(cd "$(dirname "$0")" && pwd -P)
operator=$dir/account-postgres-recovery.sh
[[ $(sha256sum < "$operator") == '488d3da4d4c9542bcb203fe7db4ef1c8bbc3ce0d1d8c375a1c6ba1d0cad05043  -' ]] || stop
stage=postgres-clients
# This operator is reviewed for the current PostgreSQL 17 source. A provider
# upgrade requires a new review; do not silently use a newer Android client.
bash "$operator" --check-clients 17 || stop
stage=private-folder
work=$(mktemp -d "$HOME/.veyrost-run.XXXXXXXX")
trap 'unset pat secret response; rm -f -- "$work/pass" "$work/root.crt"; rmdir "$work"' EXIT
trap 'exit 1' HUP INT TERM
stage=certificate
curl -qfsS --proto '=https' --max-time 30 -o "$work/root.crt" \
 https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
[[ $(sha256sum < "$work/root.crt") == '700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7  -' ]] || stop
validate_recipient(){
  [[ $1 =~ ^age1[a-z0-9]{58}$ || $1 =~ ^age1pq1[a-z0-9]{1952}$ ]]
}
if [[ ${1:-} == --check ]]; then
  stage=age-compatibility
  trial=$(age-keygen 2>/dev/null | age-keygen -y)
  validate_recipient "$trial" || stop
  age -r "$trial" </dev/null >/dev/null
  stage=postgres-clients
  pg_dump --version
  pg_restore --version
  psql --version
  age --version
  printf '%s\n' 'READY for PostgreSQL 17 client preflight only. No database connection or token used. Restore remains required.'
  exit 0
fi
stage=key
safe=$(mktemp -d "$HOME/veyrost-key.XXXXXXXX")
out=$(mktemp -d "$HOME/veyrost-backup.XXXXXXXX")
printf '%s\n' 'Choose a NEW recovery passphrase. Save it separately. Confirm it, then unlock once to verify.'
age-keygen 2>/dev/null | age -p -o "$safe/identity.age"
age -d "$safe/identity.age" | age-keygen -y > "$safe/recipient"
validate_recipient "$(cat "$safe/recipient")" || stop
pin=$(sha256sum < "$safe/recipient")
stage=token
unset pat secret response
IFS= read -rs -p 'Temporary Veyrost-only Supabase token (hidden): ' pat
printf '\n'
[[ $pat =~ ^sbp_[a-zA-Z0-9_.-]{20,500}$ ]] || stop
api(){
  local path=$1
  shift
  printf 'Authorization: Bearer %s\n' "$pat" | curl -qfsS --proto '=https' \
    --max-time 30 --header @- "$@" "https://api.supabase.com/v1/projects$path"
}
stage=project
ref=$(api '' | jq -er 'if length==1 and .[0].name=="Veyrost" and .[0].status=="ACTIVE_HEALTHY" then .[0].ref else empty end')
[[ $ref =~ ^[a-z0-9]{20}$ ]] || stop
stage=pooler
host=$(api "/$ref/config/database/pooler" | jq -er --arg ref "$ref" \
 '[.[] | select(.identifier==$ref and .db_name=="postgres") | .db_host] | unique | if length==1 then .[0] else empty end')
[[ $host =~ ^[a-z0-9-]+\.pooler\.supabase\.com$ ]] || stop
stage=login
response=$(api "/$ref/cli/login-role" -H 'Content-Type: application/json' --data '{"read_only":true}')
unset pat
role=$(printf '%s' "$response" | jq -er '.role | strings')
secret=$(printf '%s' "$response" | jq -er '.password | strings')
unset response
[[ $role =~ ^cli_login_[a-z0-9_]{1,50}$ && -n $secret && $secret != *$'\n'* && $secret != *$'\r'* ]] || stop
secret=${secret//\\/\\\\}
secret=${secret//:/\\:}
printf '%s:5432:postgres:%s.%s:%s\n' "$host" "$role" "$ref" "$secret" > "$work/pass"
unset secret
connection=(env -i PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-$work}" PGSSLMODE=verify-full
 PGSSLROOTCERT="$work/root.crt" PGPASSFILE="$work/pass" PGHOST="$host" PGPORT=5432 PGDATABASE=postgres
 PGUSER="$role.$ref" PGCONNECT_TIMEOUT=12)
stage=reader
ok=$("${connection[@]}" psql -XqAtw -v ON_ERROR_STOP=1 2>/dev/null <<'SQL'
begin read only;
set local role supabase_read_only_user;
select current_user='supabase_read_only_user' and current_database()='postgres'
 and exists(select from pg_roles where rolname=current_user and rolbypassrls and not rolsuper)
 and not exists(select from storage.objects)
 and not exists(select from pg_class c where c.relkind in ('r','p')
  and c.relnamespace in ('auth'::regnamespace,'storage'::regnamespace,'public'::regnamespace)
  and (not has_table_privilege(c.oid,'SELECT') or has_table_privilege(c.oid,'INSERT,UPDATE,DELETE')));
rollback;
SQL
)
[[ $ok == t ]] || stop
stage=archive
"${connection[@]}" ACCOUNT_CLI_READER=1 BACKUP_RECIPIENT_SHA256="${pin%% *}" \
 bash "$operator" backup "$out" "$safe/recipient"
stage=checksum
(cd "$out" && sha256sum --check SHA256SUMS)
printf 'BACKUP CREATED. RESTORE STILL REQUIRED.\nArchive: %s\nProtected key: %s\n' "$out" "$safe"
printf 'Save the following manifest pin separately. Revoke the temporary Supabase token now.\n'
sha256sum "$out/SHA256SUMS"
