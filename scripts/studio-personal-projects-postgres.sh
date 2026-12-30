#!/usr/bin/env bash
# Isolated PostgreSQL + Chromium fixture only. Never connects to a remote DB.
set +x
set -euo pipefail
umask 077
export PATH="${STUDIO_PG_BINDIR:-$(pg_config --bindir)}:$PATH"
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE PGSSLROOTCERT PGSSLMODE
root=$(mktemp -d /tmp/studio-personal-pg.XXXXXXXX)
cleanup(){
 pg_ctl -D "$root/data" -m immediate stop >/dev/null 2>&1 || true
 rm -rf -- "$root"
}
trap cleanup EXIT
openssl rand -hex 32 >"$root/admin"
args=()
if [[ -n "${STUDIO_PG_SHAREDIR:-}" ]]; then args=(-L "$STUDIO_PG_SHAREDIR"); fi
initdb "${args[@]}" -D "$root/data" --auth=scram-sha-256 --pwfile="$root/admin" --no-locale -E UTF8 >/dev/null
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -keyout "$root/data/server.key" \
 -out "$root/data/server.crt" -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' 2>/dev/null
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
pg_ctl -D "$root/data" -l "$root/log" -o "-h 127.0.0.1 -k '' -p $port -c ssl=on -c cluster_name=studio-personal-fixture" -w start
export XDG_CONFIG_HOME="$root/chromium-config" XDG_CACHE_HOME="$root/chromium-cache"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
node scripts/studio-personal-projects-postgres.mjs "$root" "$port"
