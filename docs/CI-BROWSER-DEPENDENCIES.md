# Site validation source and browser dependencies

This change addresses an observed runner dependency failure. In the PR215
site-validation run [49237438143](https://github.com/Khayom1/Veyrost/actions/runs/49237438143),
the complete Node suite and disposable PostgreSQL order checks passed.
Chromium setup then stopped because the runner's unrelated Microsoft package
feed returned HTTP403 during `apt-get update`. No browser check was marked
successful in that failed run.

The site workflow now checks out the exact pull-request head through
`SOURCE_SHA`; pushes and manual runs use `github.sha`. Artifact creation
verifies that source SHA against the actual checkout and records the same SHA
in the release artifact. Required up-to-date main protection still applies.
The main-only packaging and production upload/deployment boundaries are
unchanged.

`scripts/ci-browser-dependencies.sh` is restricted to the disposable Linux
GitHub Actions Ubuntu24.04 runner. It installs the existing pinned Playwright
Chromium and its normal system dependencies using only signed official Ubuntu
archive and security metadata. A temporary root-owned APT configuration and
separate lists directory exclude unrelated preinstalled vendor feeds. They are
removed on exit; existing source files and keyrings are never edited.

Signature, HTTPS and package checks remain enabled. The script does not ignore
APT failure, use trusted=yes, accept unsigned indexes, skip dependencies or
skip browser acceptance. Unsupported runner versions and missing local
Playwright fail closed. The full existing Node, PostgreSQL, Auth, accessibility,
customer-journey and responsive browser checks remain mandatory.

Validation is the actual exact-head site workflow, including installation and
all subsequent checks. Reverting the workflow and deleting the helper restores
the prior setup; no customer data, production environment, DNS, deployment,
credential or subscription is involved.

Primary configuration references:
- https://manpages.ubuntu.com/manpages/noble/man5/apt.conf.5.html
- https://manpages.ubuntu.com/manpages/noble/man5/sources.list.5.html
- https://playwright.dev/docs/browsers#install-system-dependencies
