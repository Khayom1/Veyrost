#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077

# The image launcher ignores inherited shell startup hooks. Pin executable
# lookup before the first preflight command, independently of the caller PATH.
export PATH=/usr/lib/postgresql/17/bin:/usr/local/bin:/usr/bin:/bin

fail(){ printf '%s\n' "$1" >&2; exit 1; }
[[ "$#" = 0 ]] || fail 'No runtime arguments are accepted.'
[[ "$(id -u)" != 0 ]] || fail 'Synthetic acceptance must run as an unprivileged user.'

# Node preflight itself must not load inherited modules, injected options,
# or caller-selected file inputs and outputs.
for name in NODE_OPTIONS NODE_PATH NODE_V8_COVERAGE NODE_COMPILE_CACHE \
    NODE_EXTRA_CA_CERTS NODE_REDIRECT_WARNINGS; do
  [[ ! -v "$name" ]] || fail 'Inherited Node configuration is forbidden in synthetic acceptance.'
done

# This target is not a restore host. Refuse provider configuration rather than
# accidentally running beside it, then give the child only fixture constants.
for name in DATABASE_URL DATABASE_PUBLIC_URL PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD \
    PGSERVICE PGSERVICEFILE PGPASSFILE PGHOSTADDR PGOPTIONS SUPABASE_URL SUPABASE_ANON_KEY \
    SUPABASE_SERVICE_ROLE_KEY NEON_DATABASE_URL CLOUDFLARE_API_TOKEN RAILWAY_TOKEN \
    AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY GOOGLE_APPLICATION_CREDENTIALS; do
  [[ ! -v "$name" ]] || fail 'External provider configuration is forbidden in synthetic acceptance.'
done
[[ "$(postgres --version)" = 'postgres (PostgreSQL) 17.12 (Debian 17.12-0+deb13u1)' ]] \
    || fail 'The reviewed PostgreSQL 17.12 runtime is required.'
/usr/bin/env -i PATH="$PATH" LANG=C.UTF-8 node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)'
[[ -x /usr/bin/git && -x /usr/bin/prlimit && -x /usr/bin/setpriv ]] \
    || fail 'Required native process controls are unavailable.'

ulimit -c 0
ulimit -u 128
cd /opt/veyrost
sha256sum --check --status source-files.sha256
printf 'Synthetic runtime: '
/usr/bin/env -i PATH="$PATH" LANG=C.UTF-8 node --version
# Git tracing can write to inherited caller-selected paths even for --version.
/usr/bin/env -i PATH="$PATH" LANG=C.UTF-8 git --version
postgres --version
printf 'Source inventory SHA-256: '
sha256sum source-files.sha256 | cut -d ' ' -f 1

# No global or project configuration reaches Node, Git or PostgreSQL. The
# existing fixture creates fresh random TLS/SCRAM credentials locally, binds
# both database and HTTPS Git transport to loopback, and destroys them on exit.
exec /usr/bin/setpriv --no-new-privs /usr/bin/env -i \
    PATH=/usr/lib/postgresql/17/bin:/usr/local/bin:/usr/bin:/bin \
    HOME=/tmp LANG=C.UTF-8 NODE_OPTIONS=--max-old-space-size=192 \
    /bin/bash scripts/studio-native-git-postgres.sh
