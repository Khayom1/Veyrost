#!/bin/sh
# Cloudflare Workers Builds: assemble an allowlisted release from the checked-out
# commit, or upload it as an inactive version. Never change live routing here.
set -eu
umask 077
export WRANGLER_SEND_METRICS=false
p=/tmp/veyrost-checked-release
case "${1:-}" in
  upload|dry-run)
    s="$(git rev-parse --verify HEAD)"
    node scripts/cloudflare-upload-verify.mjs verify "$p" "$s"
    if [ "$1" = dry-run ]; then set -- --dry-run; else set --; fi
    exec npx --yes --package=wrangler@4.171.0 wrangler versions upload "$@" --config "$p/wrangler.json" --tag "$s" --message "Verified GitHub main; inactive version only"
    ;;
  build) ;;
  *) echo "Expected build, upload, or dry-run" >&2; exit 2 ;;
esac
mkdir "$p"
s="$(git rev-parse --verify HEAD)"
node scripts/portal-release.mjs "$p/site" "$s"
node scripts/isolated-release-smoke.mjs "$p/site"
node scripts/credential-audit.mjs
node --test tests/*.test.cjs tests/*.test.mjs
for f in portal-worker.mjs portal-assets.mjs portal-routes.mjs portal-security.mjs; do
  GIT_NO_REPLACE_OBJECTS=1 git show "$s:hosting/$f" > "$p/$f"
done
node scripts/cloudflare-upload-verify.mjs config > "$p/wrangler.json"
printf '%s\n' "$s" > "$p/source.sha"
node scripts/cloudflare-upload-verify.mjs verify "$p" "$s"
