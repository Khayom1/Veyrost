# VEYROST Studio capabilities — 14 December 2026

This dated document maps the Studio scope at its reviewed checkpoints to actual
source, persistence, authorization, interfaces and regression evidence. It is a
historical source inventory, not a production release attestation, a current task
queue or a claim of GitHub parity. No provider mutation or repeated test execution
was performed to write this inventory.

> Freshness note (14 December 2026): the status labels and missing-feature rows may lag concurrent work. Current source, PR heads, checks and dated deployment observations may supersede them. At reconciliation, PRs [#206](https://github.com/Khayom1/Veyrost/pull/206) (canonical workspace), [#207](https://github.com/Khayom1/Veyrost/pull/207) (Account privacy ledger) and [#208](https://github.com/Khayom1/Veyrost/pull/208) (Studio organizations/teams) were open drafts; their presence is not proof of completion or deployment. The matrix is reference material, not a directive to repeat work or interrupt another contributor.

## Evidence and status definitions

| Status | Meaning |
| --- | --- |
| **Local implementation** | Functional browser/device behavior with local persistence and tests. It does not establish a shared authenticated backend. |
| **Source + isolated** | Backend and/or interface implementation with isolated regression evidence. The row states which parts exist; it does not imply every related interface or production gate is complete. |
| **Missing** | The required connected backend, authorization, persistence and interface were not found. A card, schema primitive, proposal or similarly named local feature does not establish completion. |
| **Live** | A behavior actually verified against the deployed service/provider. Source, a passing fixture and a deployed database schema alone are insufficient. |

The reviewed source checkpoints relevant to this inventory are:

| Scope | Reviewed local source | Remote candidate reference |
| --- | --- | --- |
| Canonical Git owner review, atomic protected-main merge and mobile title containment | `cc0104e5ec15ce72359472e0d63eeb331b5ecb4d` | [PR #198](https://github.com/Khayom1/Veyrost/pull/198) |
| Canonical repository rename, search and reversible archive | `2b43073fd8b5b12d921aa6e21d35bd935d529414` | [PR #201](https://github.com/Khayom1/Veyrost/pull/201), head `22e4581eb40d108deffd4839260e69b0b932b5bc` |
| Canonical offline Git bundle export | `1b210892e3439fa1b55b0bc15084807eedf1833d` | [PR #202](https://github.com/Khayom1/Veyrost/pull/202), head `6f0727a3b5f2adf81e7ee405f61d19f93a32abf8` |

These commit IDs identify reviewed source scope, not deployed versions. The
remote PR commits also include their integration bases. Consult
[PROJECT-STATUS.md](../PROJECT-STATUS.md) and the exact remote-head checks for
merge and release state. Historical statements in older acceptance documents,
including statements that native push is unavailable, must not override the
newer implementation and its verified boundaries.

### Live evidence boundary

Read-only Neon metadata inspected during this session showed PostgreSQL 17.12,
16 existing Studio tables with FORCE RLS, and 10 restricted Studio roles that
remained NOLOGIN. The canonical native Git schema was not installed in that
observation. This is database metadata evidence, not proof of an operating
authenticated Studio backend. Recheck it before a production action.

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
| **Canonical native Git** | `studio_git_private`, restricted PostgreSQL adapter, live owner/session/recent-MFA checks and actual Git bundles | Original Git object IDs, binary files and merge history. This includes the reviewed owner-review, lifecycle and offline-export increments. Production activation remains gated. |

The rich device IDE is not yet an editor for the canonical native Git namespace.
Its existing functions cannot be counted as completed canonical Git browser
workflows. There is no automatic conversion or synchronization among these
models.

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
| Public repositories; repository visibility | Owner-private access is enforced by the repository engines. Public GitHub import and public Pages artifacts are separate functions. | **Missing:** Studio public repositories, visibility transitions, public namespace/discovery and the associated access/moderation model. Public import or Pages publication does not change repository visibility. |
| Rename; archive | Snapshot backend has revision-bound rename; local workspace names are editable. Canonical lifecycle has persisted rename and reversible archive/unarchive, UI, SQL guards, approval invalidation and revision audit. See [native-git-lifecycle.sql](../studio/native-git-lifecycle.sql) and [native-git-lifecycle.mjs](../studio/native-git-lifecycle.mjs). | Not every snapshot lifecycle backend action is exposed by its separate UI. Canonical lifecycle still requires its deployment gates. |
| Search | Local library/name filtering, file-path search and literal project search exist. Snapshot backend has pinned content search. Canonical lifecycle adds owner-scoped normalized literal repository-name search and UI. | No public or organization-wide discovery index. Canonical repository content search/browser search is missing. |
| Import/export | Local JSON/ZIP/file import/export and complete local snapshot backups exist. Public GitHub files can be imported. Device and PostgreSQL snapshots export Git fast-import. Canonical export returns a revision-pinned original `.bundle`, with browser length/revision/SHA-256 checks and real offline clone acceptance. | No arbitrary canonical repository/bundle import, remote mirror-import service or automatic model conversion. Existing text snapshot exports do not preserve original Git provenance. |
| README rendering | Local Markdown preview renders a bounded safe subset: headings, paragraphs and fenced code as text. | No full GitHub-flavored README rendering or canonical repository README landing page. |
| File browsing | Local folder/file tree and raw source viewer exist. Snapshot backend has tree/file-range operations; its UI has file selection and text editing. | Canonical UI exposes refs, review comparisons, credentials and export, not a complete file-tree browser/editor. |
| File history | Snapshot backend implements owner/repository/commit-bound `file_history`. Device commit reviews expose changed files and selective historical-file recovery. | Dedicated per-file-history UI is not wired across the models. Canonical web file history is missing; ordinary Git clients can inspect preserved history. |
| Commit history | Device commit history/UI and cloud basic commit lists exist. Cloud backend also has bounded ancestry pagination. Canonical storage preserves and exports real history. | Canonical web log/history navigation is missing. The cloud UI does not expose every advanced history API. |
| Branch management | Device model supports create/checkout/rename/safe removal/protection and backups. Cloud backend supports create/rename/remove and pinned branch relation; its UI exposes create/select. Canonical branches can be created and fast-forwarded through ordinary push. | Canonical branch rename/delete and complete browser branch management are missing. Cloud backend/UI coverage is uneven. |
| Repository permissions | **Source + isolated:** owner-only SQL/RLS/session/MFA boundaries and two-user negative acceptance. | **Missing:** collaborator grants, repository role hierarchy, organization ownership and ownership transfer. |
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
| Protected main; branch protection | Canonical direct push to `main` is denied; the owner-review path is required to update it. Device protection can apply to local branches. Snapshot SQL protects `main`. | No configurable canonical branch-rule engine, required CI status checks or organization policy. |
| Pull requests; comparison; code review | Canonical requests persist exact source/target OID pins and expose bounded complete comparisons and review UI. Device proposals/diffs and cloud owner proposals/comparison APIs also exist. | None of these establishes multi-user review or shared collaboration. |
| Review approvals | Canonical approval is explicit **owner confirmation**, bound to the same live session, recent MFA and exact OIDs. It lasts up to five minutes and ends earlier on session/MFA expiry. | **Missing:** independent reviewers, multiple required approvals, reviewer assignment and review conversations. |
| Atomic merge | Canonical fast-forward and clean divergent two-parent merge use SQL locks/CAS. Bundle, refs, quota, revision audit and approval consumption commit together. Concurrent and final-check rollback acceptance passed. Cloud snapshot merge is fast-forward-only; device snapshots support explicit divergent resolution. | Device divergent resolution must not be attributed to the cloud snapshot backend. |
| Merge conflict handling | Device UI supports explicit source/target/delete/custom choices with bounded suggestions. Cloud backend has read-only three-way/resolution previews. Canonical rejects conflicts without mutation and requires local Git resolution followed by a new review. | No canonical browser conflict editor. Cloud resolution preview does not perform a divergent backend merge. |
| Tags; releases | Device snapshots have immutable local tags, tagged ZIPs, release manifests and checksum verification. Cloud snapshot backend has tag/release-package actions. | **Canonical Git tags are unsupported.** No public release distribution, release-asset hosting or complete cloud release UI. |
| Audit trail | Snapshot SQL records revision events. Canonical SQL records accepted Git/metadata revisions, bundle digest and refs; request state is persisted separately. | Not a complete immutable journal of every review, approval, comment and read. No independent-review event service exists. |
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
| Issues; labels | **Local implementation:** open/closed issues, descriptions, bounded labels, append-only local comments, commit/PR links and search. `nativeIssue*` and `nativeApply` in `ide-worker.mjs` persist this in IndexedDB and validate it in backups. | No cloud/shared issue service or canonical-Git issue integration. Local comments are not shared discussion or chat. |
| Organizations; teams; members; invitations; role-based permissions; repository collaborators | No connected Studio ownership/membership schema, authorization model, endpoints and matching management UI were found. Provider organization selectors are unrelated. | **Missing source implementation.** These require shared membership, authorization, persistence and interfaces. |
| Developer profiles | No Studio public developer profile/graph service was found. Account identity is not a public developer profile. | **Missing source implementation.** |
| Milestones; projects/boards | Local coding project records exist, not shared project-management boards or milestone models. | **Missing shared milestone/board implementation.** |
| Discussions; notifications; chat | No corresponding Studio backend, persistence and user interface were found. Accessibility status messages and webhook receipts are not a product notification center. | **Missing source implementation**, including delivery, moderation and retention decisions. |

The implemented local issue boundary is covered by
[studio-native-issue-details.test.mjs](../tests/studio-native-issue-details.test.mjs).
It must not be presented as multi-user collaboration.

## 4. Studio development tools

| Requested capability | Implemented scope and evidence | Boundary |
| --- | --- | --- |
| Code editor; file tree; search and replace | Functional textarea editor with overlay highlighting, folder/file navigation, line navigation, duplicate/rename/remove, current-file/project-wide literal replacement, Undo/Redo and bounded storage. | No semantic language server or hosted IDE runtime. It is not connected to canonical native repositories. |
| Syntax highlighting | Bounded token highlighting for JS/TS/JSX, JSON, CSS, HTML, Python, SQL and Markdown; source-preservation, accessibility and IME fallback checks exist. | Heuristic highlighting, not semantic diagnostics or IntelliSense. |
| Autosave | Guest edits automatically save a bounded session draft to sessionStorage when allowed. Device IndexedDB and cloud saves are explicit. | Not durable cloud autosave. Authenticated private source is not automatically persisted to guest session drafts. |
| Diff viewer; commit editor; Git workflow | Local snapshot diffs, commit messages, branches, proposals and explicit merge workflows exist. Separate cloud UI edits/commits text snapshots. Canonical UI supports temporary Git credentials, owner review and export. | No unified canonical working-copy editor, staging area or canonical commit composer. |
| Markdown preview | Safe local headings/paragraphs/fenced-code subset. HTML preview sanitizes content without executing customer scripts. | No full customer application runtime, terminal, Node/Python execution or debugger. |
| Error handling | Bounded errors, capacity checks, revision/account guards and stale asynchronous-result rejection exist in the implemented flows. | Not evidence that all future provider/runtime failure modes are handled. |
| Responsive interface; keyboard accessibility | Keyboard controls, focus handling, responsive layouts and browser/Node tests exist. Canonical mobile title overflow was fixed and verified. | No complete WCAG audit, all-browser/device certification or production-load acceptance. |
| Tajik; Russian; English | Rich local IDE, snapshot repository UI and canonical lifecycle/review/export controls contain these locales. | Some separate provider interfaces remain predominantly English. Do not claim complete localization of every integration. |

Evidence paths:
[editor history](../tests/studio-editor-history.test.mjs),
[local tools/highlighting/Markdown](../tests/studio-local-tools.test.mjs),
[file navigation](../tests/studio-file-navigation.test.mjs),
[search](../tests/studio-search-regression.test.mjs),
[workspace UI](../tests/studio-workspace-ui.test.mjs),
[responsive accessibility](../tests/studio-responsive-accessibility.test.mjs),
[accessibility CSS](../studio/accessibility-css.mjs),
[local browser tools](../scripts/studio-local-tools-smoke.mjs), and
[canonical browser acceptance](../scripts/studio-native-git-browser.mjs).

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

Missing source work includes shared organizations/memberships, collaborators,
shared issues, profiles, milestones/boards, discussions, notification/chat
delivery, canonical browser editing/history/tags, public repository visibility,
repository deletion/retention, custom-domain workflows and provider dispatch.
These are further engineering tasks. This session already has code execution,
Git, PostgreSQL, build and browser-automation tools; the gaps must not be called
mandatory Codex work merely because they require substantial implementation.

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
not establish GitHub parity, full shared collaboration or a production-ready
unified Studio platform. Report each completed increment within its actual
model and tested boundary, and record live activation separately.
