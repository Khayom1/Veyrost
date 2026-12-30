#!/usr/bin/env bash
# Disposable TLS/SCRAM-only fallback for systems that cannot bind Unix sockets.
set +x
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGDATABASE PGUSER PGOPTIONS PGPASSWORD PGPASSFILE PGSSLROOTCERT PGSSLMODE
root=$(mktemp -d /tmp/veyrost-account-sso-pg.XXXXXXXX)
trap 'pg_ctl -D "$root/data" -m fast stop >/dev/null 2>&1 || true; rm -rf -- "$root"' EXIT
openssl rand -hex 32 > "$root/password"
initdb -D "$root/data" --auth=scram-sha-256 --pwfile="$root/password" --no-locale -E UTF8 >/dev/null
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -keyout "$root/data/server.key" -out "$root/data/server.crt" -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' 2>/dev/null
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
pg_ctl -D "$root/data" -l "$root/pg.log" -o "-h 127.0.0.1 -k '' -p $port -c ssl=on -c cluster_name=veyrost-sso-catalog-fixture" -w start >/dev/null
export PGHOST=127.0.0.1 PGPORT="$port" PGUSER="$(id -un)" PGSSLMODE=verify-full PGSSLROOTCERT="$root/data/server.crt" PGPASSFILE="$root/client.pgpass" ACCOUNT_SSO_TLS_FIXTURE="$root"
printf '127.0.0.1:%s:*:%s:%s\n' "$port" "$PGUSER" "$(cat "$root/password")" > "$PGPASSFILE"
createdb account_sso_fixture
export PGDATABASE=account_sso_fixture
node --test tests/account-sso-catalog-gate.test.mjs
node scripts/account-sso-catalog-acceptance.mjs
psql -XqAtw -v ON_ERROR_STOP=1 -f supabase/ACCOUNT-SSO-PREFLIGHT.sql
