# VEYROST company status

Decision record reviewed against main `cd087bee651786c6fcf707c14a19e2d08561e65a`. Recheck the current head, PR state, exact-head checks and live evidence before acting. Source integration and isolated verification do not authorize production.

## Approved architecture

- VEYROST is the company. https://veyrost.com is its corporate website.
- https://account.veyrost.com is the designated identity service for registration, sign-in, security, recovery and personal data. The hostname was last recorded as a transitional entry to the existing corporate account, not an independently activated identity service. Preserve existing access and order history.
- Each product runs on a separate subdomain with its own release and data boundary. New custom orders remain paused. Keep this repository public and use free resources only.

## Account recovery and Studio checkpoint

- [#189](https://github.com/Khayom1/Veyrost/pull/189) merged the independently reviewed Edge revocation and immutable-release safeguards at `dcf4969e4fcdbdc01bc71bea9cf8394a6af1e3b9`. All six candidate checks passed on `3ca1f1c2459a0055bc5854af010b9534eee06b42`. [The rollback rehearsal](https://github.com/Khayom1/Veyrost/actions/runs/49186977388) switched that exact candidate to `1639f807f1ac72a527b08be6b40b1f93c19ed140` using disposable local Auth and a local JWT-verifying ingress. It is not hosted rollback evidence or permission to deploy.
- [#190](https://github.com/Khayom1/Veyrost/pull/190) merged at `308290b60ad6e00b085d8aecd9a7701b3650c90d` after all six candidate checks passed. The recovery operator now requires matching `pg_dump`, `pg_restore`, `psql` and server major versions. [Disposable recovery](https://github.com/Khayom1/Veyrost/actions/runs/49193883759) verified encrypted restore, UUIDs, MFA, ownership, policies, forced RLS and grants, including refusal of incompatible clients and targets. The Android preflight checks the reviewed PostgreSQL 17 toolchain before any recovery key or token prompt. The [existing runbook](docs/ACCOUNT-RETENTION-PROPOSAL.md) includes a Debian 13 client environment for Android when native Termux packages provide a newer major. Private production backup and restore remain **BLOCKED on owner-side execution and isolated recovery evidence**; no hosted archive was read or copied into development or CI.
- [#191](https://github.com/Khayom1/Veyrost/pull/191) merged at `cd087bee651786c6fcf707c14a19e2d08561e65a` after all five candidate checks passed on `b4b1a012752e8a3494b97c8935e1a8c71b7b42f5`. The Edge parity checker now requires the authenticated runtime entrypoint to select the reviewed `index.ts` in the same exported bundle. Matching file bytes alone cannot satisfy this gate.
- [#185](https://github.com/Khayom1/Veyrost/pull/185) reconciled the documentation at `a90124e9c7d11e1e39af2c438afc749ec9040297`. Historical source metrics remain regression fixtures.
- [#186](https://github.com/Khayom1/Veyrost/pull/186) added encrypted access-policy verification at `fecd7f4d9cb91395eefef7e24ee3c07f4189e5f7`. [Disposable recovery](https://github.com/Khayom1/Veyrost/actions/runs/49151535173) passed. Keep the original operator for prior archives. Run the [private recovery procedure](docs/ACCOUNT-RETENTION-PROPOSAL.md) before changes to live identity or routing.
- [#187](https://github.com/Khayom1/Veyrost/pull/187) added the restricted Studio PostgreSQL adapter at `e89dd1a0689edb3d0252ea347f145ba1a33e6b02`. [TLS and role acceptance](https://github.com/Khayom1/Veyrost/actions/runs/49152145325) passed. The two new roles in the dedicated development database remain locked. No serving password or customer enrollment was provisioned.
- [Review submissions](studio/GIT-REVIEW-PUSH.md) use a dedicated helper and one-use permission for an existing review branch. Keep the public Git writer off. The existing snapshot HTTPS clone service remains read-only; the separate native Git implementation below does not activate a serving route.
- Public verification observed the corporate home page and the Studio preview. Account still redirected to the corporate account page. Require independently verified private recovery, direct-session protections, deployed Edge parity, private bindings and rollback before the first product client. Keep new order intake paused.

### Private recovery preparation — 14 December 2026

- The owner reports that the encrypted production archive and coverage file exist, their local SHA-256 checks passed, and the protected key opened the matching encrypted coverage receipt. This is operator-reported local evidence, not independent restore verification. No archive, key, credential or private digest is recorded here. Off-device custody and a successful isolated restore remain unverified.
- The recovery target must have matching PostgreSQL clients, compatible extension binaries and privately reviewed role setup. The new catalog preflight rejects observable residual objects, unsafe listeners and active replication before unlocking the archive or executing restored SQL. It does not establish host-level isolation; that remains a separate private operator requirement. Production stays gated.

### Read-only production checkpoint — 14 December 2026

- Supabase Storage contained zero buckets and zero objects; no OAuth product client was registered. The existing SSO preflight failed for `direct_session_function`, `direct_session_hook` and `rls_guard_coverage`: all ten expected relations lack the additional first-party session guard. This does not mean ordinary ownership RLS is absent. Do not register the first product client until the catalog gate passes.
- Both hosted Edge functions remained active at version 4 with the expected gateway JWT flags. Auth matched only 1/6 reviewed source files and Proxy only 1/5; active versions were stable across the read-only source comparison. Hosted source parity is **not satisfied**. Keep backup, restore, security review, reviewed rollback and owner release approval as prerequisites to replacement.
- The existing Neon development database retained sixteen RLS/FORCE RLS tables and locked backend roles. Its configured free compute, storage and transfer caps were read. Supabase monthly usage and Cloudflare account billing/complete Worker quota headroom remain unverified; free-plan metadata alone is not a completed quota check.
- Account still redirected to the corporate account page. Studio was served by the preview Worker without private backend bindings. Workers Builds remained main-only and upload-only, with public previews disabled. Source merge did not authorize or activate an independent Account or Studio service.

### Native Git source increment — isolated verification only

- [Native Git](studio/NATIVE-GIT.md) adds a separate private, owner-only repository namespace with ordinary smart HTTPS clone, fetch and single-branch push. Original object IDs, raw commits, merge parents and binary files are retained in PostgreSQL bundles. It does not convert existing UUID snapshot history or introduce a second writer for that history.
- The new four-table schema and restricted roles are source files only; they were not applied to Neon or Supabase. Both HTTP factories remain disabled by default, and current serving Workers do not import them. No production Node/Git host, route, database password or product client was provisioned.
- Isolated acceptance uses two fixture subjects, real TLS Git clients and a disposable PostgreSQL 17 TLS/SCRAM cluster. It verified canonical history, owner isolation, concurrent revision conflicts, revocation, durable restart, rollback on a failed final session check, shrinking quota accounting and privilege drift. The combined local Node suite passed 1,341/1,341 checks. Exact candidate CI, including the new browser acceptance, remains the merge gate.
- Read and write grants require a live AAL2 session with recent MFA. Write grants are single use and bind the repository, branch and revision. Pack inflation, object size, history, database storage, input deadlines and native processes have explicit limits. Direct pushes to `main`, force pushes and ref deletion are denied.
- This increment does not complete public repositories, team access, protected-main review/merge, LFS, SSH or customer hosting. Private recovery, provider configuration, actual quota headroom and a separately reviewed isolated execution host remain necessary before activation.

## Earlier source milestones

| PR | Merged commit | Scope |
| --- | --- | --- |
| [#173](https://github.com/Khayom1/Veyrost/pull/173) | `1cdd46869cec8e87e088ae720808f3ea4dea5fa0` | Account and Edge reconciliation, privacy lifecycle |
| [#174](https://github.com/Khayom1/Veyrost/pull/174) | `7fda543449786dc696b1a6ebfa7f34e11e446fae` | Corporate governance, draft legal documents, rights review |
| [#176](https://github.com/Khayom1/Veyrost/pull/176) | `f338aed105f55dfccaca2887bddfe70062006f0b` | Studio private repository, HTTPS Git read, static Pages and CI |
| [#177](https://github.com/Khayom1/Veyrost/pull/177) | `027285de6e64538a2e44dffc8ff08df76f716caa` | First-client SSO catalog prerequisite |
| [#178](https://github.com/Khayom1/Veyrost/pull/178) | `0cbac59c803150822e5408f01c32191a9927cad8` | Standalone Studio PostgreSQL development foundation |
| [#179](https://github.com/Khayom1/Veyrost/pull/179) | `f92c0da464269020d27705555c2c077cf78f9a6e` | Account/Studio consent and MFA |
| [#180](https://github.com/Khayom1/Veyrost/pull/180) | `90fe03990c4d09a02f4f127ff2025a1c261f3811` | Encrypted PostgreSQL backup and isolated recovery procedure |
| [#181](https://github.com/Khayom1/Veyrost/pull/181) | `e0a3b3033d371eac0c34b9327f77f140d03a5012` | First SSO installation gate and signed Storage isolation |
| [#182](https://github.com/Khayom1/Veyrost/pull/182) | `b0824b12471cc71502841cb48d010b46b77397ba` | Restored row-content verification |
| [#183](https://github.com/Khayom1/Veyrost/pull/183) | `d68e2579dcaf77c40696c9e340dda77fe6ec5817` | Private Android backup with temporary reader |
| [#184](https://github.com/Khayom1/Veyrost/pull/184) | `a0773fd98a8823098936afc2ff73c5a737c27b53` | Credential-free Termux preflight and native age key compatibility |

GitHub reported all listed PRs merged at the reviewed baseline. These are source milestones, not production attestations. Do not continue work in the merged drafts or replay their predecessor branches wholesale.

## Verified scope and remaining gates

- Historical isolated Account and Studio acceptance covered synthetic email confirmation, MFA, OIDC, one-use callbacks, separate product grants, restricted PostgreSQL, two-owner denial, repository commits, read-only Git and rollback. See [prior evidence](https://github.com/Khayom1/Veyrost/blob/a0773fd98a8823098936afc2ff73c5a737c27b53/PROJECT-STATUS.md) and [Studio acceptance](studio/ACCEPTANCE.md). No independent live Account or Studio backend activation is established here.
- Encrypted backup and restore procedures have disposable-fixture evidence, not verified production backup/recovery. Before independent activation require protected recovery evidence, complete suppression inventory, applicable Storage coverage, and retained-owner verification. See [retention and recovery proposal](docs/ACCOUNT-RETENTION-PROPOSAL.md) and [rollback](docs/ROLLBACK.md). Never disclose credentials, keys, backup bytes or customer records.
- Hosted Supabase Free native breached-password protection remains a documented limitation. Supplementary screening is not direct Auth API enforcement. Do not claim otherwise or migrate Auth without explicit approval. See [data lifecycle](docs/ACCOUNT-DATA-LIFECYCLE.md).
- Require deployed Edge source parity, gateway JWT behavior, verified provider settings, isolated product backends, private bindings, restricted logins, actual quota headroom, and [first-client SSO procedure](docs/ACCOUNT-SSO-ACTIVATION.md). Existing identity access, corporate redirect and paused intake remain protected.
- Privacy, retention, deletion, licensing and release proposals require applicable owner/legal review. Do not treat draft policy or an isolated processor adapter as a live commitment or proof of global erasure.
- Production release, DNS, TLS routing, provider writes, spending and destructive changes require separate authorization. Follow [Account release](hosting/ACCOUNT-RELEASE.md), [product integration](docs/PRODUCT-FOUNDATION.md), [portal release](hosting/PORTAL-MIGRATION.md) and [Workers Builds](hosting/WORKERS-BUILDS.md).
- For any source change, use a separate reviewed PR, exact-head CI, applicable isolated tests and independently verified rollback. Do not reopen order intake. Recheck deployment settings and runtime before each release decision.

## Documentation authority and historical evidence

Read [repository instructions](AGENTS.md), [corporate reference](docs/CORPORATE-REFERENCE.md) and applicable runbooks. The [complete prior status record](https://github.com/Khayom1/Veyrost/blob/a0773fd98a8823098936afc2ff73c5a737c27b53/PROJECT-STATUS.md) retains exact historical checks, counts, source comparisons and former work handoffs. Historical metrics are not company readiness or new work assignments. Old agent reports and retired architecture must not be restored. [PR triage](docs/CORPORATE-PR-REVIEW.md) is a fixed historical matrix; independently reconcile outstanding code and tests before closure. Studio comparison trackers are historical engineering fixtures, not current roadmap authority.

The AURA, Matter and 3D simulation documentation describes experimental source behavior. Physical-device, cross-browser and performance acceptance remain separate from source tests.

## Historical source evidence for regression tests

The following inventory is retained for regression checks only. Its retired automation entries confer no assignments or release requirements. Its totals do not measure company readiness.

Implemented source criteria: 121 / 127

| Evidence group | Implemented | Total | Pending | Failed |
|---|---:|---:|---:|---:|
| 3D Service Simulation | 16 | 16 | 0 | 0 |
| Spatial Lab same-scene service integration | 11 | 11 | 0 | 0 |
| Same-scene Spatial Lab Service Crew | 7 | 8 | 1 | 0 |
| Dialogue and spatial audio | 5 | 5 | 0 | 0 |

The simulation still needs physical Android, tablet and desktop acceptance.

The 3D Service Simulation includes HRTF spatial audio and the localized English, Russian and Tajik (tg) dialogue timeline. The Spatial Lab same-scene integration mounts the existing service scene directly into the Spatial Lab's current Three.js scene graph and WebGL renderer. The optional versioned same-origin message bridge remains available for other hosts. The bridge is not rendered through an iframe.
