# Open pull request triage — 2026-12-13

> Fixed historical review matrix; preserved as a regression fixture. This is not the live PR queue. PRs #173, #174 and #176–184 are now merged at the reviewed main baseline. Do not execute old handoffs or close a predecessor solely because a successor merged. Recheck exact changed paths, residual behavior and current tests before any closure. See [current company status](../PROJECT-STATUS.md).

Baseline main f74344183d246221995919eef8d1e380908ee81a. Open PR inventory from GitHub and changed-path lists were inspected. No PR is closed or merged by this review. A commit ancestor is evidence of retained history, not proof of current behavioral equivalence; compare the final blobs and tests before closing. Source candidates may contain retired architecture or sensitive historical material; do not replay or merge them wholesale.

## Verified commit relationships
| Source PR | Successor / evidence | Recommendation |
| --- | --- | --- |
| #166, #170 | #173; GitHub compare shows 0 behind each, 64 and 61 ahead respectively; current #173 e6cf4d2 | Retained history; keep open until #173 reviewed, remaining behaviors verified and successor accepted. |
| #163 | #173 diverged (560 behind, 138 ahead when #163 is base). #163 has 350 changed paths; [handoff](https://github.com/Khayom1/Veyrost/blob/e6cf4d2dacfaeb6b995493234d5ca5d430171054/PROJECT-STATUS.md) identifies selective Edge/request deadline, Auth/proxy, UI and order reconciliation gaps. | Partially integrated, remaining engineering required; do not close or merge wholesale. |
| #161, #162 | #161 ancestor of #162 (+5), #162 ancestor of #163 (+44), 0 behind each | Historical successors; retain pending selective #163 review, not ready for independent merge. |
| #153, #156, #157 | #153 → #156 (+5) → #157 (+13) → #158 (+24), 0 behind each | Superseded history; compare final Portal candidate behavior against current corporate architecture. |
| #152 | #153 diverged (7 behind/7 ahead) | Not proven superseded; selective file comparison required. |
| #148, #151, #154, #155 | #148 → #151 (+5) → #154 (+4) → #155 (+7) → #159 (+7), 0 behind each | Superseded Studio history; retain until Studio successor is validated independently. |
| #138 | #140 (+4, 0 behind) | Retained cloud repository history; verify in Studio successor. |
| #131 | #142 (+5, 0 behind) | Retained webhook history; verify deadline/idempotency tests. |
| #102, #104 | #102 → #104 (+3) → #105 (+3), 0 behind each | Retained Studio history; validate successor paths. |
| #44 | #45 (+10, 0 behind) | Retained schema history; no schema changes authorized. |
| #173 | 63 changed paths; exact-head 8 workflows passed; main is ancestor (102 ahead, 0 behind). | Active independent engineering candidate; keep draft. |

## Remaining inventory — changed paths, not closure authority
The following groups have path counts from GitHub, but no proven final equivalence or exhaustive content-level classification. Retain for selective review.

- Portal / corporate and search: #158 (113), #150 (7), #149 (96), #147 (96), #144 (96), #137 (97), #136 (2), #135 (10), #133 (11), #130 (10), #129 (5), #125 (3), #121 (4), #120 (4), #119 (6), #116 (10), #72 (2), #69 (1), #66 (1), #65 (4), #60 (14), #59 (13), #54 (3), #53 (3), #48 (13). Do not restore older corporate copy or privacy changes. Compare canonical routes, metadata, tests and three languages against #171/#172 and current main.
- Studio / project engineering: #159 (121), #145 (114), #143 (5), #142 (4), #141 (23), #140 (4), #134 (44), #132 (7), #127 (20), #124 (5), #107 (40), #106 (4), #105 (4), #103 (3), #95 (1), #94 (2), #91 (5). Product-specific review; no evidence of current release readiness.
- Account / order / schema / security / legacy: #62 (15), #57 (1), #56 (1), #55 (7), #51 (4), #50 (2), #46 (2), #45 (3), #43 (3), #40 (3), #38 (10), #33 (2), #28 (44), #24 (2), #20 (1), #19 (8), #15 (1), #11 (21). Confirm whether protections and tests exist on main or #173; preserve existing customer access and pause. Retired operations structures do not assign new work.

No closure is recommended solely from these path counts or commit ancestry. For any proposed closure compare source PR changed paths with current main and designated successor, inspect conflicts and deleted files, identify missing behavior and tests, verify exact-head checks and obtain owner review. This branch is documentation-only and does not settle product engineering.

## Complete changed-path identity matrix (79 pre-existing open PRs)

GitHub PR changed paths compared against non-truncated recursive trees at the fixed heads below. For PRs up to 100 paths, the PR file API's blob SHA was compared with each target; removed paths must be absent, renamed paths must have the old path absent. For larger PRs, the full filename list and source-head tree were compared; absence counts as a match for a deleted path, with rename identity requiring a separate review. Counts are exact path-state matches, not percentages of functionality or proof of merge. Candidate self-matches are shown for completeness. No exact full match with main was observed. A zero means no identical changed path, not proof a feature is missing. The matrix includes the 79 PRs open at the start of this review and excludes this documentation PR.

Targets: main `f74344183d246221995919eef8d1e380908ee81a`; #173 `e6cf4d2dacfaeb6b995493234d5ca5d430171054`; #158 `2b584165b349de63ad25fe5a3a174b1af6228c0e`; #159 `7fe99ffb53859bbac89aee60eb7872eb74479307`; #163 `e59043548c3e19814497a9eca73ec9c0eead9a7a`.

| PR | Paths | main | #173 | #158 | #159 | #163 | Recommendation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| [#173](https://github.com/Khayom1/Veyrost/pull/173) | 63 | 0 | 63 | 0 | 0 | 0 | Candidate; keep |
| [#170](https://github.com/Khayom1/Veyrost/pull/170) | 20 | 0 | 17 | 0 | 0 | 0 | Successor ancestry; check differences |
| [#166](https://github.com/Khayom1/Veyrost/pull/166) | 37 | 0 | 36 | 0 | 0 | 0 | Successor ancestry; check differences |
| [#163](https://github.com/Khayom1/Veyrost/pull/163) | 350 | 43 | 43 | 90 | 96 | 350 | Candidate; keep |
| [#162](https://github.com/Khayom1/Veyrost/pull/162) | 308 | 2 | 2 | 93 | 98 | 287 | Successor ancestry; check differences |
| [#161](https://github.com/Khayom1/Veyrost/pull/161) | 299 | 2 | 2 | 93 | 98 | 271 | Successor ancestry; check differences |
| [#159](https://github.com/Khayom1/Veyrost/pull/159) | 121 | 0 | 0 | 0 | 121 | 96 | Candidate; keep |
| [#158](https://github.com/Khayom1/Veyrost/pull/158) | 113 | 0 | 0 | 113 | 0 | 90 | Candidate; keep |
| [#157](https://github.com/Khayom1/Veyrost/pull/157) | 101 | 0 | 0 | 65 | 0 | 46 | Successor ancestry; check differences |
| [#156](https://github.com/Khayom1/Veyrost/pull/156) | 101 | 0 | 0 | 65 | 0 | 46 | Successor ancestry; check differences |
| [#155](https://github.com/Khayom1/Veyrost/pull/155) | 121 | 0 | 0 | 0 | 117 | 95 | Successor ancestry; check differences |
| [#154](https://github.com/Khayom1/Veyrost/pull/154) | 118 | 0 | 0 | 0 | 109 | 90 | Successor ancestry; check differences |
| [#153](https://github.com/Khayom1/Veyrost/pull/153) | 101 | 0 | 0 | 65 | 0 | 46 | Successor ancestry; check differences |
| [#152](https://github.com/Khayom1/Veyrost/pull/152) | 101 | 0 | 0 | 65 | 0 | 46 | Partial exact match; reconcile |
| [#151](https://github.com/Khayom1/Veyrost/pull/151) | 117 | 0 | 0 | 0 | 99 | 83 | Successor ancestry; check differences |
| [#150](https://github.com/Khayom1/Veyrost/pull/150) | 7 | 0 | 0 | 5 | 0 | 5 | Partial exact match; reconcile |
| [#149](https://github.com/Khayom1/Veyrost/pull/149) | 96 | 0 | 0 | 58 | 0 | 40 | Partial exact match; reconcile |
| [#148](https://github.com/Khayom1/Veyrost/pull/148) | 114 | 0 | 0 | 0 | 93 | 78 | Successor ancestry; check differences |
| [#147](https://github.com/Khayom1/Veyrost/pull/147) | 96 | 0 | 0 | 58 | 0 | 40 | Partial exact match; reconcile |
| [#145](https://github.com/Khayom1/Veyrost/pull/145) | 114 | 0 | 0 | 0 | 91 | 76 | Partial exact match; reconcile |
| [#144](https://github.com/Khayom1/Veyrost/pull/144) | 96 | 0 | 0 | 56 | 0 | 40 | Partial exact match; reconcile |
| [#143](https://github.com/Khayom1/Veyrost/pull/143) | 5 | 0 | 0 | 0 | 3 | 2 | Partial exact match; reconcile |
| [#142](https://github.com/Khayom1/Veyrost/pull/142) | 4 | 0 | 0 | 0 | 2 | 1 | Partial exact match; reconcile |
| [#141](https://github.com/Khayom1/Veyrost/pull/141) | 23 | 0 | 0 | 0 | 8 | 8 | Partial exact match; reconcile |
| [#140](https://github.com/Khayom1/Veyrost/pull/140) | 4 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#138](https://github.com/Khayom1/Veyrost/pull/138) | 14 | 0 | 0 | 0 | 8 | 8 | Successor ancestry; check differences |
| [#137](https://github.com/Khayom1/Veyrost/pull/137) | 97 | 0 | 0 | 55 | 1 | 41 | Partial exact match; reconcile |
| [#136](https://github.com/Khayom1/Veyrost/pull/136) | 2 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#135](https://github.com/Khayom1/Veyrost/pull/135) | 10 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#134](https://github.com/Khayom1/Veyrost/pull/134) | 44 | 0 | 0 | 0 | 40 | 36 | Partial exact match; reconcile |
| [#133](https://github.com/Khayom1/Veyrost/pull/133) | 11 | 0 | 0 | 8 | 0 | 8 | Partial exact match; reconcile |
| [#132](https://github.com/Khayom1/Veyrost/pull/132) | 7 | 0 | 0 | 0 | 3 | 3 | Partial exact match; reconcile |
| [#131](https://github.com/Khayom1/Veyrost/pull/131) | 6 | 0 | 0 | 0 | 3 | 3 | Successor ancestry; check differences |
| [#130](https://github.com/Khayom1/Veyrost/pull/130) | 10 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#129](https://github.com/Khayom1/Veyrost/pull/129) | 5 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#127](https://github.com/Khayom1/Veyrost/pull/127) | 20 | 0 | 0 | 0 | 15 | 12 | Partial exact match; reconcile |
| [#125](https://github.com/Khayom1/Veyrost/pull/125) | 3 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#124](https://github.com/Khayom1/Veyrost/pull/124) | 5 | 0 | 0 | 0 | 3 | 3 | Partial exact match; reconcile |
| [#121](https://github.com/Khayom1/Veyrost/pull/121) | 4 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#120](https://github.com/Khayom1/Veyrost/pull/120) | 4 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#119](https://github.com/Khayom1/Veyrost/pull/119) | 6 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#116](https://github.com/Khayom1/Veyrost/pull/116) | 10 | 2 | 2 | 0 | 0 | 0 | Partial exact match; reconcile |
| [#107](https://github.com/Khayom1/Veyrost/pull/107) | 40 | 0 | 0 | 0 | 30 | 25 | Partial exact match; reconcile |
| [#106](https://github.com/Khayom1/Veyrost/pull/106) | 4 | 0 | 0 | 0 | 3 | 1 | Partial exact match; reconcile |
| [#105](https://github.com/Khayom1/Veyrost/pull/105) | 4 | 0 | 0 | 0 | 1 | 1 | Partial exact match; reconcile |
| [#104](https://github.com/Khayom1/Veyrost/pull/104) | 4 | 0 | 0 | 0 | 1 | 1 | Successor ancestry; check differences |
| [#103](https://github.com/Khayom1/Veyrost/pull/103) | 3 | 0 | 0 | 0 | 2 | 1 | Partial exact match; reconcile |
| [#102](https://github.com/Khayom1/Veyrost/pull/102) | 5 | 0 | 0 | 0 | 1 | 1 | Successor ancestry; check differences |
| [#95](https://github.com/Khayom1/Veyrost/pull/95) | 1 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#94](https://github.com/Khayom1/Veyrost/pull/94) | 2 | 0 | 0 | 0 | 1 | 1 | Partial exact match; reconcile |
| [#91](https://github.com/Khayom1/Veyrost/pull/91) | 5 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#72](https://github.com/Khayom1/Veyrost/pull/72) | 2 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#69](https://github.com/Khayom1/Veyrost/pull/69) | 1 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#66](https://github.com/Khayom1/Veyrost/pull/66) | 1 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#65](https://github.com/Khayom1/Veyrost/pull/65) | 4 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#62](https://github.com/Khayom1/Veyrost/pull/62) | 15 | 0 | 0 | 0 | 0 | 1 | Partial exact match; reconcile |
| [#60](https://github.com/Khayom1/Veyrost/pull/60) | 14 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#59](https://github.com/Khayom1/Veyrost/pull/59) | 13 | 0 | 0 | 1 | 1 | 1 | Partial exact match; reconcile |
| [#57](https://github.com/Khayom1/Veyrost/pull/57) | 1 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#56](https://github.com/Khayom1/Veyrost/pull/56) | 1 | 0 | 0 | 0 | 0 | 1 | Exact candidate match; retain until accepted |
| [#55](https://github.com/Khayom1/Veyrost/pull/55) | 7 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#54](https://github.com/Khayom1/Veyrost/pull/54) | 3 | 0 | 0 | 0 | 0 | 1 | Partial exact match; reconcile |
| [#53](https://github.com/Khayom1/Veyrost/pull/53) | 3 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#51](https://github.com/Khayom1/Veyrost/pull/51) | 4 | 0 | 0 | 0 | 0 | 2 | Partial exact match; reconcile |
| [#50](https://github.com/Khayom1/Veyrost/pull/50) | 2 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#48](https://github.com/Khayom1/Veyrost/pull/48) | 13 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#46](https://github.com/Khayom1/Veyrost/pull/46) | 2 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#45](https://github.com/Khayom1/Veyrost/pull/45) | 3 | 0 | 0 | 0 | 0 | 1 | Partial exact match; reconcile |
| [#44](https://github.com/Khayom1/Veyrost/pull/44) | 3 | 0 | 0 | 0 | 0 | 1 | Successor ancestry; check differences |
| [#43](https://github.com/Khayom1/Veyrost/pull/43) | 3 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#40](https://github.com/Khayom1/Veyrost/pull/40) | 3 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#38](https://github.com/Khayom1/Veyrost/pull/38) | 10 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#33](https://github.com/Khayom1/Veyrost/pull/33) | 2 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#28](https://github.com/Khayom1/Veyrost/pull/28) | 44 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#24](https://github.com/Khayom1/Veyrost/pull/24) | 2 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#20](https://github.com/Khayom1/Veyrost/pull/20) | 1 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#19](https://github.com/Khayom1/Veyrost/pull/19) | 8 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#15](https://github.com/Khayom1/Veyrost/pull/15) | 1 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |
| [#11](https://github.com/Khayom1/Veyrost/pull/11) | 21 | 0 | 0 | 0 | 0 | 0 | No exact match; selective review |

## Selective review queue
- #166: 36/37 exact in #173; remaining path is Auth core. #170: 17/20 exact in #173; remaining paths are privacy workflow, Auth core and breach regression test. Preserve the reconciled successor and inspect only the residual behavior; no old PR closure yet.
- #163: 43/350 exact in main and #173. The remaining selective engineering gaps are already assigned in #173's status record. Do not re-import retired reports or architectural descriptions.
- #56: 1/1 identical to #163 but not main; retain until the relevant engineering result is accepted. #155: 117/121 exact in #159; admission code and test differences need Studio review. #140: no exact match in compared successor trees; repository comparison HTTP/store/test contracts need review, not blind replay. #136: production evidence script/test; #135: localized help assets/pages; #130: search/index/UI; #129: privacy controls; #119: architecture/release scripts require selective review.
- #125, #72, #69, #65, #53, #48: old metadata/news/profile changes must be checked against merged #171/#172 and current source, not restored verbatim. #66: old privacy changes require review against #173's untouched privacy file; the separate legal draft does not adopt it. #59/#60: old service/order expansion conflicts with the approved pause if it restores intake; preserve only compatible, necessary fixes. #95: historical split proposal cannot override current company/account/product boundaries.
- #62/#57: password and rate-limit regression contracts require Account/Edge review; #55/#50/#46/#43/#40/#28/#24: existing-order access, notifications, localization and deadline tests require review while intake remains paused. #51/#45/#44: schema privileges need separate evidence, not corporate edits. #19/#20: old operations bridge must not reinstate retired automation structures; verify any residual technical dependency before closure. #15/#11: site script and spatial prototypes require regression review, not automatic reactivation.

**Closure gate:** no PR is certified ready to close today. The ancestry and exact-candidate rows are closure candidates only after acceptance of the applicable successor and inspection of nonidentical paths. Independent or divergent rows remain open for selective engineering review. Owner approval is required for closure; do not use a bulk close operation.
