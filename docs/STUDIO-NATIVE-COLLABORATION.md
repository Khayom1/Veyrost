# Native Git collaboration

## Release state

This is an opt-in source candidate. It does not enable a production login, publish a route, register an OAuth client, alter a hosted database or provision infrastructure. The isolated acceptance workflow must pass at the exact reviewed commit. Account recovery, current-session verification, private native Git runtime, rollback and an explicit release approval remain production gates.

Apply after the standalone Studio plan, identity enrollment, native Git storage/review/lifecycle and organization collaboration migrations. The six organization tables and organization runtime permissions are unchanged. The new organization authority helper lives in the new native ACL schema and is callable only by a non-login definer, preserving the shared-project catalog contract.

## Data and authority

The existing five native Git tables retain their canonical bundle bytes and object IDs. The new migration adds six FORCE-RLS ACL tables: resources, grants, approvals, comments, events and a global budget. Existing pull requests receive an explicit author subject, assignment list and review epoch. Existing personal PRs are backfilled to their original owner; original private owner workflows retain their existing semantics.

The verified Account subject remains the SQL actor on every request. An organization repository records its organization separately from its original physical storage custodian. The custodian continues to carry the existing bounded Git storage budget and identity foreign-key retention dependency. It confers no authority after adoption. Detaching or transferring an organization repository back to personal ownership is deliberately unavailable in this increment.

Sharing requires the current personal owner, recent MFA, exact repository revision and typed repository name. Organization adoption additionally requires a live organization owner or administrator. Adoption clears existing individual/team repository grants and invalidates prior approvals without rewriting Git history. Repositories remain private; no anonymous/public endpoint is added.

The original owner store remains available for unshared repositories. On sharing/adoption, its RLS predicate denies the repository, audit and pull-request rows. The predicate takes the same shared advisory lock as the new adapter; adoption takes its exclusive counterpart before the native row lock. This prevents an already-issued old owner grant or a direct call to the old store from racing adoption and retaining access. Rollback must retain this registry and predicate.

## Permissions

| Principal | Effective repository authority |
| --- | --- |
| Personal repository owner | Read, write to unprotected branches, review another author's PR, merge, manage access |
| Organization owner/administrator | The same authority for repositories in that organization |
| Maintainer repository grant | Read, write, independent review and merge |
| Developer repository grant | Read and write |
| Reviewer repository grant | Read and independent review |
| Read-only repository grant | Read |
| Revoked/nonmember | No organization repository access, including the former storage custodian |

An ordinary organization member also needs an explicit individual or team repository grant. The grant is intersected with the organization role and, for team grants, the member's team role. Team membership cannot elevate a developer to reviewer or maintainer. Individual organization grants pin the member's joined-at generation: removal followed by a fresh invitation does not silently revive an old individual grant. Team removal already deletes team membership; adding that member again is a new explicit authorized action.

Each repository has at most 16 individual and 8 team grants. Team IDs must belong to the same organization. Frontend role values request a change; the SQL command independently validates the actor's current permission, target membership, scope and revision. It never accepts an actor, authorization claim or database role from HTTP.

## Revocation and Git grants

Every read and write grant binds the actual Account session, repository, scope, optional write branch, canonical Git revision, ACL revision, organization revision and a maximum two-minute lifetime bounded by MFA/session expiration. Even clone/read grants now require the originally issued revision. A changed repository requires a fresh read grant.

Every Git advertisement/fetch/push re-reads live authority. Reads compare it again before releasing output. Writes recheck it in the final locked SQL mutation, then recheck the live merger/writer session before commit. An ACL change, organization membership change, permission downgrade, reviewer reassignment or Git revision change therefore cannot be hidden by a still-valid cached grant. Broker restart still revokes in-memory secrets. Multiple replicas rely on durable revisions rather than on best-effort in-memory revocation.

Default protection always includes main. Up to eight exact branch refs may be protected; direct pushes to them are denied at grant issuance and in SQL. All existing pack, object, bundle, ref-count, CPU, process, disk, timeout and two-request concurrency bounds remain in force. This increment adds no hooks, executable customer configuration, external Git protocols, SSH or LFS.

## Independent code review

Shared repositories require one to three independent approvals. A PR records the actual author's Account subject. Its author cannot approve it, including when the author is an organization owner or personal custodian. Maintainers/managers may assign up to eight eligible independent reviewers; when assigned, only those subjects may approve.

Approval binds the exact source and main OIDs, Git revision, ACL/organization authority and assignment epoch. At most eight currently pinned reviewer records are stored per PR; superseded pins are removed on the next approval while audit retains prior review actions. The server records the verified reviewer's session ID, recent-MFA timestamp and session expiration; none is accepted from a review HTTP request. Changing either commit, another Git ref/revision, access settings, organization membership or reviewer assignments invalidates eligibility. Stale pinned branches require a new PR.

Merge validates all still-eligible approvals under the repository lock, with all conversations resolved. PostgreSQL returns reviewer identities only internally to the private adapter. The adapter checks each actual reviewer's live Account/product session after preparing the SQL mutation and before COMMIT. It temporarily binds only the Account verifier's guard setting to that actual reviewer; the native SQL actor remains the merger, and the original guard is restored before final merger verification. A failed reviewer or merger proof rolls back bundle, quota, audit and PR status together. Remote Account verification and PostgreSQL are separate systems; this uses the existing provider live-proof contract and does not claim a distributed atomic transaction with Account.

The UI's stored approval count represents current SQL pins and membership, and explicitly states that live reviewer sessions are checked again during merge. Required approvals cannot be satisfied by frontend fields or by the physical custodian's identity.

Comments are persisted plain text, with threaded replies, author edits, soft deletion and explicit conversation resolution. Editing or replying reopens the root conversation. A stale comment revision is rejected. Deleted text is removed from the comment row; audit keeps actor/action/revision evidence without message contents. Historical database backups remain governed by the separately approved retention/erasure policy. Comments are bounded to 128 per repository and 2,000 characters each. Each has 31 ordinary revisions plus a reserved deletion revision. Reads return at most 32 comments per page; each continuation cursor must resolve in the same authorized repository and PR. Even the largest legal escaped bodies remain inside the existing response-size guards. Reply/edit operations reopen the root conversation and increment its revision; an exhausted root revision requires a new conversation.

## Interface and integration

Use the separate `createCollaborativeNativeGitStore({pool,verifyLiveSession})` with the dedicated `studio_git_runtime_backend` private TLS pool. The factory and every transaction require a pool maximum of two connections, a positive connection timeout no greater than five seconds and a positive query timeout no greater than 6.5 seconds. Each live-verifier callback is limited to 3.5 seconds inside an eight-second aggregate transaction proof window. Timeout destroys that checked-out connection and releases its database locks; an outstanding verifier never receives a recycled connection. The existing `createNativeGitApp`, broker and Git HTTP service receive this same store. All factory defaults remain disabled.

The same-origin control API adds typed access and review commands. It accepts bounded strict UTF-8 JSON, verified cookies, a current MFA session and the existing required admission callback. Authentication, Actor IDs, pools, SQL and connection secrets cannot be supplied by the browser. Native Git remains on a separate cookie-free HTTPS origin.

`/git-collaboration` provides real repository grants, organization adoption, protected-ref/approval settings, reviewer assignment, exact Git comparison/approval/merge, conversation editing/deletion/resolution and audit views. The ordinary repository page respects per-operation capabilities and links to this page when the new adapter is present. All interface labels are available in Tajik, Russian and English. No localStorage/IndexedDB persistence is introduced. A request timeout reports that the outcome must be refreshed, since an accepted mutation may have committed before the response was lost. Page hiding aborts requests and clears private content; restored pages reload live data and reject late stale responses.

## Resource bounds

Existing Git quotas remain 4 MiB per bundle, 16 MiB/eight repositories per physical custodian, 64 MiB/100 native repositories globally, 128 Git revisions and 64 lifetime PRs per repository. Organization/team limits remain those of the collaboration module.

Normal ACL revisions stop at 256; revoke-only changes retain a tail through 512. The finite 24 outstanding repository grants fit within this tail. Audit supports 2,048 ordinary events with a tail through 4,096 for revocation, close, archive and comment deletion. No new grant or approval is created after normal event capacity. Globally, 1,024 lifetime comment rows and one MiB of retained UTF-8 comment text are allowed. The global journal has 8,192 ordinary events/two MiB of charged JSON metadata, a cleanup tier through 12,288 events/four MiB, and a final access-revocation-only tier through 16,384 events/six MiB. Row counts also bound index and tuple overhead; these are application payload budgets, not a claim of exact physical provider disk usage. Cleanup cannot consume the last reserve needed by the at most 2,400 individual/team grants. A common budget-row lock serializes reservations across repositories before native repository row locks. The lock order is collaboration advisory lock, organization shared lock where applicable, native ACL budget row, repository row, and existing Git byte-budget rows. Read-only requests do not acquire the ACL budget row.

Archive still needs an available canonical Git revision below the existing limit of 128. Access revocation remains available through its separate ACL/audit reserves when that Git history limit is reached. Ordinary data changes never silently skip audit. A saturated store fails closed, while bounded security removal remains possible.

## Isolated validation

`.github/workflows/studio-native-collaboration.yml` checks out the exact PR head. It runs existing native Git regressions and new admission tests, then a disposable PostgreSQL 17/Git/Chromium acceptance container with no external network, non-root execution, read-only root/source, dropped capabilities, no new privileges, bounded CPU/RAM/PIDs and a bounded noexec temporary filesystem. PostgreSQL uses loopback TLS with hostname/certificate verification and SCRAM.

The fixture first exercises the original owner-only native protocol after the optional migration. It then uses three separate synthetic Account identities and two organizations for real Git clone/push/fetch, canonical binary/OID checks, review/merge, team and individual permissions, session/ACL/member revocation, explicit custodian removal, PostgreSQL role/RLS drift, real old-owner/adoption lock ordering, two-repository UTF-8 quota races, journal rollback, reserved revocation, stalled verifier retirement, worst-case escaped comment pagination and actual browser actions against that same PostgreSQL adapter. Browser Account verification is synthetic; it is not evidence of a live provider deployment.

Chromium's no-sandbox argument is confined to this already isolated non-production fixture and is not a production containment recommendation. No real customer archive, session, credential, message or repository is used.

Acceptance results must be recorded from completed exact-head jobs; source presence or unit stubs alone do not qualify.

## Rollback and recovery

1. Disable the mounted collaborative API/UI and dedicated Git service. Stop new admissions.
2. Revoke in-memory grants and drain/terminate private backend connections.
3. Set the native and organization backend roles NOLOGIN. NOLOGIN alone does not terminate already-connected sessions.
4. Retain canonical Git tables, ACL registry, grants, comments, approval evidence and audit. Retain the owner RLS sharing predicate; never reopen shared repositories through the old owner adapter.
5. Verify bundle digest/ref/audit and budget reconciliation through an approved private recovery procedure. Re-enable only the reviewed adapter and exact migration schema after fresh verification.
6. A repository bundle export preserves canonical objects/refs but does not replace a private database backup of organization/ACL/review metadata. Restore suppression and approved retention policies remain required before restoring real customer data.

The fixture executes route disablement, pool drain, NOLOGIN rejection and retained-digest verification. It does not claim a real production restore, a deployed native runtime or a new paid service.
