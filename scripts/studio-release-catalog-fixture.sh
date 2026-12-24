#!/usr/bin/env bash
# Disposable only; never accept a remote endpoint, password or database.
set +x
set -euo pipefail
umask 077
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGPORT PGOPTIONS PGPASSWORD PGPASSFILE PGSSLMODE DATABASE_URL
BIN="${STUDIO_PG_BINDIR:-$(pg_config --bindir)}"
D=$(mktemp -d /tmp/studio-receipt.XXXXXXXX)
openssl rand -hex 32 > "$D/fixture-pass"
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')
cleanup(){ "$BIN/pg_ctl" -D "$D/data" -m immediate -w stop >/dev/null 2>&1 || true; rm -rf -- "$D"; }
trap cleanup EXIT
share=(); if [[ -n "${STUDIO_PG_SHAREDIR:-}" ]]; then share=(-L "$STUDIO_PG_SHAREDIR"); fi
"$BIN/initdb" "${share[@]}" -D "$D/data" --no-locale --auth=scram-sha-256 --pwfile="$D/fixture-pass" -E UTF8 >/dev/null
"$BIN/pg_ctl" -D "$D/data" -l "$D/log" -o "-h 127.0.0.1 -p $port -k '' -c cluster_name=studio-receipt-fixture" -w start >/dev/null
node scripts/studio-release-catalog-fixture.mjs "$D" "$port"
