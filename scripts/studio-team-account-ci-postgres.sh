#!/usr/bin/env bash
# GitHub-hosted disposable Auth acceptance only. No deployment or linked Supabase.
set +x
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux && "${STUDIO_REAL_WORKSPACE_AUTH:-}" == true ]]
[[ "${STUDIO_REAL_WORKSPACE_AUTH_HEAD:-}" == "$(git rev-parse HEAD)" ]]
[[ $# == 2 && -n "${RUNNER_TEMP:-}" ]]
[[ "$1" == "$RUNNER_TEMP"/veyrost-local-auth.*/status.json && "$2" == "$RUNNER_TEMP"/account-release ]]
[[ -f "$1" && ! -L "$1" && -d "$2" && ! -L "$2" ]]
[[ "$(realpath "$1")" == "$1" && "$(realpath "$2")" == "$2" ]]
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE PGSSLROOTCERT PGSSLMODE
fixture_root=$(mktemp -d /tmp/studio-team-pg.XXXXXXXX)
name=veyrost-studio-team-pg-${fixture_root##*.}
cleanup(){
 if [[ -s "$fixture_root/container.id" ]]; then
  local cid
  cid=$(<"$fixture_root/container.id")
  if [[ "$cid" =~ ^[a-f0-9]{64}$ ]]; then docker rm -fv "$cid" >/dev/null 2>&1 || true; fi
 fi
 rm -rf -- "$fixture_root"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# The private host directory is 0700. Only its input child is bound into
# the non-root fixture container; its throwaway SCRAM and TLS material
# must be readable by that container's postgres UID, not by other host users.
mkdir -m 700 "$fixture_root/data"
mkdir -m 755 "$fixture_root/input"
openssl rand -hex 32 >"$fixture_root/admin"
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -keyout "$fixture_root/data/server.key" \
 -out "$fixture_root/data/server.crt" -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' 2>/dev/null
install -m 0444 "$fixture_root/admin" "$fixture_root/input/admin"
install -m 0444 "$fixture_root/data/server.key" "$fixture_root/input/server.key"
install -m 0444 "$fixture_root/data/server.crt" "$fixture_root/input/server.crt"
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')
owner=$(id -un)
[[ "$owner" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]]
# Same pinned PG17 image as account-native-hibp. Host networking is used
# only so the fixture binds to literal runner loopback. No published
# interface, capabilities, repository, provider values or host data mounts.
docker run -d --name "$name" --cidfile "$fixture_root/container.id" --label veyrost.fixture=studio-workspace-auth \
 --network host --user postgres --read-only --cap-drop=ALL --security-opt=no-new-privileges \
 --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=512m --mount "type=bind,source=$fixture_root/input,target=/fixture,readonly" \
 --entrypoint /bin/bash postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9 \
 -euc '
   umask 077
   d=$(mktemp -d /tmp/pg.XXXXXXXX)
   initdb -D "$d" --username "$2" --auth=scram-sha-256 --pwfile=/fixture/admin --no-locale -E UTF8 >/dev/null
   install -m 0600 /fixture/server.key "$d/server.key"
   install -m 0600 /fixture/server.crt "$d/server.crt"
   exec postgres -D "$d" -h 127.0.0.1 -k "" -p "$1" -c ssl=on -c max_connections=12 -c cluster_name=studio-team-runtime-fixture
 ' -- "$port" "$owner" >/dev/null
ready=false
for _ in {1..35}; do
 if docker exec "$name" pg_isready -h 127.0.0.1 -p "$port" -U "$owner" -d postgres >/dev/null 2>&1; then
  ready=true
  break
 fi
 sleep 1
done
[[ "$ready" == true ]]
# The Node acceptance independently verifies PG17, the private fixture
# name, TLS identity, actual loopback and a fresh database before any writes.
STUDIO_AUTH_PAIR_FIXTURE="$fixture_root" STUDIO_AUTH_PAIR_PORT="$port" \
 node --experimental-strip-types scripts/account-local-auth-smoke.mjs "$1" "$2"
