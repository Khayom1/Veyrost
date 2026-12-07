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
    test "$(cat "$p/source.sha")" = "$s"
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
  git show "$s:hosting/$f" > "$p/$f"
done
printf '%s\n' '{"name":"veyrost-production","main":"portal-worker.mjs","compatibility_date":"2026-12-06","workers_dev":false,"preview_urls":false,"vars":{"PORTAL_LAUNCH_MODE":"live"},"assets":{"directory":"./site","binding":"ASSETS","run_worker_first":true,"html_handling":"none","not_found_handling":"404-page"}}' > "$p/wrangler.json"
printf '%s\n' "$s" > "$p/source.sha"
