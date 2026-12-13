# VEYROST Studio — 68-criterion parity tracker

> Fixed historical Studio comparison / regression fixture. Retained because existing tests and engineering evidence depend on this inventory. It is not a live readiness score, current task queue, pricing attestation or release authorization. Consult [Studio acceptance](studio/ACCEPTANCE.md) and [company status](PROJECT-STATUS.md) for current release gates. Do not restore historical branches based on this record.

Cycle 008 · 2026-12-10 UTC. VERIFIED denotes scoped acceptance; not broad GitHub parity or production. Six local workflows accepted; two original criteria upgraded.

## Evidence references
- **C:** [Core candidate #127](https://github.com/Khayom1/Veyrost/pull/127), head `cef3434322e60970bbec4262425993a045232aa0`, [site validation 48480108769](https://github.com/Khayom1/Veyrost/actions/runs/48480108769), complete suite + Studio browser step success. Relevant tests: native repository, tags, Git export, file recovery, three-way review, editor navigation, line review; mock account only.
- **L:** [Cloud candidate #132](https://github.com/Khayom1/Veyrost/pull/132), head `a5bf5c515904746efff622400f40ac74a6434260`, [site validation 48487122723](https://github.com/Khayom1/Veyrost/actions/runs/48487122723), full suite and mobile/desktop mock cloud browser coverage successful.
- **F:** [Integration candidate #134](https://github.com/Khayom1/Veyrost/pull/134), fork source `0f9c3562ad84c6be885aa9d73ab650a4bdd7dc04`, tests `187b02e4ce9dcc44abab7cde27c0153787fabe4a`, browser `3a9b69607f43f1f6ffc220eda730df803d25c114`; synthetic isolated checks passed; full unit and Studio browser steps succeeded at fork head before overall run cancellation; current integrated exact-head CI remains required.
- **O:** [Local symbol outline source](https://github.com/Khayom1/Veyrost/commit/44468384f5d05a91bffe1c7e73ab929bebc34276), bounded local heuristic navigation, isolated fixtures; integrated unit and browser tests pending exact-head CI. Not full IntelliSense.
- **W:** [Marketplace candidate #131](https://github.com/Khayom1/Veyrost/pull/131), head `95790c7060b2eee80ee542538d77e8fb1f80b765`, [site validation 48487241070](https://github.com/Khayom1/Veyrost/actions/runs/48487241070) successful; SQLite fixture 5/5, review-only SQL; no D1 deployment.
- **P:** [Studio worker policy and implementation](https://github.com/Khayom1/Veyrost/blob/cff6c6073404ed6f226a70c8c695c92036663006/studio/ide-worker.mjs), explicitly excludes server execution and automatic publication; credential preflight is not exhaustive.
- **M:** [Separate MCP draft #107](https://github.com/Khayom1/Veyrost/pull/107), no real provider acceptance asserted.
- **PDF:** Historical comparison only, not independent current evidence.

- **I:** Integrated #134 code head `5ba0f8fd869bdf459f851444652789c2e2b5bada`; [site validation](https://github.com/Khayom1/Veyrost/actions/runs/48492228177), 910/910 tests, 49 responsive accessibility browser checks, desktop/mobile merge, release, branch-policy and npm inventory acceptance; AURA and Matter also PASS. Local functionality only, no deployed or real-provider claims.
- **M5:** Separate MCP #107 `96aac79bb0f9592bbd35f6665a9b6895cbadbdd3`; mandatory shared ingress admission; AURA and isolated PostgreSQL checks PASS, remaining exact-head CI pending. No activated endpoint.

- **R6:** [Local #134](https://github.com/Khayom1/Veyrost/pull/134) `91c73f602706a6b83b819a869a07db7bc68b742f`: 3/3 workflow PASS; [site](https://github.com/Khayom1/Veyrost/actions/runs/48498142971). Historical ref operations, manual resolution and Issues; 919/919 full CI at preceding source head.
- **DB6:** [Cloud #138](https://github.com/Khayom1/Veyrost/pull/138) `22fa93acf33d296c37eaf6e39bf140b8b364457d`: 4/4 workflow PASS, [PostgreSQL](https://github.com/Khayom1/Veyrost/actions/runs/48497999559), [site](https://github.com/Khayom1/Veyrost/actions/runs/48497999531). Actual disposable DB tenant/CAS acceptance; SDK provider fixture, no live DB/API.

- **D7:** [#134 diagnostics](https://github.com/Khayom1/Veyrost/commit/483482df1edc3d5f4e4e6791f48650b615f37e29), unit and Studio browser steps PASS; exact workflow state: VEYROST site validation: in_progress (48517739392); AURA engine checks: success (48517739431); Matter Engine checks: success (48517739453).
- **B7:** [#138 pilot budget](https://github.com/Khayom1/Veyrost/commit/080179fa0a4585dadb28f0ea6911f386a85b9c64), [isolated PostgreSQL](https://github.com/Khayom1/Veyrost/actions/runs/48518000276) PASS, cross-owner final slot race and atomic quota acceptance. No deployed quota or actual provider spend verified.

- **T8:** [#134 six local tools](https://github.com/Khayom1/Veyrost/commit/47dd7e76144cc78a5aaf1199419a23f235a2b2a1), [site CI](https://github.com/Khayom1/Veyrost/actions/runs/48521697782): full Node and Studio desktop/mobile steps PASS; VEYROST site validation: in_progress (48521697782); AURA engine checks: success (48521697942); Matter Engine checks: success (48521697919). Local-only scope.

## Current scoped status counts
- IMPLEMENTED: 0
- MISSING: 4
- PARTIAL: 20
- UNKNOWN: 17
- VERIFIED: 27
- Total: 68
- Released: 0 verified by this audit (not a claim that no features are released).

| ID | Feature | Studio PDF baseline | Current status | Scope | Evidence | Deployment | Remaining gap | Next action |
|---|---|---|---|---|---|---|---|---|
| S-001 | Сохтани лоиҳа | Дастрас | VERIFIED | Core | C | NOT VERIFIED | Create/template/import lifecycle | Confirm integrated candidate and release |
| S-002 | Репозиторийи мустақили Git | Маҳдуд | PARTIAL | Local snapshot graph/Git export; independent cloud snapshot schema/API candidate | R6, DB6 | NOT VERIFIED | No Git wire-compatible server or activated provider | Real provider and Git interoperability |
| S-003 | Репозиторийи маҳаллӣ | Дастрас | VERIFIED | Local native graph and IndexedDB | C | NOT VERIFIED | Cloud interoperability not part of local acceptance | Integrated candidate regression |
| S-004 | Репозиторийи абрӣ | Маҳдуд | PARTIAL | Cloud workspace mock plus separate private PostgreSQL repository/API and atomic pilot budget | L, DB6, B7 | NOT VERIFIED | No activated provider, actual A/B acceptance or real quota headroom | Trusted live-session, provider capacity and staging E2E |
| S-005 | Branch Management | Дастрас | VERIFIED | Local historical branch creation, safe rename/delete and ancestry comparison; cloud branch operations in isolation | R6, DB6 | NOT VERIFIED | Remote provider not active | Staging ref lifecycle |
| S-006 | Commit History | Дастрас | VERIFIED | Local immutable snapshots and isolated cloud immutable snapshot storage | R6, DB6 | NOT VERIFIED | Cloud source history not deployed | Authenticated cloud lifecycle |
| S-007 | Pull Requests | Маҳдуд | PARTIAL | Local PRs; owner-only pinned cloud PR and fast-forward operations | R6, DB6 | NOT VERIFIED | No multi-user reviewer authorization | Staging review and multi-user design |
| S-008 | Merge | Маҳдуд | PARTIAL | Local fast-forward and two-parent divergent merge | I | NOT VERIFIED | Remote and collaborative merge/authorization absent | Validate remote merge contract and reader-compatible rollback |
| S-009 | Fork | Нест | PARTIAL | Local independent fork from committed HEAD, integrated CI verified | F/I | NOT VERIFIED | Remote fork unavailable in evidence | Remote fork authorization and interoperability |
| S-010 | Clone | Маҳдуд | PARTIAL | Public GitHub import and local Git fast-import export | C | NOT VERIFIED | Native remote clone protocol not demonstrated | Read-only clone contract and round trip |
| S-011 | Tags | Нест | VERIFIED | Local immutable tags and tagged ZIP | C | NOT VERIFIED | Remote tags not demonstrated | Remote refs and protection |
| S-012 | Releases | Нест | PARTIAL | Local tagged ZIP, per-file and archive SHA-256 manifest, exact ZIP verification | I | NOT VERIFIED | Remote release publication, notes/assets and signing absent | Authorized release lifecycle |
| S-013 | Code Review | Дастрас | VERIFIED | Local read-only bounded line review | C | NOT VERIFIED | Remote collaborative code review not demonstrated | Review comments/permissions |
| S-014 | Three-way Comparison | Маҳдуд | PARTIAL | Local pinned three-way comparison and bounded manual conflict resolution | I, R6 | NOT VERIFIED | No remote collaboration; limited merge suggestion | Remote comparison design |
| S-015 | Conflict Resolution | Маҳдуд | PARTIAL | Local whole-file and explicit manual resolution; conservative separated-change suggestion | I, R6 | NOT VERIFIED | No full diff3 or remote collaboration | Broader conflict model |
| S-016 | Snapshot Recovery | Дастрас | VERIFIED | Local restore snapshot creates new commit | C | NOT VERIFIED | Cloud recovery not demonstrated | Remote restore lifecycle |
| S-017 | File Recovery | Дастрас | VERIFIED | Selective file recovery with stale-state guard | C | NOT VERIFIED | Cloud recovery not demonstrated | Integrated regression |
| S-018 | Муҳаррири онлайн | Дастрас | VERIFIED | Browser editor | C | NOT VERIFIED | Full editor parity not implied | Accessibility and large-workspace acceptance |
| S-019 | Сохтан ва таҳрири файл | Дастрас | VERIFIED | Local file editing/import | C | NOT VERIFIED | Concurrent shared file edits unverified | Cloud version checks |
| S-020 | Ҷустуҷӯи код | Дастрас | VERIFIED | Local search/navigation | C | NOT VERIFIED | Cross-repository search unverified | Indexing and bounded search |
| S-021 | Find & Replace | Дастрас | VERIFIED | Literal match navigation/replacement | C | NOT VERIFIED | Regex and advanced modes not demonstrated | Add bounded advanced search |
| S-022 | Undo / Redo | Дастрас | VERIFIED | Local undo/redo and recovery flow | C | NOT VERIFIED | Multi-user undo not demonstrated | Integrated regression |
| S-023 | Syntax Highlighting | Маҳдуд | VERIFIED | Bounded editable syntax overlay and source view | T8 | NOT VERIFIED | Grammar completeness and language breadth limited | Independent accessibility, physical devices and release |
| S-024 | IntelliSense | Нест | PARTIAL | Local bounded outline and non-executing file diagnostics; no completion | O, I, D7 | NOT VERIFIED | Full parser and type-aware completion absent | Language tooling with bounded resources |
| S-025 | Terminal | Нест | MISSING | Policy explicitly excludes server execution | P | NOT VERIFIED | No terminal sandbox | Isolated sandbox architecture and resource controls |
| S-026 | Debugger | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No debugger acceptance | Design isolated debugging model |
| S-027 | Live Preview | Маҳдуд | PARTIAL | Live safe static HTML and Markdown preview | T8 | NOT VERIFIED | No arbitrary CSS/JS runtime; limited Markdown | Safe preview compatibility |
| S-028 | Иҷрои код | Нест | MISSING | No server execution per Studio policy | P | NOT VERIFIED | No isolated runtime | Sandbox and resource contract |
| S-029 | Шаблонҳои лоиҳа | Дастрас | VERIFIED | Local project templates/browser smoke | C | NOT VERIFIED | Broader templates not assessed | Template validation and catalog |
| S-030 | AI Assistant | Маҳдуд | UNKNOWN | Baseline limited | PDF | NOT VERIFIED | No real AI acceptance | Inspect adapter and credential consent |
| S-031 | AI Code Generation | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No code-generation acceptance | Authorized provider adapter |
| S-032 | AI Code Review | Маҳдуд | UNKNOWN | Baseline limited | PDF | NOT VERIFIED | No actual AI review acceptance | Distinguish static review from AI |
| S-033 | AI Bug Fixing | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No bug-fix acceptance | Reviewable patches and approval |
| S-034 | AI Agents | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No agent acceptance | Isolated agent protocol |
| S-035 | MCP Integration | Маҳдуд | PARTIAL | Disabled MCP foundation with mandatory admission; exact prior CI 4/4 PASS | M, M5 | NOT VERIFIED | Real issuer/provider acceptance absent | Staging configuration and integration |
| S-036 | Пайвастшавӣ ба Supabase | Маҳдуд | PARTIAL | Scoped integration candidate and cloud workspace mock | C/L | NOT VERIFIED | Real provider authorization acceptance pending | Test least-privilege consent in staging |
| S-037 | Database Management-и дохилӣ | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | Database administration not verified | Inspect read-only database scope |
| S-038 | SQL Editor-и махсус | Маҳдуд | VERIFIED | Dedicated SQL-file editing, highlighting and statement navigation | T8 | NOT VERIFIED | No database execution or complete dialect parser | Authorized database integration |
| S-039 | CI/CD | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | Project-user CI/CD not verified; repo CI is separate | Isolated job orchestration |
| S-040 | Automation | Маҳдуд | UNKNOWN | Baseline limited | PDF | NOT VERIFIED | Product automation not verified | Trigger/run state machine |
| S-041 | Hosting | Нест | MISSING | Studio policy excludes automatic publishing | P | NOT VERIFIED | No hosting acceptance | Authorized static deployment flow |
| S-042 | Custom Domains | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No user-domain lifecycle acceptance | Ownership verification design |
| S-043 | Cloud Runtime | Нест | MISSING | Studio policy excludes server execution | P | NOT VERIFIED | No runtime isolation | Sandbox contract |
| S-044 | Package Registry | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No package registry acceptance | Registry scope and permissions |
| S-045 | MFA | Дастрас | PARTIAL | Mock MFA and authenticated save workflow | C/L | NOT VERIFIED | Actual account/provider acceptance pending | Owner-approved staging MFA E2E |
| S-046 | Secret Scanning | Маҳдуд | PARTIAL | Redacted local secret scan and navigation, preflight patterns | T8 | NOT VERIFIED | History, provider verification and broad push protection absent | History scan and safe rule corpus |
| S-047 | Vulnerability Scanning | Нест | PARTIAL | Offline OSV explicit npm version and SEMVER matching | T8 | NOT VERIFIED | No trusted current feed or other ecosystems | Advisory provenance/freshness and coverage |
| S-048 | Branch Protection | Маҳдуд | PARTIAL | Configurable local branch protection, reviewed merge, branch with changes | I | NOT VERIFIED | Not server-side enforcement or multi-user access control | Remote ref policy and authorization |
| S-049 | Audit Logs | Маҳдуд | PARTIAL | Transactional cloud metadata audit with quota rollback and contention acceptance | DB6, B7 | NOT VERIFIED | No production audit stream or retention acceptance | Real provider audit acceptance |
| S-050 | Backup & Restore | Дастрас | VERIFIED | Local backup/restore and graph validation | C | NOT VERIFIED | Cloud backup acceptance pending | Disaster recovery test |
| S-051 | Dependency Security | Нест | PARTIAL | npm inventory, offline advisories and incomplete CycloneDX component export | I, T8 | NOT VERIFIED | No installed artifact integrity or certified dependency graph | Integrity and trusted package graph |
| S-052 | Issues | Дастрас | VERIFIED | Local issue status, descriptions, Unicode labels, notes and linked refs | R6 | NOT VERIFIED | No cloud/shared issue collaboration | Staging issue persistence and collaboration design |
| S-053 | Issue Filtering | Дастрас | VERIFIED | Local issue filter and search | C | NOT VERIFIED | Cross-repository filter unverified | Integrated regression |
| S-054 | Organizations | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No organization model acceptance | Tenant model |
| S-055 | Teams | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No team model acceptance | Role/permission model |
| S-056 | Discussions | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No discussions acceptance | Moderation and tenancy design |
| S-057 | Stars & Followers | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No stars/followers acceptance | Privacy-preserving social model |
| S-058 | Marketplace | Нест | PARTIAL | Webhook and review-only uniqueness index; not a marketplace | W | NOT VERIFIED | Actual D1, provider and marketplace UI not verified | Owner-approved read-only audit and review |
| S-059 | Ҳамкории чанд корбар | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No authenticated multi-user collaboration acceptance | A/B tenancy and concurrency E2E |
| S-060 | Desktop | Дастрас | VERIFIED | Desktop browser CI and responsive accessibility fixture | C/L/I | NOT VERIFIED | Physical device and deployment unverified | Release smoke |
| S-061 | Mobile Web | Дастрас | VERIFIED | 320/390 px mobile browser lifecycle and accessibility fixture | C/L/I | NOT VERIFIED | Physical Android/iOS unverified | Physical-device acceptance |
| S-062 | Tablet | Дастрас | VERIFIED | Tablet browser lifecycle and responsive accessibility fixture | C/I | NOT VERIFIED | Physical tablet and deployment unverified | Physical-device acceptance |
| S-063 | Барномаи махсуси мобилӣ | Нест | UNKNOWN | Baseline missing | PDF | NOT VERIFIED | No native mobile app acceptance | Evaluate PWA/native strategy |
| S-064 | Забони англисӣ | Дастрас | VERIFIED | English UI browser smoke | C/L | NOT VERIFIED | Complete localization audit pending | Translation coverage audit |
| S-065 | Забони тоҷикӣ дар интерфейс | Дастрас | VERIFIED | Tajik UI language switch in browser CI | C/L | NOT VERIFIED | Complete localization audit pending | Translation coverage audit |
| S-066 | Кори маҳаллӣ дар браузер | Дастрас | VERIFIED | Local browser editor/IndexedDB | C | NOT VERIFIED | Offline install and full PWA not implied | Offline/reload acceptance |
| S-067 | Импорти ZIP | Дастрас | VERIFIED | ZIP import browser smoke | C | NOT VERIFIED | Malformed archive regression must remain | Integrated regression |
| S-068 | Экспорти ZIP | Дастрас | VERIFIED | ZIP and tagged export browser smoke | C | NOT VERIFIED | Remote export not demonstrated | Integrated regression |

## Update protocol
Retain the 68 IDs. Record exact SHA, CI/test environment, release evidence and any blocked/regression reason before changing status. Do not compare VERIFIED scoped features with GitHub's broad feature availability as an equality score.

## Cycle 010 — cloud read and Git interoperability candidate overlay
Source branch: integration/studio-cloud-repository-read-suite-20261210, incorporating #138/#140; tested source commits through `dca68ae13e49adcb3b7c948cc25816cbe693f75c`. 25/25 fetched-source synthetic V8 checks passed; Git export module blob `41622bcabd1388077065ed46eb717473017b1c58` exactly matched tested local Node 22.16.0 / Git 2.47.3 bytes. Real Git fast-import / strict fsck succeeded. SQL fixture added for actual PostgreSQL tenant isolation; exact-head CI, UI, staging and release not yet verified. Counts remain unchanged; these scoped additions do not establish broader parity. Reconcile this overlay with #134's canonical tracker rather than independently replacing newer tracker entries.

| ID | New evidence | Remaining gap |
|---|---|---|
| S-002 / S-010 | Owner-pinned single-chain Git fast-import export; real Git round trip | No native wire-compatible clone/push/pull, multi-ref export, original Git IDs |
| S-004 / S-006 | Immutable cloud tree and file reads, scoped parent traversal | Real authenticated provider/UI acceptance |
| S-013 / S-014 | Cloud pinned commit inventory and numbered file line diff | Multi-user review, three-way merge, larger diff and remote UI |
| S-017 / S-019 | Exact line-range reads and file change history | Cloud recovery writes and UI |
| `S-020` | Scoped literal snapshot code search with explicit truncation | Cross-repository indexing and UI |
| `S-050` | Owner-pinned Git export for selected snapshot ancestry | Managed backup, restore, multi-ref fidelity and disaster recovery |

No production status changes; all 68 original IDs retained. Baseline: VERIFIED 27, PARTIAL 20, UNKNOWN 17, MISSING 4; 0 released verified in the cited audit. Do not merge overlapping #138/#140 separately from the integrated cloud candidate without reconciliation.

## Cycle 011 — cloud repository lifecycle candidate overlay
Source head `cd1b49a54d2b53cb8d7b786840725312796cc28e` in [draft PR #141](https://github.com/Khayom1/Veyrost/pull/141). Four owner-scoped authenticated mutations (tag, rename, fork, restore) with fresh MFA; PostgreSQL isolated integration [PASS](https://github.com/Khayom1/Veyrost/actions/runs/48530632008), AURA and Matter PASS; site workflow complete repository test step PASS, browser stages pending at capture. Initial SQL delimiter regression fixed at the cited head. Prior cycle 010 head `49bb122ab728a4b6ff7f12b801c44b93400d533b` completed all four workflows. No new production acceptance.

| ID | New scoped evidence | Remaining gap |
|---|---|---|
| S-004 / S-005 | Repository metadata rename with revision CAS; authenticated DB contract | Cloud provider and integrated UI |
| `S-009` | Private owner-pinned snapshot fork, new repository/root and quota accounting | Full-history fork and shared authorization/UI |
| `S-011` | Immutable named cloud tags; namespace collision, tenant and audit guards | Remote Git refs and UI |
| S-016 / S-017 | Non-destructive recovery by new commit on unprotected branch; historical source preserved | File-selective cloud recovery and integrated UI |
| S-048 / S-049 | Protected branch restore denied, scoped access and audited revisions verified in disposable PostgreSQL | Provider acceptance and collaborative enforcement |

No status upgrades to broad VERIFIED or RELEASED. The 68 original ID counts remain 27 VERIFIED, 20 PARTIAL, 17 UNKNOWN and 4 MISSING; overlay records partial progress and not a new completion percentage. Reconcile with #134 canonical tracker before release.

## Cycle 012 — integrated safe-release checkpoint
Unified core #134, cloud #141, MCP #107, Marketplace #142, credential #143 on current main. Browser/server credential preflight synchronized. Combined CI pending; no criteria count promotion, production acceptance, live provider or schema changes. All original 68 criteria retained.


## Cycle 014 — repository portability and review overlay
Draft [#148](https://github.com/Khayom1/Veyrost/pull/148), stacked on #145; no deployment. S-002/S-004/S-010: full branch/tag snapshot graph Git fast-import (11 focused checks and real Git round trip). S-013/S-014: owner-pinned three-way metadata review with computed base and conflict flags (15 checks). S-017: selective ancestor-file recovery via existing atomic protected append (9 checks). Source heads 234983c, 131c213, d8a93df respectively; full CI/UI/provider acceptance pending. Remote Git wire protocol, multi-user review and merge, real provider and release are still outstanding. Canonical 68 counts unchanged: VERIFIED 27, PARTIAL 20, UNKNOWN 17, MISSING 4. No broad parity or production claim.


## Cycle 015 — six repository criterion overlays
Owner target: each repository-focused cycle closes 5–6 of the 17 original criteria only when full evidence permits; continue independent work if blocked. [Draft #148](https://github.com/Khayom1/Veyrost/pull/148) advances S-005 (safe branch lifecycle), S-007 (pinned review renewal), S-009 (full private fork), S-012 (tagged ZIP/manifest), S-015 (explicit resolution preview), S-006 (pinned history/branch relation). 50 focused V8 assertions; real disposable PostgreSQL PASS at 237fd6c after two fixes; Python ZIP CRC and content PASS; latest code 8292a23. Full integrated CI, UI, live provider, native Git protocol, multi-user review/merge and release remain pending. Counts remain 27 VERIFIED / 20 PARTIAL / 17 UNKNOWN / 4 MISSING; no broad status promotion or production acceptance.


### Candidate overlay — portable repository path integrity (2026-12-10 UTC)
S-002/S-004 and repository export/review criteria: shared portable file-path alias checks and pinned read-only diagnostics added on isolated successor of #148. Exact-source synthetic checks 12/12 plus 6/6 helper; earlier 4/12. No change to scoped VERIFIED counts or deployment; exact-head CI, independent review, UI and authenticated provider gates remain.


### Candidate overlay — Cloud Repository request admission (2026-12-10 UTC)
Existing scoped security criteria: bounded body deadline, exact byte-length validation and safe stream cancellation in disabled candidate API; local Node 8/8 parser regressions. No parity status promotion; integrated CI and live acceptance pending.


### Verification supplement — portability and admission
Focused diagnostic 10/10 and selected fetched-source test callbacks 30/30 in synthetic V8 (16 omitted, no full local suite); Node stream parser 8/8 and baseline comparison 2/6 -> 6/6. Keep current scoped classifications unchanged. Review, actual provider/device acceptance, complete exact-head CI and safe release remain gates.


### Candidate overlay — transaction authorization
Freshness rechecks and pooled connection disposal plus immutable read pin validation; synthetic tests 1/11 -> 11/11. No status promotion, provider activation or release; full exact-head CI pending.


### Candidate overlay — repository integrity
Read-only revision-pinned diagnostic with PostgreSQL hash recomputation and bounded ancestry, references, protection and review checks; synthetic 13/13 PASS. No parity promotion or deployment; full SQL/Node CI and staging gates remain.


### Verification supplement — authorization and integrity candidate
Transaction baseline 1/11 -> 11/11; combined selected callbacks 41/41 (16 omitted due to runtime), new integrity 13/13. #151 previous exact head five workflows PASS; new isolated PostgreSQL fixture registered, not yet run. No status promotion, live activation or release.


### Candidate overlay — session lifetime and transaction boundary
Existing security/session, repository and MCP criteria: fresh MFA and expiry rechecked before transaction commit, exact snapshot pin/digest shape, role/clock and idle transaction guards. No status promotion; scoped synthetic evidence above and real CI pending.


### Candidate: complete MCP three-role separation
Runtime and OAuth issuer now reject inherited, replication, and membership in either of the other service roles before executing a transaction callback; existing role names and permissions unchanged. Together with the limiter guard this enforces candidate three-role separation at each adapter boundary. Disposable PostgreSQL fixture asserts NOLOGIN/NOINHERIT/NOBYPASSRLS and absent cross-memberships for the three service roles. New synthetic exact-source V8 role regression groups: baseline 0/2, fixed 2/2 (8 adverse cases and one valid transaction per group); no actual PostgreSQL or full Node run in this turn. CI pending. No production binding or SQL migration.
