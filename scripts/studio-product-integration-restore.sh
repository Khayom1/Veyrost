#!/usr/bin/env bash
# Only for the loopback, self-generated combined-product fixture. The second
# physical cluster keeps the product's database-name checks intact.
set +x
set -euo pipefail
umask 077
root=${1:?}; source_port=${2:?}
[[ "$root" =~ ^/tmp/studio-product-pg\.[[:alnum:]]{8}$ && "$source_port" =~ ^[0-9]{4,5}$ ]]
[[ -d "$root" && ! -L "$root" && -O "$root" ]]
target="$root/recovery"
mkdir -m 700 "$target" # fail rather than reuse an existing restore
for tool in pg_dump pg_dumpall pg_restore psql initdb pg_ctl; do
 [[ "$("$tool" --version)" =~ PostgreSQL\)\ 17\. ]]
done
# Do not inherit libpq service files, connection targets or passwords.
export PGHOST=localhost PGHOSTADDR=127.0.0.1 PGPORT="$source_port" PGUSER="$(id -un)"
export PGDATABASE=postgres PGSSLMODE=verify-full PGSSLROOTCERT="$root/data/server.crt" PGPASSFILE="$target/pass"
unset PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGUSER_HOME
source_pw=$(<"$root/admin"); [[ "$source_pw" =~ ^[0-9a-f]{64}$ ]]
printf 'localhost:%s:*:%s:%s\n' "$PGPORT" "$PGUSER" "$source_pw" > "$PGPASSFILE"
test "$(psql -X -wAtqc "select current_setting('cluster_name') || ':' || current_database()" -d veyrost_studio)" = 'studio-product-integration-fixture:veyrost_studio'
pg_dump -w --format=custom --create --file="$target/product.pgd" -d veyrost_studio
# The bootstrap role OID is part of PostgreSQL's role-grant provenance.
# Initialize both clusters under the same synthetic bootstrap identity; skip only
# its single duplicate CREATE. Keep ALTER, GRANTED BY, memberships and ACLs.
[[ "$PGUSER" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]
pg_dumpall -w --roles-only --no-role-passwords --file="$target/roles.raw.sql"
awk -v skip="CREATE ROLE $PGUSER;" '$0==skip {n++;next} {print} END {if(n!=1) exit 1}' "$target/roles.raw.sql" > "$target/roles.sql"
pg_restore --list "$target/product.pgd" > "$target/toc"
for schema in studio_collab_private studio_project_private studio_discussion_private; do
 grep -Eq "TABLE DATA ${schema} " "$target/toc"
done
openssl rand -hex 32 > "$target/admin"
init_args=()
if [[ -n "${STUDIO_PG_SHAREDIR:-}" ]]; then init_args=(-L "$STUDIO_PG_SHAREDIR"); fi
initdb "${init_args[@]}" -D "$target/data" -U "$PGUSER" --auth=scram-sha-256 --pwfile="$target/admin" --no-locale -E UTF8 >/dev/null
openssl req -x509 -nodes -newkey rsa:2048 -days 1 -keyout "$target/data/server.key" \
 -out "$target/data/server.crt" -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' 2>/dev/null
target_port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
[[ "$target_port" != "$source_port" ]]
pg_ctl -D "$target/data" -l "$target/postgresql.log" \
 -o "-h 127.0.0.1 -k '' -p $target_port -c ssl=on -c cluster_name=studio-product-restore-fixture" -w start >/dev/null
export PGPORT="$target_port" PGSSLROOTCERT="$target/data/server.crt"
printf 'localhost:%s:*:%s:%s\n' "$PGPORT" "$PGUSER" "$(<"$target/admin")" > "$PGPASSFILE"
test "$(psql -X -wAtqc "select current_setting('cluster_name')")" = studio-product-restore-fixture
test "$(psql -X -wAtqc "select count(*) from pg_database where datname='veyrost_studio'")" = 0
psql -X -wq -v ON_ERROR_STOP=1 --single-transaction -f "$target/roles.sql" >/dev/null
# --create reproduces database-specific ACLs; it cannot use --single-transaction.
# A failed restore exits before the private target is used by the product.
pg_restore -w --exit-on-error --create --dbname=postgres "$target/product.pgd"
test "$(psql -X -wAtqc "select current_setting('cluster_name') || ':' || current_database()" -d veyrost_studio)" = 'studio-product-restore-fixture:veyrost_studio'
rm -f -- "$target/product.pgd" "$target/roles.sql" "$target/roles.raw.sql" "$target/pass" "$target/toc"
printf '%s\n' "$target_port"
