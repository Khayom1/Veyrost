#!/usr/bin/env bash
# Disposable data only. PostgreSQL uses loopback TCP, TLS and SCRAM; no Unix
# socket or hosted endpoint is used. No production credentials are accepted.
set +x
set -euo pipefail
umask 077
export PATH="${STUDIO_PG_BINDIR:-$(pg_config --bindir)}:$PATH"
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE PGSSLROOTCERT PGSSLMODE
fixture_root=$(mktemp -d /tmp/studio-product-pg.XXXXXXXX)
cleanup(){
 if [[ -f "$fixture_root/recovery/data/PG_VERSION" ]]; then pg_ctl -D "$fixture_root/recovery/data" -m immediate stop >/dev/null 2>&1 || true; fi
 pg_ctl -D "$fixture_root/data" -m immediate stop >/dev/null 2>&1 || true
 rm -rf -- "$fixture_root"
}
trap cleanup EXIT
openssl rand -hex 32 >"$fixture_root/admin"
init_args=()
if [[ -n "${STUDIO_PG_SHAREDIR:-}" ]]; then init_args=(-L "$STUDIO_PG_SHAREDIR"); fi
initdb "${init_args[@]}" -D "$fixture_root/data" --auth=scram-sha-256 --pwfile="$fixture_root/admin" --no-locale -E UTF8 >/dev/null
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -keyout "$fixture_root/data/server.key" \
 -out "$fixture_root/data/server.crt" -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' 2>/dev/null
fixture_port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
pg_ctl -D "$fixture_root/data" -l "$fixture_root/log" \
 -o "-h 127.0.0.1 -k '' -p $fixture_port -c ssl=on -c cluster_name=studio-product-integration-fixture" -w start
export XDG_CONFIG_HOME="$fixture_root/chromium-config"
export XDG_CACHE_HOME="$fixture_root/chromium-cache"
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
node scripts/studio-product-integration-postgres.mjs "$fixture_root" "$fixture_port"
node scripts/studio-personal-keyboard-browser.mjs
node scripts/studio-invite-choice-browser.mjs
node scripts/studio-navigation-locale-browser.mjs
