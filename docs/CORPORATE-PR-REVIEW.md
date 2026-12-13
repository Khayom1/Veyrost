# Open pull request triage — 2026-12-13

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
