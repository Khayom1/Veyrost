# VEYROST advanced engineering evidence — 14 December 2026

## Scope and immutable source boundaries

Initial verified main: `35eaf9cf1a29bc689fd1f9c883e9c66b0b1a0ae3`.
Final feature integration: `e1f603033a8569860e3d9c5db28e51a3b724808b`.
This record accompanies the following documentation update; its own merge
hash is obtained from GitHub after exact-head review/checks, not guessed here.

The advanced cycle produced16 reviewed, normally merged feature/engineering
PRs. Their selected final heads passed 124 applicable workflow runs. These
are workflow-run counts, not124 unique tests. The previous193–205 cycle is
the baseline and is not counted as new work.

Feature changes: 145 distinct net changed paths, 123 added/22 modified/no
removed, independently verified from full Git trees by blob SHA and mode.
The large compare response omitted some per-file line statistics; no
incomplete line-count total is presented. This documentation update affects
eight additional distinct paths, giving the 153-path inventory below.
Per-PR file counts overlap and must not be summed as distinct files.

## Reviewed commits and exact-head gates

| PR / scope | Exact reviewed head | Merge commit | Passed workflows |
| --- | --- | --- | ---: |
| [#206](https://github.com/Khayom1/Veyrost/pull/206) — Canonical read-only Git web workspace | [cbec7cfe9e1250366787722cbb46bf67037436b5](https://github.com/Khayom1/Veyrost/commit/cbec7cfe9e1250366787722cbb46bf67037436b5) | [f5bda33926a9ff6ad3cae9b0190a39426350d5bf](https://github.com/Khayom1/Veyrost/commit/f5bda33926a9ff6ad3cae9b0190a39426350d5bf) | [7/7](https://github.com/Khayom1/Veyrost/actions/runs/49230622679) |
| [#208](https://github.com/Khayom1/Veyrost/pull/208) — Organizations, teams and identity-bound invitations | [63ff2d43fc0da07165a205fc7a0ef5f0c39b95e4](https://github.com/Khayom1/Veyrost/commit/63ff2d43fc0da07165a205fc7a0ef5f0c39b95e4) | [5f5726aeffe139af732401c4c525565c56676493](https://github.com/Khayom1/Veyrost/commit/5f5726aeffe139af732401c4c525565c56676493) | [7/7](https://github.com/Khayom1/Veyrost/actions/runs/49231967223) |
| [#207](https://github.com/Khayom1/Veyrost/pull/207) — Private Account privacy-request ledger | [9d7285dec4afe1423afe72fba3b1d90e2d99bbe1](https://github.com/Khayom1/Veyrost/commit/9d7285dec4afe1423afe72fba3b1d90e2d99bbe1) | [2ea27de6a90b912a20fc36c46e74cdbdf8b8aef3](https://github.com/Khayom1/Veyrost/commit/2ea27de6a90b912a20fc36c46e74cdbdf8b8aef3) | [5/5](https://github.com/Khayom1/Veyrost/actions/runs/49233090501) |
| [#210](https://github.com/Khayom1/Veyrost/pull/210) — Shared projects, issues, labels, milestones and board | [347aa6ee6cc7d5d28292101d649fcfe73e78ac7d](https://github.com/Khayom1/Veyrost/commit/347aa6ee6cc7d5d28292101d649fcfe73e78ac7d) | [6bd287b1af2bcbdc3707e9888445724b54f881f9](https://github.com/Khayom1/Veyrost/commit/6bd287b1af2bcbdc3707e9888445724b54f881f9) | [7/7](https://github.com/Khayom1/Veyrost/actions/runs/49233923830) |
| [#211](https://github.com/Khayom1/Veyrost/pull/211) — Private organization and team discussions | [60fb881414428156c6fbc67c45e8a2208500e2dd](https://github.com/Khayom1/Veyrost/commit/60fb881414428156c6fbc67c45e8a2208500e2dd) | [70aad0155ef739036074991e84093da465d73e0a](https://github.com/Khayom1/Veyrost/commit/70aad0155ef739036074991e84093da465d73e0a) | [7/7](https://github.com/Khayom1/Veyrost/actions/runs/49235061981) |
| [#213](https://github.com/Khayom1/Veyrost/pull/213) — Private developer profiles and explicit public snapshots | [52d9611f7d3b86fb14e4d606f1b82995baa79bc6](https://github.com/Khayom1/Veyrost/commit/52d9611f7d3b86fb14e4d606f1b82995baa79bc6) | [148e05c13897ea9e61916e32852f9d9d84c5c3ff](https://github.com/Khayom1/Veyrost/commit/148e05c13897ea9e61916e32852f9d9d84c5c3ff) | [8/8](https://github.com/Khayom1/Veyrost/actions/runs/49236179209) |
| [#212](https://github.com/Khayom1/Veyrost/pull/212) — Shared Native Git authorization and independent review | [0b9b6b662f960d1f44091fd58cdff82a2b37689a](https://github.com/Khayom1/Veyrost/commit/0b9b6b662f960d1f44091fd58cdff82a2b37689a) | [12f7ededbc7dc51d7ee0f5d25681003c644555b7](https://github.com/Khayom1/Veyrost/commit/12f7ededbc7dc51d7ee0f5d25681003c644555b7) | [8/8](https://github.com/Khayom1/Veyrost/actions/runs/49237384167) |
| [#215](https://github.com/Khayom1/Veyrost/pull/215) — Composed private Studio backend and shared navigation | [159b0fc25a6d12255ca0427ae05035dbc72de9dc](https://github.com/Khayom1/Veyrost/commit/159b0fc25a6d12255ca0427ae05035dbc72de9dc) | [edc4583a524456b0b36bfdf8d0b22e42a97e7cf3](https://github.com/Khayom1/Veyrost/commit/edc4583a524456b0b36bfdf8d0b22e42a97e7cf3) | [8/8](https://github.com/Khayom1/Veyrost/actions/runs/49238198080) |
| [#218](https://github.com/Khayom1/Veyrost/pull/218) — Bounded full-object publication inventory and source classification | [07dc68e97f534502507594785a83e10eb89d1e5a](https://github.com/Khayom1/Veyrost/commit/07dc68e97f534502507594785a83e10eb89d1e5a) | [557ca6cd9007e41dfaed4717ad479b4c47b7cfad](https://github.com/Khayom1/Veyrost/commit/557ca6cd9007e41dfaed4717ad479b4c47b7cfad) | [9/9](https://github.com/Khayom1/Veyrost/actions/runs/49239414820) |
| [#216](https://github.com/Khayom1/Veyrost/pull/216) — Lost-authenticator private request intake | [0387739e147c29b3f2a3e290f313c6b42a5b1328](https://github.com/Khayom1/Veyrost/commit/0387739e147c29b3f2a3e290f313c6b42a5b1328) | [be92d13e42a77cbe6d02addc73c3fc086b76aebf](https://github.com/Khayom1/Veyrost/commit/be92d13e42a77cbe6d02addc73c3fc086b76aebf) | [6/6](https://github.com/Khayom1/Veyrost/actions/runs/49240378693) |
| [#217](https://github.com/Khayom1/Veyrost/pull/217) — Exact-source site CI and signed Chromium dependency isolation | [9a8ee52c39da47185cbcda75e38432ec80f26549](https://github.com/Khayom1/Veyrost/commit/9a8ee52c39da47185cbcda75e38432ec80f26549) | [fcb484de22532c7db1ed51f6cdccdc7fdf5238ad](https://github.com/Khayom1/Veyrost/commit/fcb484de22532c7db1ed51f6cdccdc7fdf5238ad) | [5/5](https://github.com/Khayom1/Veyrost/actions/runs/49241429212) |
| [#219](https://github.com/Khayom1/Veyrost/pull/219) — Private canonical Git drafts, branch creation, autosave, staging and atomic commits | [71a8511eef0c4484ea93c04a68080d3db2b52654](https://github.com/Khayom1/Veyrost/commit/71a8511eef0c4484ea93c04a68080d3db2b52654) | [93079c130277ad3ee53a646365867f9ce59b9ef7](https://github.com/Khayom1/Veyrost/commit/93079c130277ad3ee53a646365867f9ce59b9ef7) | [10/10](https://github.com/Khayom1/Veyrost/actions/runs/49242321389) |
| [#220](https://github.com/Khayom1/Veyrost/pull/220) — Explicit immutable public Git snapshots, strict owner disclosure, anonymous clone/fetch and withdrawal | [6f0a04560e5b0ba1a8929d1c5105b893e6f17f06](https://github.com/Khayom1/Veyrost/commit/6f0a04560e5b0ba1a8929d1c5105b893e6f17f06) | [839dfd1cd9aa3a583e51b8353f31642db5825481](https://github.com/Khayom1/Veyrost/commit/839dfd1cd9aa3a583e51b8353f31642db5825481) | [11/11](https://github.com/Khayom1/Veyrost/actions/runs/49243391916) |
| [#221](https://github.com/Khayom1/Veyrost/pull/221) — Private activity inbox and persistent read state | [d495d2838f38af5621a0589cd6a227e72001fca6](https://github.com/Khayom1/Veyrost/commit/d495d2838f38af5621a0589cd6a227e72001fca6) | [9babe3f84505516c65e09c829a27aeeb06f42359](https://github.com/Khayom1/Veyrost/commit/9babe3f84505516c65e09c829a27aeeb06f42359) | [7/7](https://github.com/Khayom1/Veyrost/actions/runs/49244490110) |
| [#223](https://github.com/Khayom1/Veyrost/pull/223) — Private original Git bundle import with actor-bound retry receipts | [1e08bf9fd6f54132f694df894ef998599eb7b38c](https://github.com/Khayom1/Veyrost/commit/1e08bf9fd6f54132f694df894ef998599eb7b38c) | [470293273ca0f63c51bff95d64c8ec0856b91c1e](https://github.com/Khayom1/Veyrost/commit/470293273ca0f63c51bff95d64c8ec0856b91c1e) | [12/12](https://github.com/Khayom1/Veyrost/actions/runs/49245922798) |
| [#222](https://github.com/Khayom1/Veyrost/pull/222) — Combined canonical editor/import, immutable public snapshots and private activity inbox | [04baa550b5a7d1b28a7a380f9a04fb47f751d426](https://github.com/Khayom1/Veyrost/commit/04baa550b5a7d1b28a7a380f9a04fb47f751d426) | [e1f603033a8569860e3d9c5db28e51a3b724808b](https://github.com/Khayom1/Veyrost/commit/e1f603033a8569860e3d9c5db28e51a3b724808b) | [7/7](https://github.com/Khayom1/Veyrost/actions/runs/49246857391) |


## Actual integrated acceptance

Final candidate: `04baa550b5a7d1b28a7a380f9a04fb47f751d426`.
Combined [workflow49246857391](https://github.com/Khayom1/Veyrost/actions/runs/49246857391),
[job151506844802](https://github.com/Khayom1/Veyrost/actions/runs/49246857391/job/151506844802):
7/7 focused tests; zero failure/skip/cancel; actual PostgreSQL 17 with
verified TLS/SCRAM, actual Git and Chromium.

| Schema | FORCE RLS tables |
| --- | ---: |
| studio_identity_private | 2 |
| studio_repo_private | 14 |
| studio_git_private | 5 |
| studio_collab_private | 6 |
| studio_project_private | 6 |
| studio_discussion_private | 6 |
| studio_profile_private | 2 |
| studio_git_collab_private | 6 |
| studio_git_draft_private | 3 |
| studio_git_public_private | 5 |
| studio_inbox_private | 2 |
| studio_git_import_private | 1 |
| **Total** | **58** |

All 12 schemas were applied together to a disposable dedicated database.
Only synthetic Account identities/data/temporary credentials were used.
The fixture had no external network, read-only source/root, bounded
CPU/RAM/PIDs/tmpfs and a non-root process. Its real stores/API were not
replaced by in-memory persistence.

The integrated flow verified organizations, shared issue/comment and channel
persistence, private source-scoped inbox/read state, canonical branch/draft/
stage/commit, actual private clone/fetch/fsck, original binary bundle import
larger than 64 KiB, actor-bound exact replay and cross-user denial, and real
browser upload/import-to-repository navigation. The explicit public gate
used a distinct anonymous SQL pool; public clone/README stayed pinned while
a later real browser commit remained private. Membership/session revocation
denied subsequent shared access and old Git grants. Rollback stopped both
origins, drained all three pools, restored NOLOGIN and retained actual data,
audit, canonical digests and published snapshots.

The final [site job151506844733](https://github.com/Khayom1/Veyrost/actions/runs/49246857443/job/151506844733)
reported 1473 Node cases: 1471 passed, zero failed, two skipped only because the
shallow checkout lacked exact historical objects. Both skipped tests belong
to the separate [full-history credential gate](https://github.com/Khayom1/Veyrost/actions/runs/49246857435),
which passed. The actual responsive audit passed 60 pages × 15 viewports
(900 checks). The existing site workflow also contains explicitly labelled
mock/device-model checks; those are not relabelled as new canonical or live
production verification.

At the final feature head, the historical credential audit inspected
17,908 reachable objects from locally fetched refs, totaling204,253,631bytes,
with zero findings; its seven focused tests ran without skips. Unreachable
or unfetched objects and provider secret stores are outside that scan.
No secret values were retrieved for an additional scanner.

Dependency manifests and the synthetic-runtime lockfile did not change.
The connector rejected a read of the current Dependabot alert endpoint as
unsupported. This does not establish that there are no dependency alerts.
An earlier scan of an unchanged lockfile is historical evidence, not a new
complete dependency or operating-system vulnerability assessment.

Separate feature evidence remains necessary for deeper authorization,
capacity, concurrency and UI boundaries. Examples include the actual
32,768-row inbox capacity test; protected-branch independent reviewer
sessions; grant and invitation replay/revocation; whole-history/binary
inventory; account-switch/no-write import regression; real browser
60/65-second deadline handling; and privacy/recovery request SQLite/Auth
tests. The combined fixture is not claimed to repeat every one.

## Real corrections and limitations

Independent review and CI found concrete defects and the source was corrected:
browser text loss during a pending stage operation; stale Account inspection
during import; wrong native repository navigation; SQL identifiers and
public-snapshot trigger/local-variable handling; ambiguous accessible names;
bounded underlying host callbacks and response-body cancellation; strict
boolean gates; and executable file modes. A temporary SQL replacement-string
corruption was rebuilt from the known passing source before merge.

The signed browser dependency installer corrected a real CI package-feed
failure. SOURCE_SHA now identifies the checked-out artifact source. The
historical credential scanner uses an exact immutable reviewed-object
classification; arbitrary filenames/changed bytes/key material remain
subject to the unchanged detection boundary. No security/test gate was
removed to obtain a pass.

Source implementation and isolated acceptance are complete only within the
scopes below. Account privacy intake is not full data export or erasure.
Lost-authenticator intake is not recovery approval or MFA bypass.
Public snapshot withdrawal cannot recall downloaded copies.
A safe bounded editor is not a complete IDE. Import rejects unsupported
formats/refs rather than modifying them silently. All production gates and
remaining source work are detailed in [company status](../PROJECT-STATUS.md)
and the [capability matrix](STUDIO-CAPABILITIES-20261214.md).

## Production, cost and recovery

Read-only catalog/deployment observations were refreshed 14 December 2026 at
13:38 Asia/Dushanbe. Live Neon retains16 FORCE RLS tables and ten NOLOGIN
roles; none of the ten new optional schemas is installed. Supabase retains
ordinary RLS on the ten checked relations but lacks the extra first-party
guards and expected direct-session function/hook. Both deployed Edge
functions remain ACTIVE v4; the [fresh source parity receipt](EDGE-PARITY-20261214.json)
shows only 1/6 source files matching per function. Provider settings requiring
a signed-in Dashboard remain unverified. Corporate and Studio-preview
traffic versions remain unchanged.

No production migration/login, DNS, customer content publication, erasure,
OAuth-client registration, new-order intake or paid provisioning was
performed. Additional spending activated by this work: **$0**.
No new periodic monitoring automation was created.

The owner's locally verified encrypted backup/key never entered chat, this
repository or Actions. Existing PostgreSQL 17/Vault synthetic recovery is
prior evidence. Real owner-archive restore remains blocked by private
custody and lack of an approved accessible host. No provisioning rejection
was bypassed and no trial credit was counted as sustainable free hosting.

## Per-PR changed files and primary evidence

### PR206 — Canonical read-only Git web workspace

Reviewed head: `cbec7cfe9e1250366787722cbb46bf67037436b5`. Merge: `f5bda33926a9ff6ad3cae9b0190a39426350d5bf`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49230622679); all 7 applicable
workflows passed at the selected final head.

Real PostgreSQL/Git/Chromium; tree, file, raw binary, README subset, commit/file history, diff, literal search, OID/digest checks.

Changed paths (14):

- `.github/workflows/studio-native-git.yml`
- `docs/GIT-WORKSPACE.md`
- `scripts/studio-native-git-postgres.mjs`
- `scripts/studio-native-git-workspace-browser.mjs`
- `scripts/studio-native-git-workspace-smoke.mjs`
- `studio/NATIVE-GIT.md`
- `studio/native-git-app.mjs`
- `studio/native-git-process.mjs`
- `studio/native-git-service.mjs`
- `studio/native-git-workspace-app.mjs`
- `studio/native-git-workspace-policy.mjs`
- `studio/native-git-workspace.mjs`
- `tests/studio-native-git-workspace-security.test.mjs`
- `tests/studio-native-git-workspace.test.mjs`

### PR208 — Organizations, teams and identity-bound invitations

Reviewed head: `63ff2d43fc0da07165a205fc7a0ef5f0c39b95e4`. Merge: `5f5726aeffe139af732401c4c525565c56676493`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49231967223); all 7 applicable
workflows passed at the selected final head.

Six FORCE RLS tables; three subjects/two organizations; replay/revocation/last-owner/CAS/resource/browser negatives.

Changed paths (10):

- `.github/workflows/studio-collaboration.yml`
- `docs/STUDIO-COLLABORATION.md`
- `scripts/studio-collaboration-browser.mjs`
- `scripts/studio-collaboration-postgres.mjs`
- `scripts/studio-collaboration-postgres.sh`
- `studio/collaboration-app.mjs`
- `studio/collaboration-client.mjs`
- `studio/collaboration-schema.sql`
- `studio/collaboration-store.mjs`
- `tests/studio-collaboration.test.mjs`

### PR207 — Private Account privacy-request ledger

Reviewed head: `9d7285dec4afe1423afe72fba3b1d90e2d99bbe1`. Merge: `2ea27de6a90b912a20fc36c46e74cdbdf8b8aef3`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49233090501); all5 applicable
workflows passed at the selected final head.

Actual SQLite/workerd/Chromium and disposable Auth; fresh MFA, create/status/cancel/metadata receipt, idempotency, logout ordering and retention.

Changed paths (14):

- `.github/workflows/account-local-auth.yml`
- `docs/ACCOUNT-PRIVACY-REQUESTS.md`
- `hosting/ACCOUNT-RELEASE.md`
- `hosting/account-center-pilot.css`
- `hosting/account-center-pilot.html`
- `hosting/account-center-pilot.mjs`
- `hosting/account-center-worker.mjs`
- `hosting/account-center-wrangler.example.jsonc`
- `hosting/account-privacy-requests.mjs`
- `hosting/account-server-session.mjs`
- `scripts/account-candidate-bundle.mjs`
- `scripts/account-local-auth-smoke.mjs`
- `scripts/account-privacy-runtime.mjs`
- `tests/account-privacy-requests.test.mjs`

### PR210 — Shared projects, issues, labels, milestones and board

Reviewed head: `347aa6ee6cc7d5d28292101d649fcfe73e78ac7d`. Merge: `6bd287b1af2bcbdc3707e9888445724b54f881f9`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49233923830); all 7 applicable
workflows passed at the selected final head.

Six FORCE RLS tables; real multi-user persistence, comments, assignees, search, revision conflicts, quotas/audit and browser.

Changed paths (10):

- `.github/workflows/studio-projects.yml`
- `docs/STUDIO-SHARED-PROJECTS.md`
- `scripts/studio-project-browser.mjs`
- `scripts/studio-project-postgres.mjs`
- `scripts/studio-project-postgres.sh`
- `studio/project-app.mjs`
- `studio/project-client.mjs`
- `studio/project-schema.sql`
- `studio/project-store.mjs`
- `tests/studio-project.test.mjs`

### PR211 — Private organization and team discussions

Reviewed head: `60fb881414428156c6fbc67c45e8a2208500e2dd`. Merge: `70aad0155ef739036074991e84093da465d73e0a`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49235061981); all 7 applicable
workflows passed at the selected final head.

Six FORCE RLS tables; persisted posts/replies, edits/tombstones, unread/mutes/reports, pagination, membership revocation and browser.

Changed paths (10):

- `.github/workflows/studio-discussion.yml`
- `docs/STUDIO-DISCUSSIONS.md`
- `scripts/studio-discussion-browser.mjs`
- `scripts/studio-discussion-postgres.mjs`
- `scripts/studio-discussion-postgres.sh`
- `studio/discussion-app.mjs`
- `studio/discussion-client.mjs`
- `studio/discussion-schema.sql`
- `studio/discussion-store.mjs`
- `tests/studio-discussion.test.mjs`

### PR213 — Private developer profiles and explicit public snapshots

Reviewed head: `52d9611f7d3b86fb14e4d606f1b82995baa79bc6`. Merge: `148e05c13897ea9e61916e32852f9d9d84c5c3ff`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49236179209); all8 applicable
workflows passed at the selected final head.

Two FORCE RLS tables; username ownership, private drafts, separate consented three-field projection, withdrawal, cookie-switch CAS and browser.

Changed paths (11):

- `.github/workflows/studio-profiles.yml`
- `docs/STUDIO-DEVELOPER-PROFILES.md`
- `scripts/studio-discussion-postgres.sh`
- `scripts/studio-profile-browser.mjs`
- `scripts/studio-profile-postgres.mjs`
- `scripts/studio-profile-postgres.sh`
- `studio/profile-app.mjs`
- `studio/profile-client.mjs`
- `studio/profile-schema.sql`
- `studio/profile-store.mjs`
- `tests/studio-profile.test.mjs`

### PR212 — Shared Native Git authorization and independent review

Reviewed head: `0b9b6b662f960d1f44091fd58cdff82a2b37689a`. Merge: `12f7ededbc7dc51d7ee0f5d25681003c644555b7`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49237384167); all8 applicable
workflows passed at the selected final head.

Six FORCE RLS ACL tables; actual actor/permission/grant/approval revocation, concurrent atomic merges, bounded conversation/audit, old-owner denial, Git and browser.

Changed paths (15):

- `.github/workflows/studio-native-collaboration.yml`
- `docs/STUDIO-NATIVE-COLLABORATION.md`
- `scripts/studio-native-collaboration-browser.mjs`
- `scripts/studio-native-collaboration-postgres.mjs`
- `scripts/studio-native-collaboration-postgres.sh`
- `studio/native-git-app.mjs`
- `studio/native-git-collaboration-app.mjs`
- `studio/native-git-collaboration-store.mjs`
- `studio/native-git-collaboration.mjs`
- `studio/native-git-collaboration.sql`
- `studio/native-git-export.mjs`
- `studio/native-git-review.mjs`
- `studio/native-git-service.mjs`
- `studio/native-git-workspace.mjs`
- `tests/studio-native-collaboration.test.mjs`

### PR215 — Composed private Studio backend and shared navigation

Reviewed head: `159b0fc25a6d12255ca0427ae05035dbc72de9dc`. Merge: `edc4583a524456b0b36bfdf8d0b22e42a97e7cf3`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49238198080); all8 applicable
workflows passed at the selected final head.

All eight schemas together, two verified pools, actual clone/browser, one membership removal across projects/chat/Git, shutdown/NOLOGIN/data retention.

Changed paths (9):

- `.github/workflows/studio-product-integration.yml`
- `docs/STUDIO-PRODUCT-BACKEND.md`
- `scripts/studio-discussion-postgres.sh`
- `scripts/studio-product-integration-browser.mjs`
- `scripts/studio-product-integration-postgres.mjs`
- `scripts/studio-product-integration-postgres.sh`
- `studio/product-backend.mjs`
- `studio/product-navigation.mjs`
- `tests/studio-product-backend.test.mjs`

### PR218 — Bounded full-object publication inventory and source classification

Reviewed head: `07dc68e97f534502507594785a83e10eb89d1e5a`. Merge: `557ca6cd9007e41dfaed4717ad479b4c47b7cfad`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49239414820); all9 applicable
workflows passed at the selected final head.

Actual Git history/binary/unreachable-object negatives; strict immutable historical-scanner SHA256 review, full audit7/7 no skips and no findings.

Changed paths (5):

- `scripts/credential-history-audit.mjs`
- `studio/native-git-process.mjs`
- `studio/native-git-public-scan.mjs`
- `tests/credential-history-audit.test.mjs`
- `tests/studio-native-git-public-scan.test.mjs`

### PR216 — Lost-authenticator private request intake

Reviewed head: `0387739e147c29b3f2a3e290f313c6b42a5b1328`. Merge: `be92d13e42a77cbe6d02addc73c3fc086b76aebf`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49240378693); all6 applicable
workflows passed at the selected final head.

Fresh email/CAPTCHA proof, confirmed temporary-session removal, private SQLite/workerd persistence, actual Auth OTP/replay/TOTP boundary, browser and4/5/6-module rollback.

Changed paths (15):

- `.github/workflows/account-local-auth.yml`
- `docs/ACCOUNT-LOST-FACTOR-REQUESTS.md`
- `hosting/ACCOUNT-RELEASE.md`
- `hosting/account-center-pilot.css`
- `hosting/account-center-pilot.html`
- `hosting/account-center-pilot.mjs`
- `hosting/account-center-worker.mjs`
- `hosting/account-center-wrangler.example.jsonc`
- `hosting/account-recovery-requests.mjs`
- `hosting/account-server-session.mjs`
- `scripts/account-candidate-bundle.mjs`
- `scripts/account-local-auth-smoke.mjs`
- `scripts/account-recovery-request-runtime.mjs`
- `tests/account-pilot-release.test.mjs`
- `tests/account-recovery-requests.test.mjs`

### PR217 — Exact-source site CI and signed Chromium dependency isolation

Reviewed head: `9a8ee52c39da47185cbcda75e38432ec80f26549`. Merge: `fcb484de22532c7db1ed51f6cdccdc7fdf5238ad`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49241429212); all5 applicable
workflows passed at the selected final head.

Actual site job151488641770 and Account Auth job151488639011 passed; three reviewed blobs/modes, no gate skipped

Changed paths (3):

- `.github/workflows/site-validation.yml`
- `docs/CI-BROWSER-DEPENDENCIES.md`
- `scripts/ci-browser-dependencies.sh`

### PR219 — Private canonical Git drafts, branch creation, autosave, staging and atomic commits

Reviewed head: `71a8511eef0c4484ea93c04a68080d3db2b52654`. Merge: `93079c130277ad3ee53a646365867f9ce59b9ef7`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49242321389); all 10 applicable
workflows passed at the selected final head.

7/7 Node/Git; actual PostgreSQL 17, HTTPS Git, Chromium, three identities/two organizations, quota/concurrency/rollback/held-response data-loss regression

Changed paths (15):

- `.github/workflows/studio-native-draft.yml`
- `docs/STUDIO-CANONICAL-GIT-DRAFTS.md`
- `scripts/studio-native-draft-browser.mjs`
- `scripts/studio-native-draft-postgres.mjs`
- `scripts/studio-native-draft-postgres.sh`
- `studio/native-git-collaboration-store.mjs`
- `studio/native-git-draft-action.mjs`
- `studio/native-git-draft-app.mjs`
- `studio/native-git-draft-client.mjs`
- `studio/native-git-draft-policy.mjs`
- `studio/native-git-draft-store.mjs`
- `studio/native-git-draft.sql`
- `studio/native-git-process.mjs`
- `tests/studio-native-git-draft-process.test.mjs`
- `tests/studio-native-git-draft.test.mjs`

### PR220 — Explicit immutable public Git snapshots, strict owner disclosure, anonymous clone/fetch and withdrawal

Reviewed head: `6f0a04560e5b0ba1a8929d1c5105b893e6f17f06`. Merge: `839dfd1cd9aa3a583e51b8353f31642db5825481`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49243391916); all11 applicable
workflows passed at the selected final head.

9/9 Node/Git; actual PG17/TLS/Git/Chromium, 60-second timeout, quotas, concurrency, independent reviews; public gate remains off

Changed paths (11):

- `.github/workflows/studio-public-git.yml`
- `docs/STUDIO-PUBLIC-GIT-SNAPSHOTS.md`
- `scripts/studio-native-git-public-browser.mjs`
- `scripts/studio-native-git-public-postgres.mjs`
- `scripts/studio-native-git-public-postgres.sh`
- `studio/native-git-public-app.mjs`
- `studio/native-git-public-client.mjs`
- `studio/native-git-public-schema.sql`
- `studio/native-git-public-service.mjs`
- `studio/native-git-public-store.mjs`
- `tests/studio-native-git-public.test.mjs`

### PR221 — Private activity inbox and persistent read state

Reviewed head: `d495d2838f38af5621a0589cd6a227e72001fca6`. Merge: `9babe3f84505516c65e09c829a27aeeb06f42359`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49244490110); all 7 applicable
workflows passed at the selected final head.

7/7 unit tests; actual PostgreSQL 17/Chromium capacity 32768, current scope, final-live rollback, retained work, three languages and read-state persistence

Changed paths (10):

- `.github/workflows/studio-inbox.yml`
- `docs/STUDIO-ACTIVITY-INBOX.md`
- `scripts/studio-inbox-browser.mjs`
- `scripts/studio-inbox-postgres.mjs`
- `scripts/studio-inbox-postgres.sh`
- `studio/inbox-app.mjs`
- `studio/inbox-client.mjs`
- `studio/inbox-schema.sql`
- `studio/inbox-store.mjs`
- `tests/studio-inbox.test.mjs`

### PR223 — Private original Git bundle import with actor-bound retry receipts

Reviewed head: `1e08bf9fd6f54132f694df894ef998599eb7b38c`. Merge: `470293273ca0f63c51bff95d64c8ec0856b91c1e`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49245922798); all 12 applicable
workflows passed at the selected final head.

6/6 Node/real Git; actual PG17/TLS/Chromium, original binary/history/OIDs, A-to-B switch denial, current membership, duplicate replay, quota race and retained-data rollback

Changed paths (11):

- `.github/workflows/studio-native-import.yml`
- `docs/STUDIO-NATIVE-GIT-IMPORT.md`
- `scripts/studio-native-import-browser.mjs`
- `scripts/studio-native-import-postgres.mjs`
- `scripts/studio-native-import-postgres.sh`
- `studio/native-git-import-app.mjs`
- `studio/native-git-import-client.mjs`
- `studio/native-git-import-store.mjs`
- `studio/native-git-import.mjs`
- `studio/native-git-import.sql`
- `tests/studio-native-git-import.test.mjs`

### PR222 — Combined canonical editor/import, immutable public snapshots and private activity inbox

Reviewed head: `04baa550b5a7d1b28a7a380f9a04fb47f751d426`. Merge: `e1f603033a8569860e3d9c5db28e51a3b724808b`.
[Actual primary workflow](https://github.com/Khayom1/Veyrost/actions/runs/49246857391); all 7 applicable
workflows passed at the selected final head.

7/7 focused tests; actual PG17/TLS/Git/Chromium58 FORCE RLS tables/12schemas, binary original import, browser commit, private/anonymous clone, current revocation and retained-data three-pool rollback

Changed paths (7):

- `.github/workflows/studio-product-integration.yml`
- `docs/STUDIO-PRODUCT-BACKEND.md`
- `scripts/studio-product-integration-browser.mjs`
- `scripts/studio-product-integration-postgres.mjs`
- `studio/product-backend.mjs`
- `studio/product-navigation.mjs`
- `tests/studio-product-backend.test.mjs`


## Complete distinct changed-path inventory

The source entries are the actual GitHub comparison from the initial main
to the verified feature checkpoint, independently matched against complete
Git trees by path, blob SHA and mode. The eight documentation entries are
this narrowly scoped follow-up. Links identify repository files, not live
deployed features.

| Path | Change | Source PRs |
| --- | --- | --- |
| [.github/workflows/account-local-auth.yml](../.github/workflows/account-local-auth.yml) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [.github/workflows/site-validation.yml](../.github/workflows/site-validation.yml) | modified | [#217](https://github.com/Khayom1/Veyrost/pull/217) |
| [.github/workflows/studio-collaboration.yml](../.github/workflows/studio-collaboration.yml) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [.github/workflows/studio-discussion.yml](../.github/workflows/studio-discussion.yml) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [.github/workflows/studio-inbox.yml](../.github/workflows/studio-inbox.yml) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [.github/workflows/studio-native-collaboration.yml](../.github/workflows/studio-native-collaboration.yml) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [.github/workflows/studio-native-draft.yml](../.github/workflows/studio-native-draft.yml) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [.github/workflows/studio-native-git.yml](../.github/workflows/studio-native-git.yml) | modified | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [.github/workflows/studio-native-import.yml](../.github/workflows/studio-native-import.yml) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [.github/workflows/studio-product-integration.yml](../.github/workflows/studio-product-integration.yml) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [.github/workflows/studio-profiles.yml](../.github/workflows/studio-profiles.yml) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [.github/workflows/studio-projects.yml](../.github/workflows/studio-projects.yml) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [.github/workflows/studio-public-git.yml](../.github/workflows/studio-public-git.yml) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [AGENTS.md](../AGENTS.md) | documentation modified | This documentation update |
| [docs/ACCOUNT-LOST-FACTOR-REQUESTS.md](../docs/ACCOUNT-LOST-FACTOR-REQUESTS.md) | added | [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [docs/ACCOUNT-PRIVACY-REQUESTS.md](../docs/ACCOUNT-PRIVACY-REQUESTS.md) | added | [#207](https://github.com/Khayom1/Veyrost/pull/207) |
| [docs/ADVANCED-ENGINEERING-20261214.md](../docs/ADVANCED-ENGINEERING-20261214.md) | documentation added | This documentation update |
| [docs/CI-BROWSER-DEPENDENCIES.md](../docs/CI-BROWSER-DEPENDENCIES.md) | added | [#217](https://github.com/Khayom1/Veyrost/pull/217) |
| [docs/EDGE-PARITY-20261214.json](../docs/EDGE-PARITY-20261214.json) | documentation added | This documentation update |
| [docs/GIT-WORKSPACE.md](../docs/GIT-WORKSPACE.md) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [docs/OPEN-PR-RECONCILIATION-20261214.md](../docs/OPEN-PR-RECONCILIATION-20261214.md) | documentation modified | This documentation update |
| [docs/STUDIO-ACTIVITY-INBOX.md](../docs/STUDIO-ACTIVITY-INBOX.md) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [docs/STUDIO-CANONICAL-GIT-DRAFTS.md](../docs/STUDIO-CANONICAL-GIT-DRAFTS.md) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [docs/STUDIO-CAPABILITIES-20261214.md](../docs/STUDIO-CAPABILITIES-20261214.md) | documentation modified | This documentation update |
| [docs/STUDIO-COLLABORATION.md](../docs/STUDIO-COLLABORATION.md) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [docs/STUDIO-DEVELOPER-PROFILES.md](../docs/STUDIO-DEVELOPER-PROFILES.md) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [docs/STUDIO-DISCUSSIONS.md](../docs/STUDIO-DISCUSSIONS.md) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [docs/STUDIO-NATIVE-COLLABORATION.md](../docs/STUDIO-NATIVE-COLLABORATION.md) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [docs/STUDIO-NATIVE-GIT-IMPORT.md](../docs/STUDIO-NATIVE-GIT-IMPORT.md) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [docs/STUDIO-PRODUCT-BACKEND.md](../docs/STUDIO-PRODUCT-BACKEND.md) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [docs/STUDIO-PUBLIC-GIT-SNAPSHOTS.md](../docs/STUDIO-PUBLIC-GIT-SNAPSHOTS.md) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [docs/STUDIO-SHARED-PROJECTS.md](../docs/STUDIO-SHARED-PROJECTS.md) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [hosting/account-center-pilot.css](../hosting/account-center-pilot.css) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/account-center-pilot.html](../hosting/account-center-pilot.html) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/account-center-pilot.mjs](../hosting/account-center-pilot.mjs) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/account-center-worker.mjs](../hosting/account-center-worker.mjs) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/account-center-wrangler.example.jsonc](../hosting/account-center-wrangler.example.jsonc) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/account-privacy-requests.mjs](../hosting/account-privacy-requests.mjs) | added | [#207](https://github.com/Khayom1/Veyrost/pull/207) |
| [hosting/account-recovery-requests.mjs](../hosting/account-recovery-requests.mjs) | added | [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/ACCOUNT-RELEASE.md](../hosting/ACCOUNT-RELEASE.md) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/account-server-session.mjs](../hosting/account-server-session.mjs) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [hosting/README.md](../hosting/README.md) | documentation modified | This documentation update |
| [PROJECT-STATUS.md](../PROJECT-STATUS.md) | documentation modified | This documentation update |
| [scripts/account-candidate-bundle.mjs](../scripts/account-candidate-bundle.mjs) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [scripts/account-local-auth-smoke.mjs](../scripts/account-local-auth-smoke.mjs) | modified | [#207](https://github.com/Khayom1/Veyrost/pull/207), [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [scripts/account-privacy-runtime.mjs](../scripts/account-privacy-runtime.mjs) | added | [#207](https://github.com/Khayom1/Veyrost/pull/207) |
| [scripts/account-recovery-request-runtime.mjs](../scripts/account-recovery-request-runtime.mjs) | added | [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [scripts/ci-browser-dependencies.sh](../scripts/ci-browser-dependencies.sh) | added | [#217](https://github.com/Khayom1/Veyrost/pull/217) |
| [scripts/credential-history-audit.mjs](../scripts/credential-history-audit.mjs) | modified | [#218](https://github.com/Khayom1/Veyrost/pull/218) |
| [scripts/studio-collaboration-browser.mjs](../scripts/studio-collaboration-browser.mjs) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [scripts/studio-collaboration-postgres.mjs](../scripts/studio-collaboration-postgres.mjs) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [scripts/studio-collaboration-postgres.sh](../scripts/studio-collaboration-postgres.sh) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [scripts/studio-discussion-browser.mjs](../scripts/studio-discussion-browser.mjs) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [scripts/studio-discussion-postgres.mjs](../scripts/studio-discussion-postgres.mjs) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [scripts/studio-discussion-postgres.sh](../scripts/studio-discussion-postgres.sh) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211), [#213](https://github.com/Khayom1/Veyrost/pull/213), [#215](https://github.com/Khayom1/Veyrost/pull/215) |
| [scripts/studio-inbox-browser.mjs](../scripts/studio-inbox-browser.mjs) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [scripts/studio-inbox-postgres.mjs](../scripts/studio-inbox-postgres.mjs) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [scripts/studio-inbox-postgres.sh](../scripts/studio-inbox-postgres.sh) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [scripts/studio-native-collaboration-browser.mjs](../scripts/studio-native-collaboration-browser.mjs) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [scripts/studio-native-collaboration-postgres.mjs](../scripts/studio-native-collaboration-postgres.mjs) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [scripts/studio-native-collaboration-postgres.sh](../scripts/studio-native-collaboration-postgres.sh) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [scripts/studio-native-draft-browser.mjs](../scripts/studio-native-draft-browser.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [scripts/studio-native-draft-postgres.mjs](../scripts/studio-native-draft-postgres.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [scripts/studio-native-draft-postgres.sh](../scripts/studio-native-draft-postgres.sh) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [scripts/studio-native-git-postgres.mjs](../scripts/studio-native-git-postgres.mjs) | modified | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [scripts/studio-native-git-public-browser.mjs](../scripts/studio-native-git-public-browser.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [scripts/studio-native-git-public-postgres.mjs](../scripts/studio-native-git-public-postgres.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [scripts/studio-native-git-public-postgres.sh](../scripts/studio-native-git-public-postgres.sh) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [scripts/studio-native-git-workspace-browser.mjs](../scripts/studio-native-git-workspace-browser.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [scripts/studio-native-git-workspace-smoke.mjs](../scripts/studio-native-git-workspace-smoke.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [scripts/studio-native-import-browser.mjs](../scripts/studio-native-import-browser.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [scripts/studio-native-import-postgres.mjs](../scripts/studio-native-import-postgres.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [scripts/studio-native-import-postgres.sh](../scripts/studio-native-import-postgres.sh) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [scripts/studio-product-integration-browser.mjs](../scripts/studio-product-integration-browser.mjs) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [scripts/studio-product-integration-postgres.mjs](../scripts/studio-product-integration-postgres.mjs) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [scripts/studio-product-integration-postgres.sh](../scripts/studio-product-integration-postgres.sh) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215) |
| [scripts/studio-profile-browser.mjs](../scripts/studio-profile-browser.mjs) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [scripts/studio-profile-postgres.mjs](../scripts/studio-profile-postgres.mjs) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [scripts/studio-profile-postgres.sh](../scripts/studio-profile-postgres.sh) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [scripts/studio-project-browser.mjs](../scripts/studio-project-browser.mjs) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [scripts/studio-project-postgres.mjs](../scripts/studio-project-postgres.mjs) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [scripts/studio-project-postgres.sh](../scripts/studio-project-postgres.sh) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [studio/ACCEPTANCE.md](../studio/ACCEPTANCE.md) | documentation modified | This documentation update |
| [studio/collaboration-app.mjs](../studio/collaboration-app.mjs) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [studio/collaboration-client.mjs](../studio/collaboration-client.mjs) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [studio/collaboration-schema.sql](../studio/collaboration-schema.sql) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [studio/collaboration-store.mjs](../studio/collaboration-store.mjs) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [studio/discussion-app.mjs](../studio/discussion-app.mjs) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [studio/discussion-client.mjs](../studio/discussion-client.mjs) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [studio/discussion-schema.sql](../studio/discussion-schema.sql) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [studio/discussion-store.mjs](../studio/discussion-store.mjs) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [studio/inbox-app.mjs](../studio/inbox-app.mjs) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [studio/inbox-client.mjs](../studio/inbox-client.mjs) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [studio/inbox-schema.sql](../studio/inbox-schema.sql) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [studio/inbox-store.mjs](../studio/inbox-store.mjs) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [studio/native-git-app.mjs](../studio/native-git-app.mjs) | modified | [#206](https://github.com/Khayom1/Veyrost/pull/206), [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-collaboration-app.mjs](../studio/native-git-collaboration-app.mjs) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-collaboration-store.mjs](../studio/native-git-collaboration-store.mjs) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212), [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-collaboration.mjs](../studio/native-git-collaboration.mjs) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-collaboration.sql](../studio/native-git-collaboration.sql) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-draft-action.mjs](../studio/native-git-draft-action.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-draft-app.mjs](../studio/native-git-draft-app.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-draft-client.mjs](../studio/native-git-draft-client.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-draft-policy.mjs](../studio/native-git-draft-policy.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-draft-store.mjs](../studio/native-git-draft-store.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-draft.sql](../studio/native-git-draft.sql) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-export.mjs](../studio/native-git-export.mjs) | modified | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-import-app.mjs](../studio/native-git-import-app.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [studio/native-git-import-client.mjs](../studio/native-git-import-client.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [studio/native-git-import-store.mjs](../studio/native-git-import-store.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [studio/native-git-import.mjs](../studio/native-git-import.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [studio/native-git-import.sql](../studio/native-git-import.sql) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [studio/native-git-process.mjs](../studio/native-git-process.mjs) | modified | [#206](https://github.com/Khayom1/Veyrost/pull/206), [#218](https://github.com/Khayom1/Veyrost/pull/218), [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [studio/native-git-public-app.mjs](../studio/native-git-public-app.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [studio/native-git-public-client.mjs](../studio/native-git-public-client.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [studio/native-git-public-scan.mjs](../studio/native-git-public-scan.mjs) | added | [#218](https://github.com/Khayom1/Veyrost/pull/218) |
| [studio/native-git-public-schema.sql](../studio/native-git-public-schema.sql) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [studio/native-git-public-service.mjs](../studio/native-git-public-service.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [studio/native-git-public-store.mjs](../studio/native-git-public-store.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [studio/native-git-review.mjs](../studio/native-git-review.mjs) | modified | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-service.mjs](../studio/native-git-service.mjs) | modified | [#206](https://github.com/Khayom1/Veyrost/pull/206), [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/native-git-workspace-app.mjs](../studio/native-git-workspace-app.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [studio/native-git-workspace-policy.mjs](../studio/native-git-workspace-policy.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [studio/native-git-workspace.mjs](../studio/native-git-workspace.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206), [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [studio/NATIVE-GIT.md](../studio/NATIVE-GIT.md) | modified | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [studio/product-backend.mjs](../studio/product-backend.mjs) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [studio/product-navigation.mjs](../studio/product-navigation.mjs) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [studio/profile-app.mjs](../studio/profile-app.mjs) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [studio/profile-client.mjs](../studio/profile-client.mjs) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [studio/profile-schema.sql](../studio/profile-schema.sql) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [studio/profile-store.mjs](../studio/profile-store.mjs) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [studio/project-app.mjs](../studio/project-app.mjs) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [studio/project-client.mjs](../studio/project-client.mjs) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [studio/project-schema.sql](../studio/project-schema.sql) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [studio/project-store.mjs](../studio/project-store.mjs) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |
| [tests/account-pilot-release.test.mjs](../tests/account-pilot-release.test.mjs) | modified | [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [tests/account-privacy-requests.test.mjs](../tests/account-privacy-requests.test.mjs) | added | [#207](https://github.com/Khayom1/Veyrost/pull/207) |
| [tests/account-recovery-requests.test.mjs](../tests/account-recovery-requests.test.mjs) | added | [#216](https://github.com/Khayom1/Veyrost/pull/216) |
| [tests/credential-history-audit.test.mjs](../tests/credential-history-audit.test.mjs) | modified | [#218](https://github.com/Khayom1/Veyrost/pull/218) |
| [tests/studio-collaboration.test.mjs](../tests/studio-collaboration.test.mjs) | added | [#208](https://github.com/Khayom1/Veyrost/pull/208) |
| [tests/studio-discussion.test.mjs](../tests/studio-discussion.test.mjs) | added | [#211](https://github.com/Khayom1/Veyrost/pull/211) |
| [tests/studio-inbox.test.mjs](../tests/studio-inbox.test.mjs) | added | [#221](https://github.com/Khayom1/Veyrost/pull/221) |
| [tests/studio-native-collaboration.test.mjs](../tests/studio-native-collaboration.test.mjs) | added | [#212](https://github.com/Khayom1/Veyrost/pull/212) |
| [tests/studio-native-git-draft-process.test.mjs](../tests/studio-native-git-draft-process.test.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [tests/studio-native-git-draft.test.mjs](../tests/studio-native-git-draft.test.mjs) | added | [#219](https://github.com/Khayom1/Veyrost/pull/219) |
| [tests/studio-native-git-import.test.mjs](../tests/studio-native-git-import.test.mjs) | added | [#223](https://github.com/Khayom1/Veyrost/pull/223) |
| [tests/studio-native-git-public-scan.test.mjs](../tests/studio-native-git-public-scan.test.mjs) | added | [#218](https://github.com/Khayom1/Veyrost/pull/218) |
| [tests/studio-native-git-public.test.mjs](../tests/studio-native-git-public.test.mjs) | added | [#220](https://github.com/Khayom1/Veyrost/pull/220) |
| [tests/studio-native-git-workspace-security.test.mjs](../tests/studio-native-git-workspace-security.test.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [tests/studio-native-git-workspace.test.mjs](../tests/studio-native-git-workspace.test.mjs) | added | [#206](https://github.com/Khayom1/Veyrost/pull/206) |
| [tests/studio-product-backend.test.mjs](../tests/studio-product-backend.test.mjs) | added | [#215](https://github.com/Khayom1/Veyrost/pull/215), [#222](https://github.com/Khayom1/Veyrost/pull/222) |
| [tests/studio-profile.test.mjs](../tests/studio-profile.test.mjs) | added | [#213](https://github.com/Khayom1/Veyrost/pull/213) |
| [tests/studio-project.test.mjs](../tests/studio-project.test.mjs) | added | [#210](https://github.com/Khayom1/Veyrost/pull/210) |

## Further work

Ordinary Pro/ChatGPT source work remains for branch rename/delete, tags and
releases, conflict UI, repository deletion/retention, issue-Git links,
repository discussions/DM/delivery, profile avatar/activity, native-Git Pages
and complete provider dispatch/credential lifecycle. These are not
misclassified as impossible without Codex.

An approved full executor is needed for host-level installation/isolation
and browser/terminal acceptance where hosted Actions cannot reach the
actual approved target. A signed-in Work/browser session is needed for
Dashboard operations unavailable to the connectors. The owner's private
restore custody, policy decisions and eventual release approval remain
distinct. No credential, archive or key is requested in chat.
