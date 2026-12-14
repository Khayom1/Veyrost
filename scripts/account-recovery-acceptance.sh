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
create role fixture_reader nologin;
create role supabase_read_only_user nologin bypassrls in role pg_read_all_data;
grant supabase_read_only_user to current_user;
create table auth.users (id int primary key,subject uuid unique,encrypted_password text);
create table auth.identities(id int);
create table auth.mfa_factors(id int, subject uuid references auth.users(subject), status text);
create table public.orders(id int,customer int, contract jsonb, created timestamptz default now());
create table storage.objects(id int);
create table storage.buckets(id int);
-- A nontrivial, poorly compressible payload exercises full archive streaming
-- rather than relying on a small ciphertext fitting into the pipe buffer.
create table public.fixture_payload(id int primary key, payload bytea);
insert into public.fixture_payload
select 1, decode(string_agg(md5(i::text),'' order by i),'hex') from generate_series(1,16384) i;
insert into auth.users values (1,'00000000-0000-4000-8000-000000000001','synthetic'),(2,'00000000-0000-4000-8000-000000000002',null);
insert into auth.identities values(2),(1);
insert into auth.mfa_factors values(1,'00000000-0000-4000-8000-000000000001','verified');
insert into public.orders(id,customer,contract) values(15,1,'{"a":1}'),(16,2,'{"b":"hello"}'),(17,1,null);
alter table public.orders enable row level security;
alter table public.orders force row level security;
grant select(id) on public.orders to fixture_reader;
create policy owners on public.orders to fixture_reader using(customer=1);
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
# A newer dump client can read an older server, yet produce an archive that
# cannot be restored to that source major. Reject before writing an archive.
server_major=$(psql -XqAtw -c "select current_setting('server_version_num')::int / 10000")
newer_major=$((server_major + 1))
# Keep the fixture runnable with noexec temporary filesystems. PATH skips an
# unexecutable shim and would accidentally run the real client. Export these
# Bash-only version shims inside a subshell, retaining every rejection assertion.
newer_clients() (
  export VEYROST_RECOVERY_TEST_MAJOR="$newer_major"
  pg_dump(){
    if [[ $# == 1 && $1 == --version ]]; then printf 'pg_dump (PostgreSQL) %s.1\n' "$VEYROST_RECOVERY_TEST_MAJOR";
    else command pg_dump "$@"; fi
  }
  pg_restore(){
    if [[ $# == 1 && $1 == --version ]]; then printf 'pg_restore (PostgreSQL) %s.1\n' "$VEYROST_RECOVERY_TEST_MAJOR";
    else command pg_restore "$@"; fi
  }
  psql(){
    if [[ $# == 1 && $1 == --version ]]; then printf 'psql (PostgreSQL) %s.1\n' "$VEYROST_RECOVERY_TEST_MAJOR";
    else command psql "$@"; fi
  }
  export -f pg_dump pg_restore psql
  "$@"
)
newer_clients reject source-toolchain backup newer-client
test ! -e "$root/newer-client/account.dump.age"
backup old
psql -Xq -v ON_ERROR_STOP=1 -c "update public.orders set customer=2 where id=15;"
ACCOUNT_CLI_READER=1 backup new
createdb account_restore_fixture
newer_clients reject restore-toolchain restore new
[[ $(psql -XqAtw -d account_restore_fixture -c "select to_regnamespace('auth') is null") == t ]]
dropdb account_restore_fixture
# A valid encrypted receipt from another major must be rejected while the
# target is still empty, even if every client reports that recorded major.
mkdir "$root/wrong-major"
cp "$root/new/account.dump.age" "$root/wrong-major"
age -d -i "$root/key" "$root/new/coverage.age" |
  sed "2s/^\[$server_major,/[$newer_major,/" |
  age -R "$root/pub" -o "$root/wrong-major/coverage.age"
(cd "$root/wrong-major" && sha256sum account.dump.age coverage.age > SHA256SUMS)
createdb account_restore_fixture
newer_clients reject restore-toolchain restore wrong-major
[[ $(psql -XqAtw -d account_restore_fixture -c "select to_regnamespace('auth') is null") == t ]]
dropdb account_restore_fixture
# A correct name and empty public table list are not enough. Test the
# token-free catalog gate and reject residual objects before archived SQL.
createdb account_restore_fixture
PGDATABASE=account_restore_fixture bash scripts/account-postgres-recovery.sh --check-target
psql -Xq -v ON_ERROR_STOP=1 -d account_restore_fixture -c 'create schema residual'
reject isolation restore new
[[ $(psql -XqAtw -d account_restore_fixture -c "select to_regnamespace('auth') is null") == t ]]
dropdb account_restore_fixture
createdb account_restore_fixture
psql -Xq -v ON_ERROR_STOP=1 -d account_restore_fixture -c 'create function public.residual() returns int language sql as $$select 1$$'
reject isolation restore new
[[ $(psql -XqAtw -d account_restore_fixture -c "select to_regnamespace('auth') is null") == t ]]
dropdb account_restore_fixture
# A damaged final ciphertext chunk must be rejected even when the outer
# checksum and encrypted receipt are recomputed around that damaged archive.
mkdir "$root/truncated"
cp "$root/new/account.dump.age" "$root/truncated/"
truncate -s -1 "$root/truncated/account.dump.age"
(
  cd "$root/truncated"
  {
    sha256sum account.dump.age
    age -d -i "$root/key" "$root/new/coverage.age" | tail -n +2
  } | age -R "$root/pub" -o coverage.age
  sha256sum account.dump.age coverage.age > SHA256SUMS
)
createdb account_restore_fixture
reject integrity restore truncated
[[ $(psql -XqAtw -d account_restore_fixture -c "select to_regnamespace('auth') is null") == t ]]
dropdb account_restore_fixture
# Deliberately combine a valid new archive with the old content checksum.
# The count receipt and the archive SHA both match, the owner does not.
mismatch(){
  local candidate=$1 reference=$2
  mkdir "$root/check-$candidate"
  cp "$root/$candidate/account.dump.age" "$root/check-$candidate"
  (
    cd "$root/check-$candidate"
    {
      sha256sum account.dump.age
      age -d -i "$root/key" "$root/$reference/coverage.age" | tail -n +2
    } | age -R "$root/pub" -o coverage.age
    sha256sum account.dump.age coverage.age > SHA256SUMS
  )
  createdb account_restore_fixture
  reject fingerprint restore "check-$candidate"
  # Only discard this quarantined, disposable target.
  dropdb account_restore_fixture
}
mismatch new old
# Each candidate changes exactly one property with stable counts.
change(){
  psql -Xq -v ON_ERROR_STOP=1 -c "$2"
  backup "$1"
  mismatch "$1" new
  psql -Xq -v ON_ERROR_STOP=1 -c "$3"
}
change policy 'alter policy owners on public.orders using(true)' 'alter policy owners on public.orders using(customer=1)'
change forced 'alter table public.orders no force row level security' 'alter table public.orders force row level security'
change columns 'grant select(contract) on public.orders to fixture_reader' 'revoke select(contract) on public.orders from fixture_reader'
change grants 'grant insert on public.orders to fixture_reader' 'revoke insert on public.orders from fixture_reader'
change mfa "update auth.mfa_factors set status='unverified'" "update auth.mfa_factors set status='verified'"
change uuid "update auth.users set subject='00000000-0000-4000-8000-000000000003' where id=2" "update auth.users set subject='00000000-0000-4000-8000-000000000002' where id=2"
createdb account_restore_fixture
printf x >> "$root/old/account.dump.age"
reject integrity restore old
restore new
reject isolation restore new
[[ $(psql -XqAtw -v ON_ERROR_STOP=1 -d account_restore_fixture -c "set role fixture_reader; select id from public.orders") == 17 ]]
if psql -XqAtw -v ON_ERROR_STOP=1 -d account_restore_fixture -c "set role fixture_reader; select contract from public.orders" >/dev/null 2>&1; then
  echo 'Unexpected column access'; exit 1
fi
psql -Xq -v ON_ERROR_STOP=1 -c "insert into storage.objects values(1);"
reject storage backup nonempty
test ! -e "$root/nonempty/SHA256SUMS"
echo 'PASS encrypted restore, matching clients and server, UUID, ownership, MFA, policy drift, forced RLS, grants, tampering, occupied target and nonempty Storage'
