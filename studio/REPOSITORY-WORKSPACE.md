# VEYROST local repository workspace

> Historical local workspace baseline. The scope and limits below are for the initial device snapshot implementation, not the current complete Studio source. See [native repository](NATIVE-REPOSITORY.md), [cloud repository](CLOUD-REPOSITORY.md) and [acceptance](ACCEPTANCE.md). Retained for regression context; not a current work assignment.

This is an initial repository-style workspace, not a Git server or a Git-protocol implementation. Files view browses folders and text sources, Editor modifies the working copy, Changes compares against the current local saved revision, Versions displays bounded IndexedDB snapshots. Save version retains the previous saved revision and optionally records a 120-character summary; do not enter secrets into summaries. Existing save and backup behavior remains available. A maximum of eight prior revisions and 32 MiB history applies per project. Browser storage is not encrypted and can be cleared. No sync, branches, pull requests, remote Git or new database permissions are implemented here. Those require a separately tested repository engine and storage design.
### Private branch-tip check receipts (D01)

An authorized current branch tip may run the existing fixed static checks and
download a private JSON receipt. Download re-computes the result through the
same authenticated, revision-pinned API; it never exports a cached result
after the server denies the repository read. A receipt includes the internal
repository ID, revision, ref, commit OID, and aggregate check counts. It is not
intended for public sharing. There are no file names, contents, or session IDs.

The downloadable JSON has keys payload and sha256. Reproduce the checksum by
serializing payload with standard compact JSON in this key order: format,
repositoryId, revision, ref, oid, checks. Within checks use format, scope,
outcome, results; result rows use id, outcome, checked, then failed if present.
Hash the UTF-8 bytes without a newline. The checksum is not a signature or
authorization proof; independently compare it to an authorized rerun before
relying on it. Changing the commit or repository revision changes the checksum.

Receipts are not persisted or used as merge policy. No jobs, workflow triggers,
secrets, package commands, or deploy steps are enabled. Previously downloaded
files cannot be withdrawn by revocation.
