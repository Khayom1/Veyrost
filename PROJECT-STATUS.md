# VEYROST company status

Engineering evidence snapshot, **14 December 2026**, verified against main `35eaf9cf1a29bc689fd1f9c883e9c66b0b1a0ae3` (merged [PR #205](https://github.com/Khayom1/Veyrost/pull/205)); PR204 previously merged at `85a3c83b04a410abb11c59052b91ec45a7c2c4e2`. This file may lag concurrent engineering and deployments. Current source, exact PR heads, checks and dated provider observations can establish newer facts. It is informational, not a work assignment, a live readiness score or production authorization.

## Approved architecture

- VEYROST is the company; https://veyrost.com is exclusively its corporate website.
- https://account.veyrost.com is the designated single identity service for registration, sign-in, recovery, security and account management. It is still a guarded transition to the existing corporate account, not an independently activated identity service.
- https://studio.veyrost.com is an independent developer product. Every product needs its own runtime, sessions, authorization and data boundary, with Account supplying identity.
- Future products use separate approved subdomains. Customer hosting needs a separately verified namespace isolated from the company and Account cookies. Special company subdomains require owner approval.
- Preserve existing identities and order history. New custom-order intake remains paused. Use free resources only. Retired mission structures and imaginary agent roles are not current architecture.

## Source delivered during this engineering session

### Individually merged checkpoints

| PR | Merged commit | Change and exact-head evidence |
| --- | --- | --- |
| [#193](https://github.com/Khayom1/Veyrost/pull/193) | `496d9347af184504a943ee144980dbc7f1dd5cb1` | Reviewed all five files; all six workflows passed on `3952b784d91c6427ea1af5a396cb6a17afa5702f`. Restore refuses contaminated targets and incomplete encrypted streams. Existing rows-access-v2 archives remain compatible. |
| [#194](https://github.com/Khayom1/Veyrost/pull/194) | `9ad818f63ea9f7841d3924ae51a1d7a5dc3139a7` | All seven workflows passed on `27fbbac07d7c7a1f9e4e34329098368024d36109`. Restricted and native PostgreSQL adapters verify the actual client TLS socket, certificate, hostname and protocol before queries and on checkout. A compute-side pg_stat_ssl value alone is not the client-to-proxy TLS boundary. |
| [#195](https://github.com/Khayom1/Veyrost/pull/195) | `0462376e4175be04044a2b43652cc98b18a8d1ea` | All five workflows passed on `100af7de012d4aa561a1f71963b4d3015f85ccea`. Protected HTML GET/HEAD obtains a complete valid document and matching CSP; partial/conditional/invalid provider responses fail closed. Useful source from old PR147 was ported narrowly. |
| [#197](https://github.com/Khayom1/Veyrost/pull/197) | `2d72a50fe237726baea642f1c64f788f14c0f647` | All six workflows passed on `279e30d1d515748eab5411d1c590bb972e3aa76e`. The Edge proxy requires a current verified first-party Auth session and current MFA before provider credentials. Selective Auth rollback retains the guarded proxy; maintenance hold is executable. |
| [#198](https://github.com/Khayom1/Veyrost/pull/198) | `e90ce47d139049d398f76116f1d96873dbd2b1a9` | All six workflows passed on `7f4d0d547b10b4316c84851251c7c3069b66d017`. Canonical Git has pinned owner review, short session-bound approval, atomic protected-main merge, conflict/stale/revoked-session denial and shared bounded process admission. Mobile heading overflow and fair cancellation were fixed without weakening assertions. |

### Independently reviewed components merged through PR204

| PR | Scope | Established component evidence |
| --- | --- | --- |
| [#196](https://github.com/Khayom1/Veyrost/pull/196) | Compatible private recovery environment and metadata tools | Source review and all six workflows passed on `85bf6d2d87be67e782ee612371d138a4ea7ffc54`. [Real Docker recovery](https://github.com/Khayom1/Veyrost/actions/runs/49212587666) built PostgreSQL17.12 and Vault0.3.2, verified containment, recreated roles on a fresh target, restored encrypted synthetic data, and passed corruption/access-boundary regressions. |
| [#199](https://github.com/Khayom1/Veyrost/pull/199) | Accurate corporate Studio availability in English, Russian and Tajik | Five workflows passed on `e8392959e16ef1e231150c608c11b968be9c2542`. No public production availability is invented for private execution, native Git, hosting, AI or Marketplace. |
| [#200](https://github.com/Khayom1/Veyrost/pull/200) | Fail-closed current-browser logout | Five workflows passed on `540bc75d8d36e9d93083109f9c39aea6bac276e2`. Local access and refresh stop before remote logout; pending revocation remains retryable. Real workerd/SQLite and both refresh/logout orderings passed. A provider outage is not reported as completed upstream revocation. |
| [#201](https://github.com/Khayom1/Veyrost/pull/201) | Canonical repository rename, literal owner search and reversible archive | Six workflows passed on `22e4581eb40d108deffd4839260e69b0b932b5bc`. [Native acceptance](https://github.com/Khayom1/Veyrost/actions/runs/49213728311) verified durable SQL read-only archive enforcement, concurrent edits, live-session rollback, approval/grant invalidation, stable IDs/OIDs and actual browser controls. |
| [#202](https://github.com/Khayom1/Veyrost/pull/202) | Verified offline native Git bundle download | All six workflows passed on `6f0727a3b5f2adf81e7ee405f61d19f93a32abf8`. [Native acceptance](https://github.com/Khayom1/Veyrost/actions/runs/49213940483) cloned the exported archived repository offline and verified original OIDs, raw commits, binary files, merge parents and strict fsck. Settings, permissions and review records are outside bundle coverage. |
| [#203](https://github.com/Khayom1/Veyrost/pull/203) | One-shot synthetic Linux Node/Git/PostgreSQL image and provider runbook | [Real image acceptance](https://github.com/Khayom1/Veyrost/actions/runs/49214891471) passed on `ce424ee133b0ef095b0f8f45d3881c14b28990ea`: official checksum-verified Node 22.23.5, PostgreSQL 17.12, real TLS/SCRAM/native Git, review and isolation regressions, and rejected root/external-provider configuration. Network, CPU/RAM/swap/process/tmpfs and five-minute limits were active. Other required checks and combined-head acceptance remain merge gates. This does not provision a production host. |

Integration [PR204](https://github.com/Khayom1/Veyrost/pull/204) retained component ancestry and passed all eight workflows on exact head `77687076d07d9d07b879864aa5dd3350477e8716` before its normal protected merge. GitHub then confirmed PR196 and PR199–203 merged at `85a3c83b04a410abb11c59052b91ec45a7c2c4e2`. Independent review confirmed every implementation blob matches its reviewed component and the runtime import graph has 21 modules with no missing dependency. Main protection, required reviews/threads and exact-head checks stayed enabled. No force push or production deployment occurred.

The combined [site workflow](https://github.com/Khayom1/Veyrost/actions/runs/49215260065) passed 1,362 Node tests with zero failures; one history-object case was skipped in its shallow checkout, and the separate full-history credential workflow passed. The real responsive audit passed 60 pages across 15 viewports, or 900 checks. Actual recovery, native Git, runtime Docker and disposable Auth workflows also passed on that same head. The new runtime package lock was separately checked against the npm advisory service: 14 dependencies, zero reported vulnerabilities. That result does not cover all operating-system packages or establish future vulnerability status.

### Follow-up: other-device logout under provider failure

Final source review found that sign-out of other sessions still called Auth before closing local devices. A provider 503 therefore left those other local access/refresh sessions usable. The follow-up fixes this with serialized per-device owner checks, local pending revocation and removal of refresh tokens before the remote call. Every selected device is attempted even if another store fails; the current actor is reloaded; successful cleanup only removes the prepared snapshot. Unrelated owners and a concurrent new login remain intact. HTTP 429/503 remains failure, with retry state retained.

Ten new regressions and all 52 related tests passed locally. Actual workerd/SQLite candidate, fallback and rollback acceptance passed from an immutable candidate bundle. Independent four-file source review passed. [PR #205](https://github.com/Khayom1/Veyrost/pull/205) subsequently passed all five exact-head workflows on `5e8bb53ff558b3112b195c7c6f29a438032102a6`, received independent final review and merged normally at `35eaf9cf1a29bc689fd1f9c883e9c66b0b1a0ae3` on 14 December 2026, 05:05:10 UTC. Both main push workflows reported success. This is not a production session revocation or a claim that independently hosted product JWTs were invalidated.

## Private recovery: prepared and rehearsed; owner archive still blocked

The owner reports successful local SHA-256 checks for account.dump.age and coverage.age and a matching protected recovery key. Treat this as owner-reported local evidence. No archive, key, password, customer rows or private archive digest was requested, read or copied into development/CI. Do not repeat the backup solely because the restore remains outstanding.

The [recovery procedure](docs/ACCOUNT-RETENTION-PROPOSAL.md) now provides a concrete local Linux/Docker operator. It builds before mounting private inputs, records an immutable image ID and source SHA, then runs with no network, no published port, no capabilities, no privilege escalation, a read-only root and inputs, bounded resources and temporary memory-backed storage. PostgreSQL listens only on a private socket. Provider roles stay NOLOGIN; preloads, replication, archiving and jobs are disabled. Event triggers are off even for ALWAYS/REPLICA/login hooks, and restored triggers are disabled after comparison.

Safe read-only metadata established PostgreSQL17.12, five extension versions,16 roles,25 memberships,13 schema owners,71 schema grants,97 non-extension function definition hashes,262 function grants,288 default grants and six event triggers. No passwords, function bodies or customer records are included. The private metadata export is not committed to this public repository and must be reconciled with the archive's snapshot time.

The synthetic image test uses actual extension binaries and a fresh target cluster, exercises the same role generator as private restore, and verifies UUIDs, MFA markers, ownership, RLS/FORCE RLS, grants, row/access fingerprints and damaged/truncated archive rejection. The existing archive format and Termux operator pin are unchanged. Test-only version shims were corrected to work with noexec temporary storage; all mismatch assertions remain.

**Real private restore remains BLOCKED.** The owner's device is not remotely controlled here, and no approved private Linux/Docker restore host was established. PRoot and a cluster name are not isolation evidence. The prepared final command needs the owner's existing encrypted archive, protected identity and independently retained manifest pin only on that trusted private host.

A successful logical restore still does not prove provider credentials, usable password/MFA secrets or erased-record suppression. Empty restored Vault is required because its external root key is not contained in the logical dump. Extension ownership is explicitly handled as a logical-dump limitation; no pg_catalog rewrite disguises it. Apply the separate suppression/hold/rollback gate, including a complete independently verified zero-case inventory when applicable. No production activation follows automatically.

## Read-only production observations

Final Supabase metadata/catalog read: **14 December 2026, 09:43:59–09:44:21 Asia/Dushanbe**.

| Surface | Observed state | Release consequence |
| --- | --- | --- |
| Supabase | ACTIVE_HEALTHY; PostgreSQL17.12, provider build17.12.0.002; Storage0 buckets/0 objects; OAuth product clients0 | No real data migration, first product client or new order intake was activated. |
| Additional SSO boundary | Catalog preflight false for direct_session_function, direct_session_hook and rls_guard_coverage;10 checked/10 unguarded | Existing ordinary ownership RLS is not being called absent. Install the additional first-party/OAuth boundary only after verified recovery and release gates. |
| Hosted veyrost-auth | ACTIVE version4; verify_jwt=false; import_map=false | Reviewed source remains a deployment candidate. Earlier stable export matched only1/6 candidate files. |
| Hosted veyrost-proxy | ACTIVE version4; verify_jwt=true; import_map=false | Reviewed source includes a new direct-session helper. Stable deployed export matched only1/6 current candidate files. Source parity is not satisfied. |
| Auth settings/secret names | Dashboard session expired; connector lacks the required safe configuration/name-only operation | Email confirmation, OTP settings, CAPTCHA enforcement, JWT/refresh/session settings, OAuth-server configuration and Edge secret names are not reported as live-verified. |
| Supabase Free | Current organization plan is Free; both active-project slots are occupied | Native leaked-password protection is unavailable on Free. Application HIBP screening is supplementary and does not cover direct Auth password-update APIs. No paid setting or equivalent free hook is invented. |
| Neon | PostgreSQL17.12;16 existing RLS/FORCE RLS tables;10 reviewed roles remain NOLOGIN | Native Git's original four tables and new fifth review table are source migrations; none were applied to the live database in this session. |
| Cloudflare | Corporate traffic on approved version95; Studio preview on version28 without private backend bindings; Account remains a redirect transition | Main-only Workers Builds is upload-only. Workers.dev/previews are disabled for the reviewed Workers. No production route or DNS change occurred. |
| TLS | Active zone; strict TLS, minimum TLS1.2 and HTTPS redirect; reviewed certificates active | Existing configuration was read, not altered. Executor-origin403 responses do not establish a public outage. |

Live browser observations at **14 December 2026, 09:58:18 Asia/Dushanbe**: the corporate homepage and products page loaded normally, the signed-out account page became usable after its connection initialization, and account.veyrost.com redirected to veyrost.com/account#account. Studio loaded its Tajik guest/device interface and stated the Account/MFA cloud requirement. No sign-in, form submission or account mutation was performed. Corporate products still used the older availability wording, confirming PR199 had not been deployed; new custom-order intake remained visibly postponed. This establishes observed public page behavior, not private backend acceptance or live authentication success.

Neon free caps were read; actual total Supabase usage and Cloudflare billing/complete Worker quota headroom remain unverified. Cloudflare Containers explicitly required a paid Workers plan. No paid plan was activated.

## Native runtime and zero-cost provider result

The [synthetic runtime runbook](hosting/studio-synthetic-runtime/README.md) packages the existing real Git/PostgreSQL acceptance and documents exact supported provider operations. It is a compatibility probe with synthetic data; it is not a customer backend or private restore host.

- Railway reported a trial,5 dollars of unused credits and zero usage/bill, with its hard compute limit unset. Automatic approval review rejected creation of a separate private project because cost-control/reversibility evidence was insufficient. Nothing was created; no indirect retry bypassed that rejection. A post-attempt read confirmed the original project inventory, credits and zero bill unchanged. Trial credit is not sustainable free production.
- Netlify's connected Free team had zero projects. Current Server support is real and must not be dismissed as an ephemeral Function, but private visibility required an unavailable signed-in Dashboard session and native Git/process controls remain unverified. No project was created.
- Render Free did not provide the required private service boundary; current safe billing metadata did not establish all overage controls. Existing services were untouched.

Additional paid services, subscriptions, provider resources and production mutations from this session: **none**. No new background automation was created.

## Studio capability boundary

The dated [capability matrix](docs/STUDIO-CAPABILITIES-20261214.md) describes an earlier source inventory. The following gaps refer to the verified merged-main snapshot, not all current branches or a task queue. At the read-only reconciliation, [#206](https://github.com/Khayom1/Veyrost/pull/206) (canonical workspace), [#207](https://github.com/Khayom1/Veyrost/pull/207) (privacy request ledger) and [#208](https://github.com/Khayom1/Veyrost/pull/208) (organizations/teams/invitations) were open drafts. Their scope and checks may evolve; this observation does not establish completion, integration or live availability. Device IndexedDB snapshots, owner-private PostgreSQL text snapshots and canonical Git bundles are separate implementations. The rich local editor is not a canonical Git working-copy editor, and local issue/comments/tags are not shared collaboration.

Canonical Git now has real private create/list/clone/fetch/push, original objects/binary/merge history, protected-main owner review, atomic merge, conflict refusal, rename/search/archive and verified bundle export. Its process, pack, storage, timeout and concurrency controls are exercised in isolated acceptance. Production remains inactive.

Missing source work includes public repository visibility, organizations/teams/invitations/collaborators, independent reviewers and conversations, shared issue/project/discussion/chat services, canonical web file/history/editing/staging/tag workflows, safe repository deletion/retention, custom-domain lifecycle and complete customer Neon/Cloudflare/credential-dispatch integrations. Existing Pages, GitHub/Supabase OAuth and MCP candidates have distinct source evidence and external release gates. They are not completed live services. These are further ordinary engineering tasks; this environment already supports code, terminal, browser and database tests, so they are not inherently Codex-only.

Account also retains explicit source limitations: its profile export has three permitted fields, and its deletion control opens support rather than creating a persisted self-service erasure request. A private request ledger, full processor/product erasure orchestration and a reviewed lost-factor recovery path are not completed. The existing operator erasure gates and successful deletion of synthetic fixtures do not establish those user-facing services. These are not misclassified as unavailable terminal tooling; eventual erasure additionally needs approved retention/hold rules and real recovery evidence.

## GitHub reconciliation and next gates

The [open-PR reconciliation](docs/OPEN-PR-RECONCILIATION-20261214.md) compares79 pre-session PRs against recorded main0462376e. PR175's three files are exactly incorporated; selected old security fixes have stronger successors. PR147's still-useful protected-document defect was ported into195. No stale PR was blindly merged or closed. The review does not claim complete semantic analysis of every historical file.

Before production require independent private recovery, suppression and rollback evidence; safe Auth/provider settings; the additional ten-relation boundary; deployed Edge parity; approved private product runtimes; restricted logins/bindings; actual quota headroom; first-client SSO preflight; and explicit release authorization. Preserve existing access and paused intake. [Account release](hosting/ACCOUNT-RELEASE.md), [SSO activation](docs/ACCOUNT-SSO-ACTIVATION.md), [portal release](hosting/PORTAL-MIGRATION.md), [Workers Builds](hosting/WORKERS-BUILDS.md) and [rollback](docs/ROLLBACK.md) remain applicable.

Dashboard session restoration and owner-held private recovery are access/custody gates, not proof that an entire task must move to Work or Codex. JARVIS can review exact-head CI and necessary expiry/availability evidence; no repetitive monitoring automation was added.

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

## Documentation authority

Use [AGENTS.md](AGENTS.md), [corporate reference](docs/CORPORATE-REFERENCE.md), the current capability/reconciliation records and applicable runbooks. The older [status record](https://github.com/Khayom1/Veyrost/blob/a0773fd98a8823098936afc2ff73c5a737c27b53/PROJECT-STATUS.md) retains historical evidence. Historical simulation metrics are regression fixtures, not company readiness, active agent assignments or release authorization. Experimental AURA/Matter/3D documentation does not establish physical-device or production performance acceptance.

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
