#!/usr/bin/env bash
# Disposable Ubuntu Actions runner only. Do not use on a private host.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux ]]
# shellcheck source=/dev/null
source /etc/os-release
[[ "$ID" == ubuntu && "$VERSION_ID" == 24.04 ]]
[[ -r /usr/share/keyrings/ubuntu-archive-keyring.gpg ]]
[[ -f node_modules/playwright/cli.js ]]
configuration=/etc/apt/apt.conf.d/99veyrost-browser-sources
[[ ! -e "$configuration" ]]
sources="$(sudo mktemp -d /etc/apt/veyrost-browser.XXXXXXXX)"
cleanup() {
  sudo rm -f -- "$configuration"
  sudo rm -rf -- "$sources"
}
trap cleanup EXIT
sudo chmod 755 "$sources"
sudo mkdir "$sources/parts" "$sources/lists"
sudo chmod 755 "$sources/parts" "$sources/lists"
# Only signed official Ubuntu package metadata is needed for Chromium's system
# dependencies. An unrelated preinstalled vendor feed must not break this step.
sudo tee "$sources/ubuntu.sources" >/dev/null <<'SOURCES'
Types: deb
URIs: https://archive.ubuntu.com/ubuntu
Suites: noble noble-updates
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg

Types: deb
URIs: https://security.ubuntu.com/ubuntu
Suites: noble-security
Components: main restricted universe multiverse
Signed-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg
SOURCES
sudo chmod 644 "$sources/ubuntu.sources"
# Playwright invokes apt through sudo. A temporary root-owned fragment applies
# to that child process too; its separate lists directory excludes stale vendor
# indexes. The existing sources and keyrings are untouched and restored by EXIT.
printf 'Dir::Etc::sourcelist "%s/ubuntu.sources";\nDir::Etc::sourceparts "%s/parts";\nDir::State::lists "%s/lists";\n' "$sources" "$sources" "$sources" |
  sudo tee "$configuration" >/dev/null
sudo chmod 644 "$configuration"
node node_modules/playwright/cli.js install --with-deps chromium
