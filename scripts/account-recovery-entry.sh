#!/usr/bin/env bash
# Runs only inside the immutable, networkless recovery image. Private output suppressed.
set +x
set -euo pipefail
umask 077
ulimit -c 0
stage=containment
stop(){ printf 'Recovery stopped at %s. No release approval.\n' "$stage" >&3; exit 1; }
exec 3>&2 2>/dev/null
trap stop ERR
[[ $# == 1 && ( $1 == --check || $1 == --fixture || $1 == --restore ) && $(id -u) != 0 ]]
[[ $(awk '/CapEff:/{print $2}' /proc/self/status) == 0000000000000000 ]]
[[ $(awk '/NoNewPrivs:/{print $2}' /proc/self/status) == 1 ]]
[[ $(awk -F: 'NR>2 {gsub(/ /,"",$1); print $1}' /proc/net/dev) == lo ]]
[[ $(wc -l < /proc/net/route) -le 1 ]]
[[ ! -e /var/run/docker.sock && ! -e /host && ! -e /root/.ssh ]]
[[ $(stat -c %a /work) == 700 && -O /work ]]
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGPASSWORD PGPASSFILE PGOPTIONS
export PGHOST=/work/socket PGPORT=55433 PGUSER=supabase_admin PGDATABASE=postgres
mkdir /work/socket
stage=toolchain
bash /opt/veyrost/scripts/account-postgres-recovery.sh --check-clients 17 >/dev/null
[[ $(age --version) == v1.4.0 ]]
stage=cluster
start_cluster(){
initdb -D /work/data -U supabase_admin --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
cat >> /work/data/postgresql.conf <<'CONF'
listen_addresses = ''
cluster_name = 'veyrost-account-recovery'
shared_preload_libraries = ''
session_preload_libraries = ''
local_preload_libraries = ''
session_replication_role = replica
event_triggers = off
max_connections = 8
shared_buffers = '32MB'
work_mem = '8MB'
maintenance_work_mem = '32MB'
max_wal_size = '128MB'
min_wal_size = '32MB'
wal_level = minimal
max_wal_senders = 0
max_replication_slots = 0
archive_mode = off
autovacuum = off
log_statement = 'none'
log_min_error_statement = panic
CONF
pg_ctl -D /work/data -l /work/postgres.log -o "-k $PGHOST -p $PGPORT" -w start >/dev/null
}
cleanup(){ pg_ctl -D /work/data -m immediate stop >/dev/null 2>&1 || true; }
trap cleanup EXIT
start_cluster
sql(){ psql -XqAtw -v ON_ERROR_STOP=1 "$@"; }
stage=extensions
[[ $(sql -c "SELECT count(*)=5 FROM pg_available_extension_versions WHERE (name,version) IN
 (('plpgsql','1.0'),('pg_stat_statements','1.11'),('pgcrypto','1.3'),('uuid-ossp','1.1'),('supabase_vault','0.3.2'))") == t ]]
createdb account_restore_fixture
PGDATABASE=account_restore_fixture bash /opt/veyrost/scripts/account-postgres-recovery.sh --check-target >/dev/null
if [[ $1 == --check ]]; then
 printf '%s\n' 'RECOVERY ENVIRONMENT READY: PostgreSQL 17.12, five extension binaries, no network, no provider data. No restore executed.'
 exit 0
fi
metadata=/input/metadata.json
archive=/input/archive
identity=/work/identity
if [[ $1 == --fixture ]]; then
 stage=synthetic-legacy-regressions
 # The existing corruption/partial-stream/access regressions run unchanged.
 cleanup
 cd /opt/veyrost
 # Only generated fixture data exists in this mode; no private input is mounted.
 # Keep the last fixture diagnostics available without exposing private runs.
 if ! bash scripts/account-recovery-acceptance.sh > /work/synthetic-tests.log 2>&1; then
  tail -n 12 /work/synthetic-tests.log >&3
  stop
 fi
 stage=synthetic-source
 pg_ctl -D /work/data -l /work/postgres.log -o "-k $PGHOST -p $PGPORT" -w start >/dev/null
 createdb fixture_source
 PGDATABASE=fixture_source sql -f /opt/veyrost/scripts/account-recovery-fixture.sql >/dev/null
 metadata=/work/metadata.json
 PGDATABASE=fixture_source sql -f /opt/veyrost/scripts/account-recovery-metadata.sql > "$metadata"
 archive=/work/archive
 mkdir "$archive"
 age-keygen -o "$identity" 2>/dev/null
 age-keygen -y "$identity" > /work/recipient
 pin=$(sha256sum < /work/recipient)
 PGDATABASE=fixture_source BACKUP_RECIPIENT_SHA256="${pin%% *}" \
   bash /opt/veyrost/scripts/account-postgres-recovery.sh backup "$archive" /work/recipient >/dev/null
 # Recreate the target cluster so the real role generator is exercised, with
 # no source roles, memberships or database objects surviving by coincidence.
 stage=synthetic-clean-cluster
 cleanup
 rm -rf -- /work/data
 start_cluster
 createdb account_restore_fixture
 python3 /opt/veyrost/scripts/account-recovery-metadata.py validate "$metadata"
 python3 /opt/veyrost/scripts/account-recovery-metadata.py roles "$metadata" | sql >/dev/null
else
 stage=metadata
 python3 /opt/veyrost/scripts/account-recovery-metadata.py validate "$metadata"
 python3 /opt/veyrost/scripts/account-recovery-metadata.py roles "$metadata" | sql >/dev/null
 stage=key
 [[ -t 0 && -t 1 ]]
 # age reads its passphrase directly from the private terminal, never argv/env.
 age -d /input/identity.age > "$identity" 2>&3
 chmod 600 "$identity"
fi
stage=metadata
python3 /opt/veyrost/scripts/account-recovery-metadata.py validate "$metadata"
stage=restore
if [[ $1 == --fixture ]]; then
 pin=$(sha256sum < "$archive/SHA256SUMS")
 export RECOVERY_MANIFEST_SHA256=${pin%% *}
else
 IFS= read -r RECOVERY_MANIFEST_SHA256 < /input/manifest-pin
 [[ $RECOVERY_MANIFEST_SHA256 =~ ^[a-f0-9]{64}$ ]]
 export RECOVERY_MANIFEST_SHA256
fi
PGDATABASE=account_restore_fixture bash /opt/veyrost/scripts/account-postgres-recovery.sh restore "$archive" "$identity" >/dev/null
rm -f "$identity"
export PGDATABASE=account_restore_fixture
stage=external-coverage
# Vault root keys are outside logical dumps. Empty current production Vault is
# not evidence about an earlier archive; test the restored archive itself.
[[ $(sql -c "SELECT NOT EXISTS(SELECT FROM vault.secrets) AND NOT EXISTS(SELECT FROM pg_foreign_server)
 AND NOT EXISTS(SELECT FROM pg_subscription) AND NOT EXISTS(SELECT FROM pg_publication)
 AND NOT EXISTS(SELECT FROM pg_replication_slots)
 AND current_setting('shared_preload_libraries')='' AND current_setting('session_replication_role')='replica'
 AND current_setting('event_triggers')='off'
 AND NOT EXISTS(SELECT FROM pg_constraint WHERE NOT convalidated)
 AND NOT EXISTS(SELECT FROM pg_index WHERE NOT indisvalid OR NOT indisready)
 AND NOT EXISTS(SELECT FROM pg_roles WHERE rolcanlogin AND rolname<>'supabase_admin')") == t ]]
stage=ownership
sql -f /opt/veyrost/scripts/account-recovery-metadata.sql > /work/restored-metadata.json
python3 /opt/veyrost/scripts/account-recovery-metadata.py compare "$metadata" /work/restored-metadata.json
stage=hooks
sql <<'SQL' >/dev/null
SELECT format('ALTER EVENT TRIGGER %I DISABLE',evtname) FROM pg_event_trigger
\gexec
SQL
[[ $(sql -c "SELECT NOT EXISTS(SELECT FROM pg_event_trigger WHERE evtenabled<>'D')") == t ]]
if [[ $1 == --fixture ]]; then
 stage=synthetic-isolation
 [[ $(sql -c "SET row_security=on; SET ROLE authenticated; SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000001'; SELECT count(*) FROM public.orders") == 1 ]]
 if sql -c "SET row_security=on; SET ROLE authenticated; SELECT body FROM public.orders" >/dev/null 2>&1; then stop; fi
 [[ $(sql -c "SELECT count(*)=1 FROM auth.mfa_factors WHERE status='verified'") == t ]]
 [[ $(sql -c "SELECT count(*)=6 FROM pg_event_trigger WHERE evtenabled='D'") == t ]]
 [[ $(sql -c "SELECT count(*)=0 FROM public.fixture_events") == t ]]
 printf '%s\n' 'PASS synthetic PostgreSQL 17.12 restore: five real extensions, six disabled hooks, UUID/MFA/ownership, FORCE RLS/grants, two-owner denial, encrypted integrity, partial archive rejection and clean-target rollback.'
else
 printf '%s\n' 'PRIVATE LOGICAL RESTORE VERIFIED. Encrypted row/access receipt and metadata matched; provider logins locked; hooks disabled. Database is discarded on exit.'
 printf '%s\n' 'Production remains BLOCKED: suppression/holds, provider configuration, live credential usability and extension ownership review are separate gates.'
fi
