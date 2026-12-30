#!/usr/bin/env bash
# Offline test only. Never accepts hosted URLs, live secrets, or live storage paths.
set +x
set -euo pipefail
umask 077
export PATH="${STUDIO_PG_BINDIR:-$(pg_config --bindir)}:$PATH"
unset PGHOST PGPORT PGUSER PGDATABASE PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE PGSSLROOTCERT PGSSLMODE
fixture_root="$(mktemp -d /tmp/studio-node-deploy.XXXXXXXX)"
cleanup(){ pg_ctl -D "$fixture_root/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf -- "$fixture_root"; }
trap cleanup EXIT
openssl rand -hex 32 >"$fixture_root/admin"
init_args=()
if [[ -n "${STUDIO_PG_SHAREDIR:-}" ]]; then init_args=(-L "$STUDIO_PG_SHAREDIR"); fi
initdb "${init_args[@]}" -D "$fixture_root/data" --auth=scram-sha-256 --pwfile="$fixture_root/admin" --no-locale -E UTF8 >/dev/null
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -keyout "$fixture_root/data/server.key" \
 -out "$fixture_root/data/server.crt" -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' 2>/dev/null
db_port="$(python3 -c 'import socket; s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')"
pg_ctl -D "$fixture_root/data" -l "$fixture_root/pg.log" -o "-h 127.0.0.1 -k '' -p $db_port -c ssl=on -c cluster_name=studio-node-deploy-fixture" -w start
node scripts/studio-node-deploy-smoke.mjs "$fixture_root" "$db_port"
