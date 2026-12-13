# Studio — GitHub comparison and zero-new-spend engineering plan

> Fixed historical Studio comparison / regression fixture. Retained because existing tests and engineering evidence depend on this inventory. It is not a live readiness score, current task queue, pricing attestation or release authorization. Consult [Studio acceptance](studio/ACCEPTANCE.md) and [company status](PROJECT-STATUS.md) for current release gates. Do not restore historical branches based on this record.

Cycle 007 / 2026-12-10 UTC. Basis: attached GitHub_vs_VEYROST_Studio(1).pdf (68 historical criteria), current STUDIO-PARITY-TRACKER.md at 5ab0a6d4706be25719e41f41297f624a92c535d6, official product/billing references below. Historical GitHub labels are retained, not independently certified feature-by-feature; Codespaces, Copilot, Actions and third-party integrations are separate products, not universally included. GitHub native database management and Tajik UI labels are historical baseline, not claims about all possible extensions. Studio status refers to candidate scope, not release. Priority is a product decision, cost is an independent axis.

## Rules
- P0 mandatory (37): data safety, usable core, interoperability and owner/tenant authorization. P1 improvement (14): competitiveness. P2 optional (13): differentiation after core. P3 defer costly (4): arbitrary hosted execution and debugger. A mandatory feature can be quota-dependent.
- L local: no new service spend required to implement and test; existing devices/CI still consume resources. Q quota: existing provider/free allowance only, actual usage/headroom unverified; enforce caps and fail closed. E external: user-authorized provider or distribution may cost money; disabled by default, no funded token usage. H compute: defer untrusted hosted workloads until isolation and explicitly funded capacity. No new paid subscriptions, billing, server, credentials, domain purchase or production changes without owner approval.
- GitHub public standard hosted Actions runners are free, but artifacts/storage may have limits. Product CI for VEYROST is not a hosted CI product for Studio users. Supabase Free lists 500 MB DB, 1 GB files, 5 GB uncached egress (separate cached allowance). Workers Free requests/CPU and D1 quota are finite. Provider limits change; confirm live plan/remaining headroom before rollout. Do not use the entire shared quota for Studio. Implemented candidate pilot cap (not deployed): 50 MiB logical source history across all Studio cloud repos, 10 MiB/owner, 5 MiB/repo, 100 repos overall; these are proposed application budgets, not provider measurements. Reserve database/index/WAL/other-app overhead. Reject new source reservations or repository creation at cap, permit owner-scoped reads and existing metadata operations; do not auto-delete. Actual provider spend cannot be guaranteed by application byte caps alone.
- Use local-first editor, local checks and explicit export now. Use private cloud storage only with authenticated A/B test and quota gate. Use third-party static export/hosting only by explicit consent. No fake terminal, no paid model default, no arbitrary execution in production.
- Every row retains original ID; no readiness percentage. Product scope and deployment remain distinct.

| ID | Feature | GitHub historical PDF | Studio candidate status | Priority | Cost axis | Next action |
|---|---|---|---|---|---|---|
| S-001 | Сохтани лоиҳа | Available in PDF | VERIFIED | P0 mandatory | L — local | Confirm integrated candidate and release |
| S-002 | Репозиторийи мустақили Git | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Git interoperability and remote tenancy; do not promise a Git wire service |
| S-003 | Репозиторийи маҳаллӣ | Available in PDF | VERIFIED | P0 mandatory | L — local | Integrated candidate regression |
| S-004 | Репозиторийи абрӣ | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Isolated owner storage, global quota and staging acceptance |
| S-005 | Branch Management | Available in PDF | VERIFIED | P0 mandatory | L — local | Staging ref lifecycle |
| S-006 | Commit History | Available in PDF | VERIFIED | P0 mandatory | L — local | Authenticated cloud lifecycle |
| S-007 | Pull Requests | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Pinned reviews, remote permission contract |
| S-008 | Merge | Available in PDF | PARTIAL | P0 mandatory | L — local | Validate remote merge contract and reader-compatible rollback |
| S-009 | Fork | Available in PDF | PARTIAL | P1 improvement | L — local | Remote fork authorization and interoperability |
| S-010 | Clone | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Portable Git import/export with verified authorization |
| S-011 | Tags | Available in PDF | VERIFIED | P1 improvement | L — local | Remote refs and protection |
| S-012 | Releases | Available in PDF | PARTIAL | P1 improvement | L — local | Authorized release lifecycle |
| S-013 | Code Review | Available in PDF | VERIFIED | P0 mandatory | L — local | Review comments/permissions |
| S-014 | Three-way Comparison | Available in PDF | PARTIAL | P0 mandatory | L — local | Line-level and remote collaboration design |
| S-015 | Conflict Resolution | Available in PDF | PARTIAL | P0 mandatory | L — local | Validated line-resolution UX and cloud merge model |
| S-016 | Snapshot Recovery | Available in PDF | VERIFIED | P0 mandatory | L — local | Remote restore lifecycle |
| S-017 | File Recovery | Available in PDF | VERIFIED | P0 mandatory | L — local | Integrated regression |
| S-018 | Муҳаррири онлайн | Available in PDF | VERIFIED | P0 mandatory | L — local | Accessibility and large-workspace acceptance |
| S-019 | Сохтан ва таҳрири файл | Available in PDF | VERIFIED | P0 mandatory | L — local | Cloud version checks |
| S-020 | Ҷустуҷӯи код | Available in PDF | VERIFIED | P0 mandatory | L — local | Indexing and bounded search |
| S-021 | Find & Replace | Available in PDF | VERIFIED | P0 mandatory | L — local | Add bounded advanced search |
| S-022 | Undo / Redo | Available in PDF | VERIFIED | P0 mandatory | L — local | Integrated regression |
| S-023 | Syntax Highlighting | Available in PDF | VERIFIED | P1 improvement | L — local | Independent accessibility, physical devices and release |
| S-024 | IntelliSense | Available in PDF | PARTIAL | P1 improvement | L — local | Local bounded language tooling before full language server |
| S-025 | Terminal | Available in PDF | MISSING | P3 defer costly | H — compute | Defer arbitrary shell; isolated sandbox only |
| S-026 | Debugger | Available in PDF | UNKNOWN | P3 defer costly | H — compute | Defer real debugger until sandbox |
| S-027 | Live Preview | Available in PDF | PARTIAL | P0 mandatory | L — local | Safe preview compatibility |
| S-028 | Иҷрои код | Available in PDF | MISSING | P3 defer costly | H — compute | No arbitrary code execution before isolation |
| S-029 | Шаблонҳои лоиҳа | Available in PDF | VERIFIED | P0 mandatory | L — local | Template validation and catalog |
| S-030 | AI Assistant | Available in PDF | UNKNOWN | P2 optional | E — external | Opt-in user-owned provider; no funded tokens |
| S-031 | AI Code Generation | Available in PDF | UNKNOWN | P2 optional | E — external | Reviewable patch generation via authorized provider |
| S-032 | AI Code Review | Available in PDF | UNKNOWN | P2 optional | E — external | Static diagnostics now; distinguish AI |
| S-033 | AI Bug Fixing | Available in PDF | UNKNOWN | P2 optional | E — external | Explicit reviewed patches only |
| S-034 | AI Agents | Available in PDF | UNKNOWN | P2 optional | E — external | Permission-scoped agent contract; no autonomous paid calls |
| S-035 | MCP Integration | Available in PDF | PARTIAL | P1 improvement | Q — quota | Finish real authorized staging; disabled default |
| S-036 | Пайвастшавӣ ба Supabase | Available in PDF | PARTIAL | P1 improvement | Q — quota | Existing scoped provider only; no new billing |
| S-037 | Database Management-и дохилӣ | Absent in PDF | UNKNOWN | P2 optional | Q — quota | Read-only schema viewer first |
| S-038 | SQL Editor-и махсус | Limited in PDF | VERIFIED | P2 optional | Q — quota | Authorized database integration |
| S-039 | CI/CD | Available in PDF | UNKNOWN | P1 improvement | Q — quota | Use existing public-repo CI for product development; user job service separate |
| S-040 | Automation | Available in PDF | UNKNOWN | P1 improvement | Q — quota | Bounded local automation design |
| S-041 | Hosting | Available in PDF | MISSING | P1 improvement | Q — quota | Static deploy export first; explicit hosted quota |
| S-042 | Custom Domains | Available in PDF | UNKNOWN | P2 optional | Q — quota | Domain ownership verification; domain purchase separate |
| S-043 | Cloud Runtime | Available in PDF | MISSING | P3 defer costly | H — compute | Defer always-on compute |
| S-044 | Package Registry | Available in PDF | UNKNOWN | P2 optional | E — external | Defer hosted registry; package export first |
| S-045 | MFA | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Real MFA acceptance in authorized staging |
| S-046 | Secret Scanning | Available in PDF | PARTIAL | P0 mandatory | L — local | History scan and safe rule corpus |
| S-047 | Vulnerability Scanning | Available in PDF | PARTIAL | P1 improvement | L — local | Advisory provenance/freshness and coverage |
| S-048 | Branch Protection | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Local policy plus tested cloud protected refs |
| S-049 | Audit Logs | Available in PDF | PARTIAL | P0 mandatory | Q — quota | Metadata-only audit and retention limit |
| S-050 | Backup & Restore | Available in PDF | VERIFIED | P0 mandatory | L — local | Disaster recovery test |
| S-051 | Dependency Security | Available in PDF | PARTIAL | P1 improvement | L — local | Integrity and trusted package graph |
| S-052 | Issues | Available in PDF | VERIFIED | P0 mandatory | L — local | Staging issue persistence and collaboration design |
| S-053 | Issue Filtering | Available in PDF | VERIFIED | P0 mandatory | L — local | Integrated regression |
| S-054 | Organizations | Available in PDF | UNKNOWN | P1 improvement | Q — quota | Tenant permission model after core |
| S-055 | Teams | Available in PDF | UNKNOWN | P1 improvement | Q — quota | Team authorization after tenant model |
| S-056 | Discussions | Available in PDF | UNKNOWN | P2 optional | Q — quota | Moderation and abuse controls before community |
| S-057 | Stars & Followers | Available in PDF | UNKNOWN | P2 optional | Q — quota | Privacy and abuse controls before social features |
| S-058 | Marketplace | Available in PDF | PARTIAL | P2 optional | Q — quota | Webhook idempotency and provider approval before marketplace |
| S-059 | Ҳамкории чанд корбар | Available in PDF | UNKNOWN | P0 mandatory | Q — quota | A/B roles, concurrency, revocation and collaboration |
| S-060 | Desktop | Available in PDF | VERIFIED | P0 mandatory | L — local | Release smoke |
| S-061 | Mobile Web | Available in PDF | VERIFIED | P0 mandatory | L — local | Physical-device acceptance |
| S-062 | Tablet | Available in PDF | VERIFIED | P0 mandatory | L — local | Physical-device acceptance |
| S-063 | Барномаи махсуси мобилӣ | Available in PDF | UNKNOWN | P2 optional | E — external | Responsive web/PWA before native app distribution |
| S-064 | Забони англисӣ | Available in PDF | VERIFIED | P0 mandatory | L — local | Translation coverage audit |
| S-065 | Забони тоҷикӣ дар интерфейс | Absent in PDF | VERIFIED | P0 mandatory | L — local | Translation coverage audit |
| S-066 | Кори маҳаллӣ дар браузер | Limited in PDF | VERIFIED | P0 mandatory | L — local | Offline/reload acceptance |
| S-067 | Импорти ZIP | Limited in PDF | VERIFIED | P0 mandatory | L — local | Integrated regression |
| S-068 | Экспорти ZIP | Available in PDF | VERIFIED | P0 mandatory | L — local | Integrated regression |

## Source references (reviewed 2026-12-10)
- https://docs.github.com/en/get-started/learning-about-github/githubs-plans
- https://docs.github.com/en/actions/concepts/billing-and-usage
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
- https://docs.github.com/en/billing/concepts/product-billing/github-codespaces
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- https://supabase.com/pricing
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/pricing/

Do not claim ×200 measured: target effort only. Confirm exact CI and record evidence for every implemented slice.

## Cycle 007 acceptance evidence
- Local diagnostics: 483482df1edc3d5f4e4e6791f48650b615f37e29 (unit suite and Studio browser steps PASS).
- Cloud budget: 080179fa0a4585dadb28f0ea6911f386a85b9c64 (isolated PostgreSQL quotas and cross-tenant final-slot race PASS). No real billing or deployment verification.

## Cycle 008 gate
Minimum target: six independently accepted original missing/partial criteria per execution cycle. Prioritize P0/P1; do not change scope merely to green a row. See PROJECT-STATUS.md for six local workflow outcomes and two verified baseline upgrades.
