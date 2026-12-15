# Canonical Git browser drafts

## Scope and release state

This opt-in increment supplies an actor-private cloud draft, browser text
editor, CAS autosave, whole-file staging, create/rename/remove operations,
Git diff preview and canonical commit composer. It also explicitly creates a
new unprotected branch from a pinned existing branch/OID, so a newly created
main-only repository is usable without a separate CLI. PostgreSQL persistence
and Git object creation are real. The factory is disabled unless an approved
private Node/Linux host explicitly enables it. Source presence does not mean
production activation.

The older IndexedDB workspace and PostgreSQL text repository model are not
converted into canonical Git. A draft is explicitly uncommitted state in its
own private schema. Draft contents reach the canonical bundle, branch ref,
Git revision and native audit only through an explicit staged commit and the
reviewed native collaboration writer. Branch creation and the separately
gated lifecycle operations change canonical refs through their own verified
publication paths. No source, identity, database login,
provider service or public repository is activated by the migration.

The existing canonical workspace supplies broader file/history/raw viewing.
This bounded editor handles UTF-8 text up to 16 KiB per file. Binary and larger
files are read-only here and may be renamed or removed without rewriting their
original blob object. Symlinks and submodules cannot be changed here.
Unmodified objects and original commit history remain intact. This is
whole-file staging; partial-hunk staging, automatic conflict resolution, a
terminal and a complete language-service IDE are outside this increment.

## Components

| Component | Contract |
| --- | --- |
| native-git-draft.sql | Three FORCE RLS tables for private drafts, global budgets and bounded audit; definer command/publication functions |
| native-git-draft-store.mjs | Restricted runtime pool, separate schema catalog guard and existing native live-session/TLS transaction contract |
| native-git-draft-policy.mjs | Exact request, path, UTF-8 and size validation; no client actor, role or object metadata |
| native-git-draft-action.mjs | Pinned read, bounded Git validation, CAS state updates and atomic canonical publication |
| native-git-process.mjs | Fixed private Git operations for index/object/commit, explicit create-only branch and separately gated rename/merged-only delete/exact-tip restore |
| native-git-draft-app.mjs and client | Default-off API and TG/RU/EN browser interface; no browser token/draft persistence |
| Dedicated tests/workflow | Real PostgreSQL 17, actual Git and Chromium with synthetic identities only |

The shared transaction implementation is factored into
createNativeGitTransaction for trusted server modules. Its catalog, verified
TLS transport, actual Account subject GUCs, MFA, bounded callbacks, connection
retirement, rollback and final proof behavior are unchanged. The transaction
callback is never an HTTP action or a caller-selected SQL command.

## API and browser contract

createNativeGitDraftBackend accepts enabled, isolated, the existing bounded
native pool, the Account gateway and a real trusted admit(request, scope)
callback. The scope is native-draft. It exposes fetch, one-way stop,
activeRequests and pendingHostWork. Both activation booleans default false.

The page is /git-editor with /native-draft.js and /native-draft.css. The API is
exactly POST /api/native-draft on https://studio.veyrost.com. It requires the
matching Origin, application/json and a live Account-backed Studio cookie.
Bearer headers and cross-site requests are rejected. The public static page
contains no repository, draft or account data.

| Action | Required fields beyond action |
| --- | --- |
| repositories, list | None |
| createBranch | repositoryId, revision, baseRef, baseOid, ref |
| open | repositoryId, revision, ref, oid |
| get | draftId |
| save | draftId, revision, changes |
| stage | draftId, revision, changeId, staged |
| refresh, discard | draftId, revision |
| tree | draftId, path, offset |
| file | draftId, path |
| preview | draftId, staged |
| commit | draftId, revision, message |

Each raw change contains exactly id, kind, path, target and content. Its kind
is create, write, rename or remove. The server derives original OIDs/modes
from canonical Git. New files use mode 100644; executable modes are preserved.
A rename is one indivisible staging unit. Editing a staged change clears its
stage flag even if a frontend attempts to retain it.

Branch creation accepts only a strict new branch ref. It pins the source
branch/OID, repository revision and current authority; rejects an existing or
protected target, prefix collisions and the existing 16-ref quota; and passes
the bounded candidate through the same final write_bundle authorization and
CAS. It creates no new commit and leaves main and all existing refs untouched.
Concurrent branch creation has one winner. Nothing silently moves main.

The interface debounces autosave, preserves unsaved text after a version
conflict and requires deliberate confirmation before reloading over unsaved
edits. An explicit refresh updates repository/authority pins only while the
branch OID itself is unchanged. If another commit moves that branch, copy/
recover the retained draft and deliberately reopen it. There is no silent
overwrite, rebase or force update.

New commits use the fixed author and committer
VEYROST Studio <review@studio.veyrost.invalid>. No Account UUID, email, session,
private organization metadata or frontend author override enters Git
metadata. The actual actor is recorded in private database audit. Imported
commit bytes, including original authorship, remain unchanged. The composer
states this attribution before the user commits.

## Authorization and transaction ordering

Every read, save, stage, refresh and commit requires the actual current
Account actor, live Studio session, recent MFA, current organization/repository
write permission and an unprotected existing branch. Drafts are private to
their actor even when another member has repository management permission.
Organization owners cannot inspect another member's private draft.

The exception is owner-only discard after access revocation. A former draft
owner can remove retained uncommitted contents using the known draft ID and
CAS version. It returns only discarded:true and retrieves no repository
metadata/source. It does not revive any repository permission, Git grant,
membership or discarded draft.

The lock order is:

1. Shared collaboration advisory gate.
2. Current authority and the organization's shared row lock.
3. Draft global budget, shared for reads and exclusive for mutations.
4. Native ACL budget before a final shared publication.
5. Canonical repository row.
6. Private draft row.
7. Existing native global/physical-custodian byte budgets in write_bundle.

Existing native operations never wait on a draft lock. The optional schema
does not add tables/functions to the strict ACL/organization schemas and does
not grant owner-role membership or direct table access to runtime.

Final publication rechecks current authority and keeps canonical Git and draft
updates in one transaction through the last live Account proof. Failed proof
rolls back bundle, refs, native audit, draft, draft audit and quota together.
Git processing occurs outside the database transaction; the final CAS catches
all intervening canonical, authority or draft changes.

## Git implementation and resource controls

The fixed process loads a verified bundle into the existing private temporary
bare repository. It uses read-tree without updating working files,
NUL-delimited update-index, hash-object --no-filters, write-tree,
commit-tree with the exact original parent and compare-and-swap update-ref.
There is no checkout, user hook, arbitrary command/configuration, external
protocol, submodule recursion, clean filter or text conversion.

Both the complete intent and staged subset are independently validated. An
unstaged removal cannot make a staged rename safe. Duplicate paths,
file/directory-prefix collisions, traversal, .git components, invalid UTF-8,
binary-to-text substitution and forged persisted OID/mode metadata fail closed.
Only staged blobs are written during commit; unstaged contents do not enter
the resulting bundle.

Official plumbing contracts:
https://git-scm.com/docs/git-read-tree ,
https://git-scm.com/docs/git-update-index ,
https://git-scm.com/docs/git-hash-object and
https://git-scm.com/docs/git-commit-tree .

The original prlimit CPU/RAM/file-descriptor/file-size limits, two-operation
process cap, pack/object/expanded-byte bounds, deadlines and whole process-group
cleanup remain mandatory. The draft adapter adds:

- 16 changes, 16 KiB edited UTF-8 content per file and 128 KiB of serialized
  stored changes per draft.
- Four active drafts per actor, 32 active globally and 256 lifetime draft rows.
- Two MiB of global serialized draft contents.
- Normal mutations through draft revision 255, with revision 256 reserved for
  discard. Discard removes contents and retains the tombstone/audit.
- 4,096 normal audit events/1 MiB charged journal data plus 256 discard-only
  events within a 1.5 MiB total charged journal cap.
- A 196,608-byte request cap, 524,288-byte response cap, 128 KiB diff cap,
  bounded body reading, two active API requests and four pending trusted
  callbacks. A timed-out callback retains its slot until actual settlement.
- The existing maximum-two pool, verified CA/TLS, connection deadline up to
  five seconds, query deadline up to 6.5 seconds and bounded live proof.

These source bounds are not an unlimited hosting promise. Physical
table/index/WAL overhead, the original Git quota, other modules and recovery
headroom must fit the verified provider quota before release. Capacity cannot
skip audit; reserved discard remains available. No automatic lifetime purge
or unapproved retention policy is introduced. Approved archival/recovery is
required before reopening an exhausted lifetime capacity budget.

## Isolated acceptance

The workflow checks out the exact PR head. Its PostgreSQL 17/Git/Chromium
container has no external network, read-only root/source, a non-root user,
bounded tmpfs, dropped capabilities, no new privileges, bounded CPUs/RAM/PIDs,
verified CA/TLS and SCRAM.

The actual acceptance covers:

- Original binary OIDs, executable modes, imported two-parent history,
  unchanged refs, independent staging validity and absence of an unstaged
  blob from a published bundle.
- Three synthetic Account subjects and two organizations; private-draft IDOR,
  current team access, cross-organization denial and protected branches.
- Concurrent save/commit/create-branch CAS with one winner and final live-proof
  rollback across canonical Git, drafts, quota and audit.
- Explicit stale-authority refresh and rejection when a branch OID moved.
- A main-only repository becomes usable through browser branch creation,
  editing, staging and commit; a real HTTPS Git client verifies the result,
  unchanged main and privacy-safe commit attribution.
- Chromium autosave/reload, two-tab conflict preservation, create/rename/
  remove, staging/diff/commit, XSS literal rendering, TG/RU/EN, mobile,
  keyboard, axe, page restoration/stale responses and revoked sessions.
- Two-repository UTF-8 quota race, direct-SQL denial and FORCE RLS/function/
  privilege drift. Deliberate synthetic counter injection exercises capacity
  boundaries without manufacturing unrelated customer-shaped data.
- Audit exhaustion rolls back ordinary mutations while reserved discard works
  at the final normal draft revision.
- Route stop, pool drain, NOLOGIN and retained actual Git digests/draft/audit.

Only Account identities, trusted admission and provider proofs are synthetic.
These tests do not verify production SSO, delivery, hosting or customer data.
Record results from completed exact-head workflows; no pass is inferred from
this document or from source presence.

## Optional branch lifecycle

The existing editor can additionally rename an unprotected branch, delete a
branch whose exact tip is already merged into pinned main, and restore that
original tip from an actor-private receipt. This requires the separate literal
`branchLifecycle: true` flag (or `gitBranches: true` in the composed factory)
and the reviewed optional schema. Both flags are false by default.

An active private draft on an affected ref blocks the operation even if it has
no changes or its latest changes were committed. Saving and committing do not
close that draft. Save or commit work that must be retained, then explicitly discard the draft;
another actor handles their own blocking draft, which exposes only its category. Open or approved source reviews also block
lifecycle changes. Main and configured protected refs remain protected.

The [branch lifecycle runbook](STUDIO-BRANCH-LIFECYCLE.md) defines exact
confirmations, receipt invalidation, uncertain-outcome recovery, atomic
publication, migration/rollback and actual acceptance evidence. It does not
activate a private production service.

## Migration, release and rollback

Apply native-git-draft.sql once after the reviewed standalone/native storage,
review/lifecycle, organization and native collaboration migrations. It is not
an idempotent reset or permission to recreate existing data. Roles remain
NOLOGIN in source. Temporary login credentials exist only inside disposable
acceptance and are never logged or exported.

Activation requires the existing private Account restore, deletion
suppression, retention/recovery, SSO/provider/RLS, runtime isolation/ingress,
capacity, independent review and release approval gates. No production
deployment or migration is part of this increment.

For rollback, stop new draft requests; wait for activeRequests and
pendingHostWork to settle; then drain serving connections. If callbacks are
stuck, terminate that private process using the approved shutdown procedure.
A response timeout is not cancellation. Remove the optional draft route and
retain its tables, actor-private contents/tombstones, audit and canonical Git
bytes. If shutting down the whole native backend, disable its login after
draining and terminate remaining serving sessions. NOLOGIN alone does not
stop an existing session.

Preserve the collaboration boundary: adopted repositories cannot fall back
to the old owner-only adapter. Do not drop schemas or rewrite Git to undo a
browser commit. Recover unwanted commits through normal reviewed Git history,
not a destructive database down migration. Isolated rollback preserves real
synthetic records; customer restore is a separate release requirement.
