# Canonical Git branch lifecycle

## Scope and verified source

This optional increment adds canonical branch rename, merged-only deletion and
exact-tip restoration to the existing private editor. The verified source is
[`b4be6a64860aa6e4310937acad77c7475f01d586`](https://github.com/Khayom1/Veyrost/commit/b4be6a64860aa6e4310937acad77c7475f01d586)
in [PR238](https://github.com/Khayom1/Veyrost/pull/238). Its complete isolated
[acceptance job](https://github.com/Khayom1/Veyrost/actions/runs/49625989372/job/152833792326)
passed on 2026-12-15 at 19:22:30 UTC.

Both feature flags remain false by default. This is verified source and
disposable-service acceptance. Private production hosting, Account release
gates, migration and customer operations retain their separate requirements.

## User contract

The optional feature extends the existing canonical `/git-editor`. Device snapshots and SQL text snapshots retain their separate models.

| Action | Result | Blocking conditions |
| --- | --- | --- |
| Rename | Move one unprotected non-main ref to a valid absent name, preserving its original tip | Protected/main refs, name/prefix collision, archive, stale revision/OID/authority, active private draft or open/approved source review on an affected ref, capacity |
| Delete merged branch | Remove an explicitly confirmed ref only after native Git proves its tip is reachable from current pinned main | Current permission, protection, archive, revision/OID, affected-ref draft/review and capacity checks, plus unmerged history |
| Restore | Recreate the receipt's original ref at its original OID, including after main advances | Missing current write permission, invalid/used/superseded receipt, name collision/reuse, protection, archive, stale state, affected-ref draft/review, capacity |

An active private draft or open/approved source review on the affected source or destination ref blocks the operation, regardless of its actor. Unrelated refs do not create this blocker.

Cleanup removes the selected ref. Main still reaches the old tip; closed/merged review history and existing published snapshots remain. Default-branch rename, arbitrary force deletion and automatic retargeting of other actors' work are outside this contract.

Deletion receipts are private to their actual actor and repository. A later canonical revision containing the old name invalidates the older receipt, even if that reused name later disappears. Each receipt can be restored once. The server derives restore ref/OID from the receipt rather than accepting a replacement history from browser fields.

English, Tajik and Russian controls show meaningful branch names and commit tips. Delete and restore require typed short-name confirmation. Unsaved editor text prevents a lifecycle mutation. Saving or committing does not close an active draft. Save or commit any work that must be retained, then explicitly discard the affected active draft before changing its branch. Another actor handles their own blocking draft; the response reports its category without their identity, identifier or content.

## API

Use the existing same-origin `POST /api/native-draft`, matching Origin, JSON content type, verified Account-backed cookie, recent MFA, admission, bounded input and response rules.

| Action | Exact fields beyond `action` |
| --- | --- |
| `branchState` | repositoryId |
| `branchOutcome` | repositoryId, operationId |
| `renameBranch` | repositoryId, revision, ref, oid, newRef, operationId |
| `deleteBranch` | repositoryId, revision, ref, oid, confirmation, operationId |
| `restoreBranch` | repositoryId, revision, receiptId, confirmation, operationId |

UUIDs, full SHA-1 object IDs and refs use existing strict formats. Revision is the canonical Git revision. Confirmation is the exact short branch name. Requests cannot supply an actor, SQL, role, bundle, merged assertion or restored OID.

State and outcome reads both require current write permission. State returns current authorized repository metadata, this actor's deletion receipts and limits. Outcome returns current metadata and the recorded matching operation, or null. Mutations return repository, outcome and the applicable receipt. Other actors' drafts and bundle bytes are absent. The repositories response advertises the capability only after the optional schema and every required execution privilege pass their runtime guards.

Expected branch conflicts distinguish protection, unmerged history, active drafts/reviews, name collision and invalid receipts without exposing private blocker data. Existing conflict, denied access, archive, capacity, busy, unavailable and integrity behavior remains fail-closed.

## Unknown outcomes and recovery

A lost response does not establish cancellation. The client retains the original request and operation UUID in memory. It never automatically repeats a mutation. A deliberate manual retry resubmits the exact frozen payload, operation ID and expected revision; it never silently re-pins or allocates a new operation ID.

Outcome and current repository revision are read together under the collaboration gate and repository lock. A null outcome at the same revision stays unconfirmed. A strictly newer revision prevents the original expected-revision mutation from publishing later; the client may report supersession, without claiming the original operation succeeded.

Concurrent identical requests can prepare native candidates, but the exclusive publication gate, unique operation ID and revision CAS allow one canonical publication and charge. A duplicate rejection leads back to the original outcome query.

Authorized outcome reads remain available for an archived repository. Pending context survives its omission from the ordinary writable list, and new lifecycle action controls are disabled. While the capability remains available, a still-pending original request retains its explicit retry control. The server rejects archived publication; a known rejection during retry returns to the original-outcome lookup.

When a successful repositories refresh advertises `branchLifecycle.enabled:false`, the client retains the pending operation's unconfirmed notice and offers an availability refresh. Lifecycle mutation and original-retry controls are hidden. Authentication or access denial, including catalog denial, clears private client state instead. Missing-schema errors must not be described as a successful capability-off response.

Same-identity refresh preserves local editor text. Identity denial and page lifecycle clearing retain the existing private-state boundary. Private request, receipt, source and session data are not written to browser storage. Navigating away does not prove that the server cancelled a request.

## Native Git and atomic publication

Native work imports the bounded verified bundle into an isolated temporary bare repository. It uses expected-old ref transactions and an absent target; deletion and restoration also perform actual ancestry checks. Unrelated refs, original object IDs, binary bytes and executable modes remain intact. No arbitrary shell, remote protocol, checkout, hook or filter execution is introduced.

The candidate is prepared outside SQL. Final publication takes the existing exclusive collaboration advisory gate before authority, budgets, repository and dependency checks. It rechecks current authority, canonical revision, main/source OIDs, archive/protection, names, drafts, reviews, receipts and capacity.

Bundle, refs, digest, revision, existing native budgets/audit and the private operation journal publish in one SQL transaction. The adapter checks live Account proof before and after SQL publication work and before COMMIT; failed proof rolls the complete transaction back. Account and PostgreSQL remain separate systems, so this is not a distributed atomic commit with Account. Physical storage ownership never substitutes for current organization/team/repository authority.

The optional schema uses the existing non-login owner, FORCE RLS and fixed definer entrypoints. Runtime has no direct table or column privileges on the branch and draft schemas. Catalog checks reject extra privileges and require the following five entrypoints to be executable by the transaction's `studio_git_runtime` role:

| Schema | Required entrypoint |
| --- | --- |
| `studio_git_branch_private` | `command(text,jsonb)` |
| `studio_git_branch_private` | `prepare(jsonb)` |
| `studio_git_branch_private` | `publish(jsonb,text,text,bytea,jsonb)` |
| `studio_git_draft_private` | `command(text,jsonb)` |
| `studio_git_draft_private` | `publish(uuid,integer,text,bytea,jsonb)` |

The branch migration grants only its three entrypoints; readiness also checks the existing draft grants. Shared manager audit excludes actor-private operation and receipt identifiers.

## Bounds and recovery limits

Each repository retains the canonical limits of 16 refs and 128 revisions. A single database-wide branch journal budget limits all rename, delete and restore publications across repositories and actors to 512 events and 1 MiB of charged metadata. Existing native bundle/object/expanded-byte, process, CPU, memory, temporary-file, connection and timeout limits remain. Actual host capacity must also account for physical indexes, WAL and backups.

The feature creates no durable reflog or old-bundle archive. Merged-only cleanup keeps the old tip reachable through main. Restoring a receipt can still be blocked by capacity, permission loss or name reuse. An authorized current bundle export retains main-reachable history for ordinary local Git recovery; customer database restore has its own release requirements. No automatic journal purge or retention policy is added.

## Factory, migration and rollback

The standalone `createNativeGitDraftBackend` uses `branchLifecycle: true`. The combined `createStudioProductBackend` uses `gitBranches: true` and forwards it to the draft backend. Callers configure the factory they use; both flags default to false, and an enabled factory rejects non-boolean values. Existing enabled/isolation, verified pool, Account gateway and admission requirements still apply. Missing/drifted schema fails closed.

Apply `studio/native-git-branch.sql` once after the reviewed native collaboration and draft migrations and their prerequisites. Its gate requires database `veyrost_studio`, PostgreSQL 17 or newer, no `auth` schema, and the expected collaboration authority and draft publication functions. Follow the [composition migration ledger](STUDIO-PRODUCT-BACKEND.md) and the operator's actual applied-migration record. Do not replay bootstrap or already-applied migrations. This source migration does not activate a runtime login or authorize recreating existing data.

Production still requires the approved private Account/SSO/live-session and recovery/suppression/retention evidence, an appropriate isolated native Linux/Git host and dedicated HTTPS origin, capacity review, verified source/privileges, and release/rollback approval within existing authorization.

Rollback calls `stop()` to stop new admissions, waits for `activeRequests` and `pendingHostWork` to settle, and drains serving connections and pools under the approved host procedure. Canonical records and the operation journal are retained. A response timeout or NOLOGIN alone does not stop existing sessions. A permanently stuck callback requires the established process shutdown procedure.

Flags are construction options, not mutable switches on an existing instance. A replacement instance with the branch flag false disables state/outcome reads as well as mutations; there is no always-on recovery endpoint. Retained receipts become available again when a reviewed branch-capable instance is restored. Do not drop the schema, erase audit, rewrite Git or return an adopted shared repository to an owner-only adapter.

## Composed routes and actual test boundary

The combined backend now routes the emitted `/native-git-workspace.js` and `/native-git-workspace.css`. Unknown paths stay denied.

The branch fixture uses PostgreSQL17 over verified TLS, actual Git/HTTPS clones and Chromium within the existing container without external network. Account identities and admission are synthetic. The fixture exercises the composed workspace/editor and branch APIs; optional public Git, import and inbox paths retain their separate acceptance scope.

## Completed isolated acceptance

The exact-source [run 49625989372, attempt 1](https://github.com/Khayom1/Veyrost/actions/runs/49625989372)
and [job 152833792326](https://github.com/Khayom1/Veyrost/actions/runs/49625989372/job/152833792326)
completed successfully. Root and the acceptance reviewer independently read
the decoded log and matched its checkout to the source above.

| Area | Actual result |
| --- | --- |
| Node contract/controller/regression tests | 19 passed, 0 failed, 0 skipped |
| Retained legacy fixture | Existing real PostgreSQL/draft/Chromium/CAS/quota/audit/rollback checks passed |
| New named branch scenarios | 31 passed: 21 backend/API/PostgreSQL/Git scenarios and 10 browser scenarios |
| Final clone | A further real HTTPS clone confirmed browser-produced refs and retained binary objects |
| Actual runtime | Node 22.23.5, PostgreSQL 17.12, Git 2.47.3, Playwright 1.66.0, Chromium 160.0.8195.19 |
| Branch-phase observations | 306 local HTTPS requests; 39 journal events; 16,151 charged bytes |
| Browser observations | 19 mutation requests including deliberate failures/retries; 0 external requests; empty monitored page/transport error array |

The backend scenarios demonstrate exact ref/object preservation, restoration
after main advances, closed-review history, private receipts and supersession,
current role/grant intersection, competing requests and exact replay, and races
with drafts, commits, reviews, protection, membership, archive and main merge.
Final Account-proof denial rolls back bundle, refs, all affected tables,
counters and the journal. Native validation rejects forged preparation.

Capacity checks cover 16 refs, revision 128 and the database-global 512-event/
1 MiB journal. Disposable setup injects revision 127, event 511 and full-byte
boundaries; the following publication and rollback use real SQL/Git. These
checks establish boundary behavior. Host throughput and simultaneous
worst-case storage capacity remain unmeasured. Catalog checks exercise direct
SQL denial, FORCE RLS, column/function privilege drift and removal of a
required executable entrypoint. Stop/drain retains canonical and private data.

All three languages complete confirmed rename, typed delete, reload, receipt
recovery and exact-tip restoration. Browser faults cover lost committed
response with archival/list omission, deliberate identical-request recovery,
failure before dispatch, newer-revision supersession, two-tab unsaved text and
late state after page hiding/session revocation.

| Browser scope | Actual coverage |
| --- | --- |
| Horizontal overflow | 320, 360 and 1280 px in EN/TG/RU |
| Automated accessibility | Selected axe `wcag2a`/`wcag2aa` rules at 1280 px in each language: 0 violations and `incomplete: []` |
| Keyboard flow | English starts at 360 px; Tajik and Russian start at 1280 px |
| Error monitoring | `pageerror`, selected fixture transport errors and external requests |

Physical Android, Firefox/WebKit, manual screen-reader assessment and complete
WCAG conformance are outside this evidence. Browser console events were not
exhaustively monitored.

The fixture pins the supported Playwright/Chromium pair and verifies actual
versions plus executable-path equality. Installation occurs during setup;
the full browser is mounted read-only outside the noexec temporary directory.
The test retains the existing non-root, network-disabled, read-only container,
2 CPU/2 GiB and process/capability restrictions.

Browser responses are correlated by their exact Request identity with the
unchanged bytes obtained from the actual local HTTPS service and forwarded
to that request. Completion, no request failure, status, content type and JSON
MIME are checked before body assertions. Transport faults alter delivery only.
The fixture never invents a successful business response or repeats a request
to obtain test evidence.

## Engineering corrections retained

The following failed runs remain available. Their corrections preserved the
acceptance requirements and led to the successful exact-source run above.
The supported pair removed the earlier unsupported pairing; the prior
completion/body-extraction failures did not recur in the verified run.

| Retained failed job | Finding and correction |
| --- | --- |
| [49619524280](https://github.com/Khayom1/Veyrost/actions/runs/49619524280/job/152810679322) | Legacy English-only selector after language labels became localized; corrected locale/visible/accessibility assertions |
| [49620338985](https://github.com/Khayom1/Veyrost/actions/runs/49620338985/job/152813572273) | Invalid multi-ref bootstrap; real authenticated Git/personal-review seeding preserves existing creation/ancestry policies |
| [49621304629](https://github.com/Khayom1/Veyrost/actions/runs/49621304629/job/152817041277) | SQL42702 in allowed rename; only the ambiguous local variable was renamed |
| [49623466474](https://github.com/Khayom1/Veyrost/actions/runs/49623466474/job/152824772895) | 17 backend scenarios and complete English browser flow passed; Tajik DevTools body extraction failed. The helper now correlates the exact completed Request/status/MIME with unchanged real forwarded HTTPS bytes |
| [49624581093](https://github.com/Khayom1/Veyrost/actions/runs/49624581093/job/152828754800) | Completion deadline remained enforced and failed; supported pinned browser pair replaces the mismatched executable |


## Primary references

- [Playwright browser compatibility](https://playwright.dev/docs/browsers)
- [Playwright 1.66.0 release](https://github.com/microsoft/playwright/releases/tag/v1.66.0)
- [Pinned official browser metadata](https://github.com/microsoft/playwright/blob/v1.66.0/packages/playwright-core/browsers.json)
- [Git ref transactions](https://git-scm.com/docs/git-update-ref)
- [Git merged branch deletion](https://git-scm.com/docs/git-branch)
- [Git bundles and reachable objects](https://git-scm.com/docs/git-bundle)
- [PostgreSQL 17 variable substitution](https://www.postgresql.org/docs/17/plpgsql-implementation.html)
- [GitLab branch API](https://docs.gitlab.com/api/branches/)
- [Gitea released branch service](https://github.com/go-gitea/gitea/blob/0b5dfdeeeaadf6350314246c5936b53cce38170c/services/repository/branch.go)
- [OneDev released project service](https://github.com/theonedev/onedev/blob/bfc642f6f3eefba8a5b84dcf132810a815d8c663/server-core/src/main/java/io/onedev/server/service/impl/DefaultProjectService.java)

Peer behavior informed the design. No peer code was copied and no parity or performance-superiority claim is made.
