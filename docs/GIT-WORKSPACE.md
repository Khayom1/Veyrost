# Canonical Git browser workspace

This opt-in source increment adds a private web view at /git-workspace, linked
from the native repository page. It reads the original PostgreSQL Git bundle.
It neither converts the local/snapshot repository models nor activates a route
in production. Organizations and future public visibility do not implicitly
grant access: the current live owner, AAL2 and recent-MFA checks remain required.

## User behavior

Choose a repository and branch; browse directories, regular files and bounded
Markdown README previews. Binary and invalid-UTF-8 file contents are downloadable
as original bytes. Symbolic links and submodules are listed but never followed.
Commit and file history have 25-entry pages. Commit details retain original
object IDs and every supported parent; the diff is against the first parent.
An ancestor can be compared with the selected commit. Search is a case-sensitive
fixed string over regular UTF-8 files, never a regular expression.

The interface is available in Tajik, Russian and English. Source, messages,
paths and Markdown are built as text nodes. HTML, remote images, scripts,
submodules, executable Git attributes and textconv filters are not executed.
There is no browser-storage cache of private data. Navigation away and an
authorization denial clear private panels. A raw file download verifies its
size, SHA-256, original Git blob SHA-1, revision and fixed attachment filename before creating a Blob.

This increment is read-only. Working-copy editing, staging, cloud autosave,
canonical browser commits and conflict resolution remain subsequent work.
The existing Git-client write and protected-main review workflows remain
available within their separately approved candidate boundary.

## Backend contract

POST /api/native-git uses the existing same-origin admission and private
verified cookie session. workspaceRead requires an exact repository UUID,
stored revision, validated branch and full 40-hex commit ID. No owner, role,
SQL, URL, Git option or rev expression is accepted from the browser.

The commit must be reachable from the chosen branch. Comparison also proves
that its base is an ancestor of the selected commit. Every read performs a
live store transaction before processing and another before returning bytes.
Changed revision, digest or branch tip, cancelled requests and expired/revoked
identity fail closed. The unchanged native database migrations, FORCE RLS,
role restrictions and stored bundle integrity checks supply persistence and
authorization; there is no additional database migration for a read-only view.

Processing shares the existing two-operation native limit, 30-second operation
deadline, 10-second subprocess limit, CPU/address-space/file limits, object
scanner and temporary-directory cleanup. Tree listing uses NUL delimiters and
explicit strict UTF-8 paths, at most 2,048 entries, depth 32 and 512-character
paths. Directory pages have 128 entries. File bodies retain the existing 1 MiB
object limit; text display is at most 256 KiB. Complete diffs are capped at
128 KiB. Search has at most 200 matching files/results, 8 KiB per matching
line and bounded output; overflow is a refusal, never an apparently complete
truncated result. Commit messages over 16 KiB or over 32 parents require the
ordinary Git client. Invalid path encodings fail rather than being silently
replaced or read from an unintended path.

Read operations do not mutate bundles, quota, refs, reviews or the existing
revision audit. This increment does not claim a persistent read-access journal.
Raw responses are private/no-store, octet-stream attachments, nosniff and
sandboxed. No private source or credentials are logged.

## Acceptance and rollback

Run the native workflow on the exact reviewed head:
- Node workspace and adversarial regressions.
- scripts/studio-native-git-postgres.sh against disposable TLS/SCRAM PostgreSQL17.
  The new workspace acceptance shares the real restricted store and real Git
  bundles with the existing Git tests; it checks owner/CSRF/stale/revocation
  denial and unchanged refs, digest and quota accounting.
- scripts/studio-native-git-workspace-browser.mjs uses actual Chromium and the
  native API/process implementation. Its session/store fixture is synthetic;
  this does not falsely substitute for the separate real PostgreSQL test.
- The synthetic runtime image repeats actual native PostgreSQL acceptance with
  external networking disabled and the existing container resource controls.

Only successful exact-head run evidence establishes acceptance. The workflow
definition alone does not establish a pass. Production release still needs
private recovery, approved runtime/quota, review and owner authorization.

Rollback unmounts the workspace routes or restores the previous reviewed
application/runtime artifact while leaving PostgreSQL bundles intact. No schema
or customer-data rollback is needed for this read-only increment. Verify the
old clone/fetch/push/review/export routes and reject workspaceRead on the old
artifact before any traffic change.
