# VEYROST Studio capabilities — 14 December 2026

This document maps the advanced Studio product scope to actual source,
persistence, authorization, interfaces and regression evidence. It is a
source inventory, not a production release attestation or a claim of GitHub
parity. Its updated rows include the reviewed advanced-engineering increments and
their actual isolated PostgreSQL, Git and browser evidence.

## Evidence and status definitions

| Status | Meaning |
| --- | --- |
| **Local implementation** | Functional browser/device behavior with local persistence and tests. It does not establish a shared authenticated backend. |
| **Source + isolated** | Backend and/or interface implementation with isolated regression evidence. The row states which parts exist; it does not imply every related interface or production gate is complete. |
| **Source under review** | Implemented source exists, but its integrated acceptance is pending. It is not a completed isolated result or live behavior. |
| **Missing** | The required connected backend, authorization, persistence and interface were not found. A card, schema primitive, proposal or similarly named local feature does not establish completion. |
| **Live** | A behavior actually verified against the deployed service/provider. Source, a passing fixture and a deployed database schema alone are insufficient. |

The advanced cycle began from main `35eaf9cf1a29bc689fd1f9c883e9c66b0b1a0ae3`
after PR193–205. [PROJECT-STATUS.md](../PROJECT-STATUS.md) records each new
merged checkpoint, reviewed head, actual workflow and current production
boundary. [The engineering evidence record](ADVANCED-ENGINEERING-20261214.md)
contains the complete changed-path inventory and exact-head check accounting.

Earlier owner-review, rename/archive and original bundle-export work in
[PR198](https://github.com/Khayom1/Veyrost/pull/198),
[PR201](https://github.com/Khayom1/Veyrost/pull/201) and
[PR202](https://github.com/Khayom1/Veyrost/pull/202) is retained. It was
extended with independently authorized collaboration, a private canonical
working copy, consented public snapshots and private original-bundle import.
These are source and isolated acceptance milestones, not deployed versions.
Older acceptance documents saying native push or collaboration is unavailable
must not override the newer implementation and its actual limits.

### Live evidence boundary

Read-only Neon metadata inspected during this session showed PostgreSQL 17.12,
16 existing Studio tables with FORCE RLS, and 10 restricted Studio roles that
remained NOLOGIN. The canonical native Git schema was not installed in that
observation. This is database metadata evidence, not proof of an operating
authenticated Studio backend. Recheck it before a production action.

The combined [PR222 acceptance](https://github.com/Khayom1/Veyrost/actions/runs/49246857391)
on reviewed head `04baa550b5a7d1b28a7a380f9a04fb47f751d426` applied all optional
migrations together:58 FORCE RLS tables across 12 schemas. It ran the actual
backend, PostgreSQL 17/TLS, private and anonymous Git clients and Chromium,
including local-file import, editor commits, cross-module revocation and
retained-data shutdown. This isolated 58-table fixture is deliberately
distinguished from the live 16-table Neon observation.

This inventory establishes no new live completion for canonical Git, Studio
Pages, Marketplace, MCP or external customer integrations. No production
database migration, role activation, paid service, DNS change or deployment was
performed for the Studio increments. Existing preview/editor availability must
be reported from separate current deployment evidence; it must not be used as
evidence that the private backend candidates are active.

## Three repository models

| Model | Persistence and authorization | Actual meaning |
| --- | --- | --- |
| **Device snapshots** | IndexedDB repository records and bounded sessionStorage drafts; deliberately local/guest behavior | Functional local editor, snapshot history, branches, proposals, issues and tags. Browser storage is not a shared authenticated repository service or application-encrypted vault. |
| **Private PostgreSQL snapshots** | `studio_repo_private`, restricted roles, FORCE RLS, verified owner, transactional live-session checks and fresh MFA for mutations | A real private text-snapshot backend and separate repository UI. Commit identifiers are snapshot UUIDs. Git interoperability reconstructs Git commits with synthetic provenance. |
| **Canonical native Git** | `studio_git_private`, optional `studio_git_collab_private`, restricted PostgreSQL adapters, actual Account actor, current repository permission/live session/recent MFA, and actual Git bundles | Original Git objects, binary files and merge history. Shared organization/team/individual access and independent review extend the private owner model. Production activation remains gated. |

The rich device IDE and the canonical web workspace/editor are separate interfaces.
Canonical reads and explicit staged commits operate on actual Git objects;
a local snapshot feature is not therefore a canonical workflow. There is no automatic conversion or
synchronization among these models.

Principal source paths:

- Device model and rich editor: [ide-worker.mjs](../studio/ide-worker.mjs).
- PostgreSQL snapshots: [cloud-repository-store.mjs](../studio/cloud-repository-store.mjs),
  [cloud-repository-candidate.sql](../studio/cloud-repository-candidate.sql),
  [repository-app.mjs](../studio/repository-app.mjs),
  [repository-client.mjs](../studio/repository-client.mjs).
- Account-bound backend composition: [account-gateway.mjs](../studio/account-gateway.mjs).
- Canonical Git: [native-git-store.mjs](../studio/native-git-store.mjs),
  [native-git-storage.sql](../studio/native-git-storage.sql),
  [native-git-process.mjs](../studio/native-git-process.mjs),
  [native-git-service.mjs](../studio/native-git-service.mjs),
  [native-git-app.mjs](../studio/native-git-app.mjs).

## 1. Repository management

| Requested capability | Implemented scope and evidence | Missing behavior or dependency |
| --- | --- | --- |
| Private repositories; repository creation | **Source + isolated.** PostgreSQL snapshots have create/list/read/commit APIs, a private UI and owner isolation. Canonical Git has private creation/list, initialized protected `main`, PostgreSQL persistence and real Git-client acceptance. | No new production private repository service is established by this inventory. Private host-only Account sessions, backend bindings, recovery and release gates remain necessary. |
| Public repositories; repository visibility | **Source + isolated:** owner-approved immutable public Git snapshots, developer namespace, public directory/search, README/file/history/branch views, verified downloads and anonymous HTTPS clone/fetch. Explicit full-history consent, recent MFA, bounded literal scanning and current owner authority precede publication. | Public gate defaults off. Publishing copies a pinned bundle; private pushes do not update it. Withdrawal closes future access but cannot recall downloaded copies. It is not arbitrary public visibility on every private object or a moderation operation. |
| Rename; archive | Snapshot backend has revision-bound rename; local workspace names are editable. Canonical lifecycle has persisted rename and reversible archive/unarchive, UI, SQL guards, approval invalidation and revision audit. See [native-git-lifecycle.sql](../studio/native-git-lifecycle.sql) and [native-git-lifecycle.mjs](../studio/native-git-lifecycle.mjs). | Not every snapshot lifecycle backend action is exposed by its separate UI. Canonical lifecycle still requires its deployment gates. |
| Search | Local library/name filtering and literal text search, snapshot pinned content search, canonical permission-scoped repository search and bounded actual Git content search are implemented. | No external search-index service; only currently authorized content is returned. Public discovery has its separate gate. |
| Import/export | **Source + isolated:** canonical export preserves original revision-pinned bundles. A separately disabled private import validates a complete local SHA-1 version2 bundle, supported main/branch refs, bounded objects/expansion and exact digest; explicit confirmation creates a new personal private repository with original bytes/history/binary/OIDs and an immutable actor-bound retry receipt. Actual PostgreSQL/Git/Chromium covers stale Account switching, duplicate replay, quota races and clone integrity. Device/SQL snapshot formats remain separate. | No arbitrary remote clone/mirror service, incremental/v3 bundle import, tags, silent ref renaming, overwrite or model conversion. Unsupported bundles fail explicitly. Retaining original commit signatures does not verify their trust. |
| README rendering | Canonical and local Markdown render a bounded safe headings/paragraphs/fenced-code subset as inert text. Canonical README reads are pinned to actual objects. | No full GitHub-flavored Markdown or executable customer HTML. |
| File browsing | Canonical directory tree, branch selection, text/binary classification, file viewer and verified raw download are implemented in `/git-workspace`, alongside separate local/snapshot interfaces. | Symlinks and gitlinks are not followed. Size, path, revision, reachable OID, digest and live permission limits apply. |
| File history | Canonical bounded per-file history and commit details operate on original Git commits. Snapshot history remains a separate implementation. | Rename detection and unlimited historical traversal are not claimed. |
| Commit history | Canonical branch/commit log, details and selected-commit browsing preserve original IDs, parent structure and metadata. | This is bounded browsing, not an external indexed activity graph. |
| Branch management | Device/snapshot branches remain separate. Canonical push and the browser editor can create supported branches. The optional [canonical lifecycle](STUDIO-BRANCH-LIFECYCLE.md) adds unprotected rename, native-Git-proven merged-only deletion and actor-private exact-tip restoration, with current authority/revision/OID checks, blocker protection, quotas and uncertain-outcome recovery. | Both lifecycle flags remain false by default; private production activation is separate. Main and configured protected refs remain protected. Default-branch rename, arbitrary force deletion and automatic retargeting of drafts/reviews are outside this contract. |
| Repository permissions | Private organization adoption, individual and intersected team grants, owner/admin/maintainer/developer/reviewer/read roles, read/write/review/merge separation and live revocation are implemented and tested. | Organization adoption retains a physical storage custodian without giving that former owner an authorization fallback. No generic ownership export/transfer or permission delegation beyond the implemented commands. |
| Safe deletion | Device projects and historical versions have explicit deletion controls. Legacy cloud-project deletion uses project identity/revision checks. Canonical archive preserves data and is reversible. | Canonical/new PostgreSQL repository deletion, retention and recovery workflows are missing. Archive is not deletion. Removing a local/cloud working copy does not erase separately exported or historical Git copies. |

Relevant evidence includes
[device versions](../tests/studio-device-versions.test.mjs),
[native local repository](../tests/studio-native-repository.test.mjs),
[local branch lifecycle](../tests/studio-native-ref-lifecycle.test.mjs),
[historical file recovery](../tests/studio-native-file-recovery.test.mjs),
[cloud reads](../tests/studio-cloud-repository-reads.test.mjs),
[cloud SQL reads](../tests/fixtures/studio-cloud-repository-reads.sql),
[canonical lifecycle tests](../tests/studio-native-git-lifecycle.test.mjs),
[canonical lifecycle acceptance](../scripts/studio-native-git-lifecycle-smoke.mjs),
[bundle export tests](../tests/studio-native-git-bundle-export.test.mjs), and
[offline export acceptance](../scripts/studio-native-git-export-smoke.mjs).

## 2. Native Git and code review

| Requested capability | Implemented scope and evidence | Missing behavior or boundary |
| --- | --- | --- |
| Clone; fetch; push | **Source + isolated.** Canonical service accepts real smart HTTPS clone/fetch/single-branch push. Real TLS/SCRAM PostgreSQL and Git-client acceptance passed. | No production Git origin/backend is activated by this work. Arbitrary remote import and mirror operations are not implemented. |
| Original object IDs; binary files; merge commits | Canonical bundles retain original object IDs and commit bytes. Real clone/push/export checks cover binary content, multiple parents and strict `fsck`. | Snapshot fast-import does not establish original Git author/time/signature provenance. Preserving a signature is not independently verifying its trust. |
| Protected main; branch protection | Main remains protected. The collaborative store supports up to eight exact protected refs and one to three required independent approvals. Direct protected-branch push is denied in both broker and SQL. | No wildcard policy engine, required external CI-status rules or signed-commit policy. |
| Pull requests; comparison; code review | Actual Account actors collaborate on pinned canonical pull requests. Current permission, current Git/ACL/org revisions, reviewer assignment and bounded full comparisons are checked. Review conversations persist in PostgreSQL. | No GitHub review-provider integration, inline line-anchor system or suggested-change editor. Personal owner-confirmation remains limited to unshared legacy repositories. |
| Review approvals | Shared requests require independent authorized reviewers; the author cannot self-approve. Required approvals are exact OID/Git/ACL/org/assignment pins with current MFA and stored reviewer-session proof rechecked at merge. New commits or revoked membership invalidate prior authority. | Approval is not an external CI pass. No human GitHub approval is implied by repository source review. |
| Atomic merge | Canonical fast-forward and clean divergent two-parent merge use SQL locks/CAS. Bundle, refs, quota, revision audit and approval consumption commit together. Concurrent and final-check rollback acceptance passed. Cloud snapshot merge is fast-forward-only; device snapshots support explicit divergent resolution. | Device divergent resolution must not be attributed to the cloud snapshot backend. |
| Merge conflict handling | Device UI supports explicit source/target/delete/custom choices with bounded suggestions. Cloud backend has read-only three-way/resolution previews. Canonical rejects conflicts without mutation and requires local Git resolution followed by a new review. | No canonical browser conflict editor. Cloud resolution preview does not perform a divergent backend merge. |
| Tags; releases | Device snapshots have immutable local tags, tagged ZIPs, release manifests and checksum verification. Cloud snapshot backend has tag/release-package actions. | **Canonical Git tags are unsupported.** No public release distribution, release-asset hosting or complete cloud release UI. |
| Audit trail | Canonical revision audit plus bounded ACL, grant, review, conversation and merge events are persisted. Global UTF-8/row budgets and reserved revocation capacity are tested across repositories. | Not a claim that every read is logged, that logs are publicly exposed, or that retained audit fulfills an approved legal retention policy. |
| Git LFS; SSH | No implementations found. | Protocol, storage and key-management software remains, followed by an approved isolated zero-cost hosting/recovery arrangement before activation. |

The canonical process contract bounds native concurrency, input, pack expansion,
object count, output, temporary files, time, CPU, address space and file size.
Timeout cleanup kills the private process group. See
[native-git-pack.mjs](../studio/native-git-pack.mjs),
[native-git-process.mjs](../studio/native-git-process.mjs), and
[NATIVE-GIT.md](../studio/NATIVE-GIT.md) for exact limits.

The older [git-read-service.mjs](../studio/git-read-service.mjs) reconstructs Git
from text snapshots and has coarser timeout/output/concurrency controls. It is a
separate adapter; do not attribute the canonical process-isolation contract to
it without additional review. [git-review-push.mjs](../studio/git-review-push.mjs)
is a bounded snapshot review transport, not canonical receive-pack.

Review evidence:
[canonical review SQL](../studio/native-git-review.sql),
[canonical coordinator](../studio/native-git-review.mjs),
[review tests](../tests/studio-native-git-review.test.mjs),
[real review acceptance](../scripts/studio-native-git-review-smoke.mjs),
[local divergent merge tests](../tests/studio-native-divergent-merge.test.mjs),
[local tags](../tests/studio-native-tags.test.mjs),
[local release manifests](../tests/studio-native-release-manifest.test.mjs), and
[snapshot Git export](../tests/studio-native-git-export.test.mjs).

## 3. Collaboration

| Requested capability | Implemented scope and evidence | Missing behavior |
| --- | --- | --- |
| Issues; labels | **Source + isolated:** shared PostgreSQL issues, descriptions, labels, priorities, status, assignees, revision-checked comments, search, pagination and activity exist under current organization roles. Three-identity/two-organization PG/browser acceptance passed. Local IndexedDB issues remain separate. | Mentions and repository-scoped issue visibility remain separate. The optional cross-link implementation and its pending integrated evidence are tracked in the following row. |
| Issue-to-commit/PR traceability | **Source under review:** optional [shared canonical links](STUDIO-CHANGE-LINKS.md) implement real repository/history/PR choosers, both-side current permission checks, exact bidirectional navigation, explicit removal and actor-private uncertain-outcome recovery. EN/TG/RU host adapters preserve unsaved fields and frozen identities. | Integrated PostgreSQL/Git/Chromium acceptance is pending. Default-off; no private production activation, automatic issue closure, approval, notification or arbitrary external links. |
| Organizations; teams; members; invitations; role-based permissions; repository collaborators | **Source + isolated:** unique organization namespaces, settings, role-aware member lifecycle, owner safeguards, teams and identity-bound one-use invitations with expiry/revocation/replay denial; native repository collaboration uses these current memberships. | Invitations do not create an Account identity or prove real email delivery. Last-owner and concurrency guards remain mandatory. No billing or organization SAML administration. |
| Developer profiles | **Source + isolated:** immutable unique username, private display-name/biography drafts, separate explicit public snapshot, public lookup/search and withdrawal. Three-field anonymous projection excludes Account UUID/email/security/org data. Current public gate defaults off. | No avatar upload, public organization-membership list, repository/activity aggregate or full profile erasure. |
| Milestones; projects/boards | **Source + isolated:** shared projects, milestones, labels, assignees, four-state issue board, priorities, search and revision conflicts are persisted with current organization roles and an actual UI. | No arbitrary customizable workflow engine or cross-organization project aggregation. |
| Discussions; notifications; chat | **Source + isolated:** private organization/team channels, persisted messages and one-level replies, CAS edits, moderated tombstones, manual refresh, paging/search, unread state, author hiding and private abuse reports. A private activity inbox combines current authorized discussion/project metadata with per-identity monotonic read watermarks and immutable first receipts. Revoked membership/team access is rechecked before rows, counts and acknowledgement. | Author hiding is a mute. No direct messages, repository-specific discussions, realtime or email/push delivery. Inbox is a manual-refresh feed, not a delivery service or complete per-read audit. Tombstones retain private bodies; retention/erasure remains gated. |

Current shared implementations and actual acceptance:
[organizations](STUDIO-COLLABORATION.md),
[projects](STUDIO-SHARED-PROJECTS.md),
[discussions](STUDIO-DISCUSSIONS.md),
[profiles](STUDIO-DEVELOPER-PROFILES.md),
[private activity inbox](STUDIO-ACTIVITY-INBOX.md),
[private original-bundle import](STUDIO-NATIVE-GIT-IMPORT.md), and
[native collaboration](STUDIO-NATIVE-COLLABORATION.md).
The older [local issue tests](../tests/studio-native-issue-details.test.mjs)
still describe a separate device model.

## 4. Studio development tools

| Requested capability | Implemented scope and evidence | Boundary |
| --- | --- | --- |
| Code editor; file tree; search and replace | Device IDE supports highlighting, navigation, literal replacement and Undo/Redo. The separate canonical workspace browses actual Git; its private browser editor handles small UTF-8 files, creation/rename/removal and binary-preserving rename/removal. | No semantic language server, terminal or unified full IDE. Canonical content search is read-only; project-wide replacement remains in the device model. No silent model conversion. |
| Syntax highlighting | Bounded token highlighting for JS/TS/JSX, JSON, CSS, HTML, Python, SQL and Markdown; source-preservation, accessibility and IME fallback checks exist. | Heuristic highlighting, not semantic diagnostics or IntelliSense. |
| Autosave | **Source + isolated:** canonical editor debounces private PostgreSQL draft autosave with revision CAS, actor ownership, bounded bytes and explicit reload confirmation. A two-tab conflict preserves unsaved text. An editor awaiting a mutation is readonly to prevent lost concurrent input. Guest sessionStorage drafts remain separate. | Drafts are uncommitted, actor-private state; only explicit staged commit changes Git. No private source is placed in guest browser storage. |
| Diff viewer; commit editor; Git workflow | Canonical whole-file staging, independent staged-subset validation, actual Git diff, commit composer and atomic bundle/ref/draft update are implemented. Original parents/OIDs/modes survive; unstaged blobs do not enter the bundle. Actual Git/PG/Chromium acceptance covers final-proof rollback and concurrent commit. | No partial-hunk staging or browser conflict resolver. New commits use disclosed privacy-safe fixed attribution; the actual actor is retained in private audit. |
| Markdown preview | Safe local headings/paragraphs/fenced-code subset. HTML preview sanitizes content without executing customer scripts. | No full customer application runtime, terminal, Node/Python execution or debugger. |
| Error handling | Bounded errors, capacity checks, revision/account guards and stale asynchronous-result rejection exist in the implemented flows. | Not evidence that all future provider/runtime failure modes are handled. |
| Responsive interface; keyboard accessibility | Keyboard controls, focus handling, responsive layouts and browser/Node tests exist. Canonical mobile title overflow was fixed and verified. | No complete WCAG audit, all-browser/device certification or production-load acceptance. |
| Tajik; Russian; English | Shared organizations/projects/discussions/profile/inbox, canonical read/editor/import/review/publication controls and composed navigation provide these locales, with real Chromium checks. Device/snapshot interfaces remain separately localized. | Some provider interfaces remain predominantly English. Do not claim complete localization or all-browser certification. |

Evidence paths:
[editor history](../tests/studio-editor-history.test.mjs),
[local tools/highlighting/Markdown](../tests/studio-local-tools.test.mjs),
[file navigation](../tests/studio-file-navigation.test.mjs),
[search](../tests/studio-search-regression.test.mjs),
[workspace UI](../tests/studio-workspace-ui.test.mjs),
[responsive accessibility](../tests/studio-responsive-accessibility.test.mjs),
[accessibility CSS](../studio/accessibility-css.mjs),
[local browser tools](../scripts/studio-local-tools-smoke.mjs), and
[canonical browser acceptance](../scripts/studio-native-git-browser.mjs),
[canonical editor](STUDIO-CANONICAL-GIT-DRAFTS.md),
[public snapshots](STUDIO-PUBLIC-GIT-SNAPSHOTS.md), and
[combined backend acceptance](STUDIO-PRODUCT-BACKEND.md).

The guest-only [worker.mjs](../studio/worker.mjs) and
[Studio Lab client](../assets/studio-lab.mjs) are a smaller preview surface.
The existence or deployment of that preview does not activate the richer IDE,
Account-bound private repository service or canonical Git backend.

## 5. Studio Pages and hosting

| Requested capability | Implemented scope and evidence | Missing behavior or gate |
| --- | --- | --- |
| Static website hosting; immutable artifacts; deployment history; rollback | **Source + isolated.** Owner/live-session/fresh-MFA publication, exact public-file consent, pinned immutable HTML/CSS/JS artifacts, history, generation/CAS, rollback and unpublish. A separate restricted anonymous edge reader exists. | Not live public hosting. No native-Git-to-Pages build/publication path. |
| Resource quotas; abuse prevention | Artifact/deployment/generation limits, trusted admission hooks, method restrictions, sandbox CSP and a final generation reserved for unpublish exist. | No complete production abuse/moderation/delivery operation or verified provider capacity. |
| Safe subdomain allocation; isolation from Account/company cookies | Stable UUID hostnames; a separately verified unrelated hosting site, restricted edge pool, isolation and zero-cost configuration are required. | No verified public namespace/wildcard TLS activation. String checks alone cannot establish ownership or public-suffix/cookie isolation. |
| Domain verification; custom domains; TLS | No customer DNS-verification, domain-binding or certificate-lifecycle service was found. | **Missing implementation**, then provider/domain ownership and release verification. |
| Owner-approved `project.veyrost.com` allocation | No company-subdomain approval/revocation workflow was found. | **Missing.** Special company subdomains remain unauthorized by this work. |

Sources:
[pages.mjs](../studio/pages.mjs),
[pages-candidate.sql](../studio/pages-candidate.sql),
[repository-client.mjs](../studio/repository-client.mjs), and
[cloud-repository-store.mjs](../studio/cloud-repository-store.mjs).
The current pilot contract includes a 256 KiB artifact cap, eight deployments
per site and 64 generations, with the final generation reserved for unpublish.
Evidence is in [studio-pages.test.mjs](../tests/studio-pages.test.mjs) and
[studio-pages-smoke.mjs](../scripts/studio-pages-smoke.mjs).

Local static ZIP/check/export is packaging, not deployed hosting. Pages
publication consent does not replace domain-owner authorization or production
release approval.

## 6. Marketplace and integrations

| Requested capability | Implemented scope and evidence | Missing behavior or gate |
| --- | --- | --- |
| GitHub integration | Anonymous public-file import exists. Separately, the public-distribution GitHub App candidate implements OAuth PKCE/state, selected authorized repositories including permitted private repositories, bounded text-file reads, checked blob SHA, encrypted short host-only sessions, live permission checks and disconnect token revocation. UI and negative tests exist. | App registration/customer E2E and production activation are unverified. No customer repository writes. The historical company-managed private GitHub App is separate and is not the Studio native backend. |
| Supabase integration | A candidate selects exactly one external project using `projects:read`, exposes metadata only, blocks company refs and uses an encrypted short session without refresh-token persistence. | No rows, arbitrary SQL, secrets or provisioning. Disconnect clears the local session; provider revocation is manual. Registration and live E2E remain pending. |
| Neon integration; Cloudflare integration | Resource/catalog UI stores provider metadata and reference names; environment export contains blank values. | **No live customer provider adapter or credential lifecycle.** Catalog cards are not completed connections. |
| Scoped permissions; secure credential storage; revocation | Provider-specific OAuth scopes/session sealing and MCP grants exist. Vault encryption/schema primitives exist. | No complete general vault secret-input/use/rotation/revocation API or active vault. Central Account association and real provider acceptance still require integration/release verification. |
| Webhook verification; replay protection; idempotency | Marketplace receiver and dedicated D1 schema implement signed raw-body admission, canonical delivery UUIDs, replay/idempotency handling and minimal event persistence. | No active Marketplace installation/billing/entitlement product or verified live binding. No customer event-subscription service. |
| Per-user quotas | Repository quotas, MCP atomic rate limits and resource-admission/reservation policies exist. | Resource admission policy is not provider dispatch. General customer provisioning/usage metering across providers is missing. |
| MCP integration | Disabled-by-default transport, ES256 verifier, project scopes/live broker, durable proposals/reviews, OAuth code stores, PKCE S256/exact redirect/resource validation, separate roles, limiter and owner consent/revoke/diff UI exist. | Requires production Account owner adapter/bindings, issuer keys/client registration, actual client callback, retention/rotation decisions and live E2E. Not evidence of an installed production ChatGPT connection. |

Source and regression references:

- GitHub: [public-github.mjs](../studio/public-github.mjs),
  [GitHub tests](../tests/studio-public-github.test.mjs),
  [IDE GitHub tests](../tests/studio-ide-github.test.mjs).
- Supabase: [supabase-integration.mjs](../studio/supabase-integration.mjs),
  [integration tests](../tests/studio-supabase-integration.test.mjs).
- Resource metadata/policy: [resources.mjs](../studio/resources.mjs),
  [resource-admission.mjs](../studio/resource-admission.mjs),
  [resource-reservations.sql](../studio/resource-reservations.sql).
- Vault primitives: [vault-crypto.mjs](../studio/vault-crypto.mjs),
  [vault-schema.sql](../studio/vault-schema.sql).
- Marketplace: [marketplace-webhook.mjs](../studio/marketplace-webhook.mjs),
  [marketplace-schema.sql](../studio/marketplace-schema.sql),
  [webhook tests](../tests/studio-marketplace-webhook.test.mjs),
  [delivery uniqueness tests](../tests/studio-marketplace-delivery-uniqueness.test.mjs).
- MCP: [mcp-runtime-candidate.mjs](../studio/mcp-runtime-candidate.mjs),
  [mcp-oauth-http.mjs](../studio/mcp-oauth-http.mjs),
  [mcp-grant-broker.mjs](../studio/mcp-grant-broker.mjs),
  [mcp-postgres-store.mjs](../studio/mcp-postgres-store.mjs),
  [mcp-owner-ui.mjs](../studio/mcp-owner-ui.mjs),
  [runtime tests](../tests/studio-mcp-runtime-candidate.test.mjs),
  [OAuth tests](../tests/studio-mcp-oauth-core.test.mjs), and
  [PostgreSQL fixture](../tests/fixtures/studio-mcp-postgres-smoke.sql).

Registry cards, metadata receipts and credential-name references do not
establish live integrations, user authorization grants or secret management.

## Remaining dependencies and reporting rules

Remaining source work includes tags/releases,
browser conflict resolution, repository deletion/retention/recovery,
completion of the optional issue-to-commit/PR acceptance, mentions,
direct messages/repository discussions,
profile avatars/public activity, native-Git-to-Pages publication,
custom-domain workflows and complete customer provider dispatch/credential
lifecycle. Public moderation and full Account processor erasure are not
established by this inventory. These are further engineering tasks, not a
claim that an unavailable terminal is their only blocker.

This cycle used hosted GitHub editing and actual GitHub Actions Node,
PostgreSQL, Git and Chromium execution. No local computer or originating
Dashboard browser was attached. Source work is not inherently Codex-only;
private operator access and production release gates are separate.

External gates are separate:

- Trusted private recovery and the corresponding rollback/deletion-suppression
  evidence before production changes.
- Approved production Account identity/session configuration and private
  backend bindings, with current two-user and cross-product acceptance.
- Provider registrations/authorizations and real customer integration E2E
  where required.
- A verified isolated zero-cost Node/Git execution environment; Workers alone
  do not establish Linux Git-subprocess support.
- A verified unrelated public hosting namespace, domain ownership and TLS
  configuration for customer content.
- Retention, abuse/moderation and operational recovery decisions appropriate
  to shared/public features, followed by required owner release approval.

The source has substantial functional local and isolated capabilities. It does
not establish GitHub parity, every collaboration feature or an activated
production Studio platform. Report each completed increment within its actual
model and tested boundary, and record live activation separately.
