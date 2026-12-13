# Git review submissions

This source candidate adds an opt-in Git remote helper. No public endpoint, grant issuer, TLS domain or hosted write service has been enabled. The existing HTTPS clone service continues to deny receive-pack.

A submission appends one text snapshot to an existing unprotected Studio branch. It retains the submitted subject line and regular UTF-8 files. Studio assigns a new snapshot UUID and uses a synthetic export identity. Signatures, author metadata, arbitrary commit graphs, binary data, executable bits, symlinks and submodules cannot round-trip. Use the separate pull review flow for promotion to main.

## Server integration

Run `createReviewPush` in an isolated Node process with the restricted transaction store and a trusted admission limiter. Expose only its `receive` function at the dedicated Git origin. Connect its private issue and revoke methods to `reviewGrantEndpoint` on Studio through an authenticated private binding. Never expose these methods directly on the Git host. The Studio endpoint requires an exact same-origin POST, an admitted host-only browser session and fresh MFA. Disable credential, request body and header logging.

Each grant binds the subject, session, repository, review branch, expected head and revision for at most two minutes. The broker stores a digest only. It consumes a grant before submitting a write. Use a single broker instance until shared atomic consumption is available. In-flight committed changes must be reconciled by reading the repository before retrying. Disable both routes and stop the broker to cancel unspent grants. Preserve committed data.

## Client contract after authorization

1. Start from a trusted fresh clone of the Studio export. Check out an existing unprotected branch and make one unsigned, single-parent text commit. Use a one-line subject of at most 120 characters. Review all tracked files before sending.
2. Install the reviewed checkout's scripts directory on PATH, keeping its sibling studio modules. Use a trusted Linux environment. Do not install a helper from the project being submitted.
3. Once the dedicated domain is separately provisioned and verified, set VEYROST_REVIEW_ORIGIN to the exact HTTPS Git origin in the helper. From the authenticated Studio session request a grant at /api/review-grant with the issue action, repositoryId and branch name. Keep the secret in a temporary private regular file outside the checkout with mode 0600. Set VEYROST_REVIEW_GRANT_FILE to the absolute path. Never put secrets in remote URLs or Git configuration.
4. For a branch named review, use `git -c core.hooksPath=/dev/null push --dry-run "veyrost::$repositoryId" HEAD:refs/for/review` to validate local conversion. Remove the dry-run flag only for an authorized submission. Inspect the new Studio snapshot and remove the temporary grant file. Fetch the updated export before preparing the next submission.

Use `bash scripts/studio-restricted-postgres.sh` for disposable acceptance. It redirects the helper transport to a temporary TLS listener on loopback. The test uses real Git and PostgreSQL, synthetic sessions and no live credentials.
