# Studio shared issue and canonical change links

## State and purpose

This is the implementation and acceptance contract for an optional private Studio feature. Implementation is under review; completed acceptance evidence is pending. It is disabled by default and does not activate Account, private Studio hosting, database logins or a production migration.

A shared issue can reference an existing canonical Git commit or repository pull request. The issue shows Linked changes; the commit or review page shows Linked issues. A relationship opens the exact referenced target and can be explicitly removed. The existing browser-local issue workspace is separate.

The value is a persistent, permission-checked path between a task and its code/review history. No commit-message parsing, automatic issue closure, approval, merge, notifications, arbitrary external URLs or additional code copies are introduced. A link does not imply that a PR remains approved or that its code was deployed.

## User workflow

1. Open a shared issue in an organization.
2. In Linked changes, choose a repository by its real name. Choices include only currently readable repositories adopted by that organization.
3. Choose Commit or Pull request. Commit selection shows actual canonical history for the selected branch, with a full-OID option. Pull requests show their real number, title and status.
4. Review the target and attach it. This saves only the relationship; it does not save or discard any issue or comment draft.
5. Open the linked target, inspect the exact commit or PR, and use its issue backlink to return.
6. Remove a relationship through explicit confirmation. Its tombstone and private audit receipt remain.

Commit choices retain the native history page size of25 and its +25 offset. A30commit history therefore returns25 and5, not16 and5. Subjects are transient first lines clipped to256UTF-8bytes at codepoint boundaries. Full messages, author emails and diffs are not copied into the chooser. An exact40-character lowercase OID is independently proved to be a commit reachable from the selected current canonical ref when attached.

The repository picker uses16 visible entries per page and each repository's existing canonical ref map, bounded to16refs. PR choice uses the existing complete list of at most64lifetime PRs, in descending number order; a comment cursor is not a PR-list cursor. Open, approved, closed and merged PRs can be referenced. All responses must fit the64KiB serialized limit.

The shared widget is translated in English, Tajik and Russian. It uses the existing three page scripts and native controls, no third-party script or extra browser asset endpoint. Current metadata lives only in memory; it is not written to localStorage or IndexedDB.

## Current authority on both sides

An Account subject remains the actual actor throughout the HTTP request, SQL transaction and native proof. A browser-supplied owner, role, organization, custodian or proof is never authority.

| Operation | Project permission | Repository permission | Archive rule |
| --- | --- | --- | --- |
| List either direction, resolve, recover a committed receipt | Current read | Current read | Existing authorized metadata remains readable |
| Attach a new commit or PR relationship | Current issue-write | Current read | Both project and repository active |
| Remove a relationship | Current issue-write | Current read | Project active; repository may be archived |
| Replay a previously committed identical request | Current read | Current read | Read-authorized recovery precedes fresh-write/archive/version checks |

Existing project role semantics apply: owner, administrator, maintainer and developer may edit issues; reviewer and readonly may read. There is no new per-team project permission model. Repository access separately intersects current organization roles with existing direct/team grants. Membership in the same organization alone does not grant repository read. A former storage custodian has no owner fallback after adoption.

Personal repositories cannot be linked. Organization-adopted repositories must match the issue's organization. A done issue can retain or receive links if its project is active. Removing a relationship from an archived repository is permitted cleanup, not a Git mutation. An archived project remains read-only.

A user who loses issue-write but retains both read permissions can recover their own already-committed operation. They cannot use that receipt to perform another write. Loss of either read permission returns no link, target, issue or operation details.

## Exact targets and navigation

A commit relationship identifies a repository UUID and exact40hex OID. A PR relationship identifies a repository UUID and immutable repository-scoped pullId. Branch names and displayed PR numbers are not relationship identity.

The fragment format is `#change-link=<canonical-lowercase-uuid>`. It conveys an identifier, not a capability. The only navigation destinations are the fixed same-origin paths `/projects`, `/git-workspace` and `/git-collaboration`. No response or stored title supplies an arbitrary URL.

Resolution requires both current permissions. For a commit, real native Git finds a currently containing canonical ref, considering main first and then the remaining stable ref order. After native work, SQL rechecks subject, current authority, issue/project context and repository revision/digest/ref pins. The workspace then opens the exact resolved OID. It never silently substitutes the current branch tip.

A branch rename, merged-only deletion, restoration or name reuse must therefore preserve exact-object navigation or return unavailable. Current deletion policy requires history already merged into main, so an authorized branch deletion alone does not make that ancestry unreachable. An unavailable-object fixture must be identified separately from ordinary product mutations. An object retained inside a bundle but no longer reachable from current refs is not a permitted raw-object fallback. The relationship and audit remain, but code navigation is unavailable. The authorized issue can still be opened. Removed links open neither side.

PR resolution opens the exact linked PR metadata, including closed and merged PRs. It does not automatically request an ineligible comparison or use an effective status as a fresh approval/merge proof.

Malformed requested-link fragments show unavailable and suppress default-first-repository selection. Existing ordinary bare repository fragments remain supported.

## Editing, uncertainty and identity changes

The relationship widget replaces only its dedicated panel. Link mutations do not call the host's issue-save, generic full refresh or PR-comment save/load path. Unsaved issue/comment text, selection, validation and focus remain intact. Navigation, selection, refresh or locale changes that would replace a dirty host form require deliberate reconciliation. There is no hidden autosave.

Every API response carries a current server-derived subjectId and scoped coordinates. The widget binds them to the actual page selection and request generation. Older responses cannot paint a newly selected issue/repository or a hidden/restored page. Capability establishes a verified subject where a legacy host response lacks one. A subject mismatch or access denial clears the entire host's private state, including forms. Page exit clears private state; restored pages reverify.

A lost response is not proof that a write failed. The browser retains the exact operation UUID and full original request in memory, shows an unresolved outcome and permits an explicit identical retry or actor-private outcome lookup. It does not create a new UUID, silently update expected revisions or automatically retry.

A null outcome is not cancellation: an earlier request may still commit. Unrelated link changes also cannot fence an uncertain attachment because links do not increment the issue/project/Git revisions. This uncertainty must stay visible until a recorded result or a real request-specific rejection is established.

## Bounded private API

The only new route is strict same-origin JSON POST `/api/change-links`. It requires the existing verified Account cookie, current MFA and trusted `change-links` admission. It rejects Authorization overrides, cross-origin requests, encoded bodies, unexpected keys, URL queries/fragments and unknown routes. Request and response limits are4KiB and64KiB. Responses use private,no-store and the existing private security headers.

Every action except capability also requires the `X-VEYROST-Subject` header, bound to the subject established by the verified capability/context. The server compares it with the actual current cookie identity before store or native work. A missing, malformed or mismatched value is denied without a persisted effect. This expected-identity check prevents a prepared action from running as a different equally authorized account after a cookie switch; it never grants permission or replaces the actual actor. Capability bootstraps identity without this header. Response subject and request-generation checks remain necessary.

Inputs contain only canonical identifiers and expected versions. Actor, custodian, canonical digest, authority snapshot and native proof remain server-owned. All successful envelopes include subjectId.

| Action | Purpose and version scope |
| --- | --- |
| capability | Verify the private session/catalog and return static feature bounds |
| issueLinks | Active currently authorized relationships for an exact issue/project version |
| targetLinks | Active currently authorized backlinks for an exact repository version and immutable target |
| repositories | Current same-organization adopted repository choices, with visible keyset paging |
| candidates, commit | Actual25-record native history page under issue/project/repository/ref pins |
| candidates, pull | Bounded real PR metadata under issue/project/repository pins |
| attachCommit | Attach an exact actual commit reachable from the current selected ref |
| attachPull | Attach an exact repository-scoped PR under expected epoch/source/target pins |
| remove | Remove one active link under its expected independent revision |
| outcome | Recover only the actual actor's committed operation |
| resolve | Reauthorize and derive exact current navigation coordinates |

Shared link views include the link UUID/revision/state, timestamps, current authorized project/issue labels and repository/PR labels, immutable target identity and a current canRemove hint. They exclude actor-private operation IDs, fingerprints, hidden usage and global sequences. Commit messages are not read for a relation list.

Lists authorize both sides before the16-record limit and lookahead. Hidden records must not consume visible page slots or reveal totals/cursors. A cursor is the last emitted visible link UUID, checked again in its current scope. Removed, revoked, foreign or invalid anchors return a generic restart conflict. Repository paging uses the same visible-anchor principle.

Static capacity limits may be disclosed. Remaining global capacity, which bound was exhausted, hidden row counts and other actors' operation IDs are not disclosed. Generic error codes are used for authorization, invalid input, conflict, capacity, busy and unavailable states.

## Persistence, journal and idempotency

The additive schema `studio_change_links_private` contains links, events and budget. Links have independent revisions:1active,2removed. Each has one successful attachment and at most one successful removal. Targets never change in place. Reattachment creates another link with a fresh lifetime slot; the old tombstone is retained.

The existing composite issue and PR foreign keys bind full scope. A storage custodian is derived only for those keys and is never substituted for the Account actor. The relationship stores identifiers and bounded proof/receipt metadata, not source, issue bodies or cached private commit content.

A successful operation is unique by actual actor and operation UUID, with a canonical request fingerprint. The first committed effect binds that UUID. Rejected or rolled-back requests do not create a separate durable intent reservation.

An identical committed replay reauthorizes both current read permissions, returns the original minimal private receipt together with the current link state, and performs no new proof, write or charge. A changed request under that committed UUID conflicts. An old attach replay after removal returns the removed state; it cannot resurrect the link. If another link was subsequently attached to the same target, the old receipt still references the old tombstone.

A fresh operation that duplicates an active link, or tries to remove an already removed link, conflicts without a no-op event. Another actor cannot recover the receipt even if they can read the shared relation.

| Bound | Limit |
| --- | ---: |
| Active links per issue |16 |
| Lifetime links per issue |32 |
| Lifetime links per repository |256 |
| Lifetime links globally |1,024 |
| Successful journal events |2,048 |
| Charged journal bytes, including removal reservations |2MiB |
| One stored event projection |1,024bytes |
| Visible relationship/repository page |16 |
| Canonical refs per repository | Existing16 |
| Native commit-history page | Existing25 |

Attachment reserves one future removal event and1,024bytes in addition to its actual charged event. Removal consumes its bounded actual event and releases that reservation atomically. The reservation/event format version is immutable for that link.

For lifetime N, removed D, active A=N−D and actual events E=N+D, E+A=2N≤2,048. Used bytes plus reserved bytes must remain≤2,097,152. Reads, failures, duplicate conflicts and replays do not consume the journal. Lifetime counts never decrease.

This reserves capacity for an otherwise authorized removal; it does not override current permissions or the archived-project rule. It is an application accounting contract, not proof of provider disk/WAL/index headroom.

Links do not update existing project or Git collaboration audit tables and do not increment issue/project/repository revisions. A full unrelated audit cannot consume this feature's cleanup reservation or disclose a private target through a broader activity audience.

## SQL, catalog and lock order

All three new tables use FORCE RLS with the existing non-login native collaboration owner. Runtime/backend roles have no direct table or column access. Exact definer entrypoints provide the only runtime EXECUTE surface. The narrowly scoped project-context helper lives in the new schema, is owned by the existing project/collaboration owner and is executable only by the appropriate non-login native definer owner. It has a fixed empty search path and row_security enabled.

The adapter checks the existing project catalog as well as native/ACL/organization catalogs and the new schema's exact tables, owners, policies, functions, signatures and grants. Required EXECUTE grants must be present; extra access or a missing required grant fails closed. Existing strict table-count contracts remain unchanged.

Publication locks in this order:

1. Common collaboration advisory gate in shared mode.
2. Organization row in shared mode.
3. New link-budget row; update for mutation, shared for stable reads.
4. Project then issue in shared mode.
5. Repository then the exact PR row when applicable.
6. Existing link row in update mode for removal.
7. Own relation/event/counter writes, final live Account proof and commit.

Multi-resource reads use deterministic UUID ordering. Internal immutable coordinate discovery may precede authorization but must not disclose a result. This path never upgrades the common lock, obtains the project mutation gate or native mutation budget, or calls an older mutation function after taking its locks.

Native commit work occurs outside the SQL transaction window. Prepare captures both authorized contexts and repository snapshot; native bundle inspection/fsck, commit type and ancestor checks use fixed bounded Git commands; final SQL rechecks all pins and current authority before publishing or returning protected metadata. A candidate history result is not an attachment proof token.

A failed final Account proof rolls back the link, receipt, event, charge and reservation together. Account and Studio databases remain separate systems; this does not claim distributed atomicity across them.

## Installation and feature gate

The source migration is additive and is not a production command. It belongs after the reviewed organization/project and canonical Git storage/review/lifecycle/collaboration migrations. Branch lifecycle can coexist; its own draft/branch prerequisites remain separate.

Use the existing dedicated PostgreSQL17Studio database and restricted native TLS pool. Do not apply this to an Auth schema or give runtime direct project-table access. Roles remain NOLOGIN in source. Only an approved private host and reviewed migration ledger may activate real serving roles.

The combined factory option is `changeLinks: false` by default and accepts only a literal boolean. The standalone factory `createStudioChangeLinksBackend({enabled:false,...})` similarly stays disabled. Turning on the composed option forwards it to project and native page factories and mounts only the exact new private API. Turning it off hides the panel/bootstrap and returns404 for the composed endpoint without requiring the new schema.

The host supplies the verified native pool, actual isolation, Account browser/live verifiers and trusted admission. The feature shares existing pool/native resource limits and adds its own bounded request/callback accounting. A response deadline does not prove cancellation; pending host work remains counted until actual settlement. No browser flag or environment variable received over HTTP can enable the feature.

Do not activate production until the separate private recovery, retention, deployed-source/session, ingress/isolation and provider-capacity gates pass. Public Studio and corporate publication do not establish those private gates.

## Acceptance evidence

Pending: exact integrated implementation commit, completed workflow/run/job, Node/API/native/browser outcomes and documented failures/corrections. This section must be replaced with observed results before source acceptance is marked complete.

The combined fixture must retain its existing module checks, then exercise the additive branch and link migrations together with real PostgreSQL17/TLS, native Git and Chromium. Only the Account/provider admission uses disposable synthetic fixtures. Private production identities, provider secrets and customer archives never enter public CI.

Required coverage includes both-side current authority, cross-organization/personal/former-custodian denial, direct/team revocation, real commit type/reachability, all PR states, exact branch lifecycle navigation, stale pins and write races, replay/privacy/unknown outcomes, reserved removal after other audits fill, rollback, project/new-schema catalog drift and visible pagination. State and budget assertions must accompany relevant failure statuses.

Browser acceptance must run full EN/TG/RU attach/navigate/backlink/remove/reload journeys, real chooser paging, manual full OID, dirty forms, session/account changes, stale responses, offline/lost-response recovery, keyboard and320/360/1280widths. Accessibility claims must identify actual rules and viewports. No fullWCAG, physical Android or other-engine claim follows from Chromium alone.

## Rollback and retained data

1. Stop new composed admissions with backend.stop().
2. Drain activeRequests, pendingHostWork and the serving pools; a timeout or stop call is not proof of cancelled native/SQL work.
3. Disable the optional feature on the reviewed composition. If the whole private backend is stopped, follow its approved role/session shutdown procedure; NOLOGIN alone does not terminate existing sessions.
4. Retain link tombstones, events, quota/reservation records and all existing issue/Git data. Do not drop schemas, clear receipts, rewind counters or route adopted repositories through an owner-only fallback.
5. Reenable only matching reviewed source/migrations after integrity and recovery checks. Do not convert a proposed retention period into automatic deletion.

All source and isolated results remain separate from deployment and customer-data recovery evidence.
