#!/usr/bin/env bash
# Disposable local PostgreSQL only. No operator settings or hosted access.
set +x
set -euo pipefail
umask 077
root=$(mktemp -d /tmp/veyrost-recovery.XXXXXXXX)
export PATH="$(pg_config --bindir):$PATH"
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE
export PGHOST="$root/socket" PGPORT=55433 PGUSER="$(id -un)" PGDATABASE=postgres
mkdir "$PGHOST"
cleanup(){
  pg_ctl -D "$root/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf -- "$root"
}
trap cleanup EXIT
initdb -D "$root/data" --auth-local=trust --auth-host=reject --no-locale -E UTF8 >/dev/null
pg_ctl -D "$root/data" -l "$root/log" -o "-h '' -k $PGHOST -p $PGPORT -c cluster_name=veyrost-account-recovery" -w start
psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
create schema auth;
create schema storage;
create table auth.users (id int primary key,encrypted_password text);
create table auth.identities(id int);
create table auth.mfa_factors(id int);
create table public.orders(id int,customer int, contract jsonb, created timestamptz default now());
create table storage.objects(id int);
create table storage.buckets(id int);
insert into auth.users values (1,'synthetic'),(2,null);
insert into auth.identities values(2),(1);
insert into auth.mfa_factors values(1);
insert into public.orders(id,customer,contract) values(15,1,'{"a":1}'),(16,2,'{"b":"hello"}');
alter table public.orders enable row level security;
create policy owners on public.orders using(false);
SQL
age-keygen -o "$root/key" 2>/dev/null
age-keygen -y "$root/key" > "$root/pub"
export BACKUP_RECIPIENT_SHA256
BACKUP_RECIPIENT_SHA256=$(sha256sum < "$root/pub" | cut -d' ' -f1)
backup(){
  mkdir "$root/$1"
  bash scripts/account-postgres-recovery.sh backup "$root/$1" "$root/pub"
}
restore(){
  local pin
  pin=$(sha256sum < "$root/$1/SHA256SUMS" | cut -d' ' -f1)
  RECOVERY_MANIFEST_SHA256="$pin" PGTZ=UTC PGDATABASE=account_restore_fixture \
    bash scripts/account-postgres-recovery.sh restore "$root/$1" "$root/key"
}
reject(){
  local stage=$1
  shift
  if "$@" >"$root/result" 2>&1; then echo "Unexpected success at $stage"; exit 1; fi
  grep -Fq "Account recovery stopped at $stage." "$root/result"
}
backup old
psql -Xq -v ON_ERROR_STOP=1 -c "update public.orders set customer=2 where id=15;"
backup new
# Deliberately combine a valid new archive with the old content checksum.
# The count receipt and the archive SHA both match, the owner does not.
mkdir "$root/mixed"
cp "$root/new/account.dump.age" "$root/mixed"
(
  cd "$root/mixed"
  {
    sha256sum account.dump.age
    age -d -i "$root/key" "$root/old/coverage.age" | tail -n +2
  } | age -R "$root/pub" -o coverage.age
  sha256sum account.dump.age coverage.age > SHA256SUMS
)
createdb account_restore_fixture
reject fingerprint restore mixed
# A failed verification leaves a quarantined target. Only this local fixture
# may discard it and start over in a new, empty database.
dropdb account_restore_fixture
createdb account_restore_fixture
printf x >> "$root/old/account.dump.age"
reject integrity restore old
restore new
reject isolation restore new
psql -Xq -v ON_ERROR_STOP=1 -c "insert into storage.objects values(1);"
reject storage backup nonempty
test ! -e "$root/nonempty/SHA256SUMS"
echo 'PASS encrypted restore, owner mismatch, tampering, occupied target and nonempty Storage'
