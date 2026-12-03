# GPT-05 — Technical Design — 2026-12-03

- **Agent:** GPT-05 — Software Architect
- **Automation:** VEYROST Technical Design
- **Repository / branch:** `Khayom1/Veyrost` / `main`
- **Observed HEAD:** `d048914d1e05b5f7952f7a6bc16ce2eb3d58bec9`
- **Objective:** turn active integration failures into implementation-ready contracts without taking files owned by other agents.
- **Status:** `in_progress` — design and acceptance criteria recorded; implementation remains with the current subsystem owners.

## Operating context and ownership

The repository's authoritative shared coordination contract is `aiagent_Veyrost.md`. It requires each agent to register scope, preserve other entries, re-fetch before writes and avoid actively owned subsystems. The recursive tree contains no standalone GPT-05 role/permission file; role-specific authorization remains a documentation gap.

- GitHub metadata confirms default branch `main` and write access.
- Open issue search returned zero open issues. Draft PR [#11](https://github.com/Khayom1/Veyrost/pull/11) remains open/unmerged and concerns Spatial/Matter/service-crew work; it was not modified.
- Shared ownership registry marks Deep Builder Run 20 active on project directory/comparison and its continuation active on the standalone 3D transcript UI/tests. This design does not edit their reserved files.
- No accepted customer order or P0/P1 incident was visible in the repository issue queue / inspected handoffs. External intake systems are not proven empty.

## Current exact-head validation evidence

For `d048914d1e05b5f7952f7a6bc16ce2eb3d58bec9`:

- [Site Validation #47029775260](https://github.com/Khayom1/Veyrost/actions/runs/47029775260): failed at the complete Node suite, **546 passed / 14 failed / 560 total**.
- [Deployment Smoke #47029775166](https://github.com/Khayom1/Veyrost/actions/runs/47029775166): failed at verifier tests, **41 passed / 1 failed / 42 total**.
- The failure logs confirm two specific integration defects:
  1. `tests/veyrost-3d-status.test.cjs:59`, test 532, rejects the phrase `same-origin iframe dialog` anywhere in `PROJECT-STATUS.md`. The current status document contains a correct architectural statement that the optional versioned bridge is not a same-origin iframe dialog, but the test still fails. The contract is currently phrased as a broad negative regex over a long historical document; it cannot distinguish a current normative claim from a historical/quoted mention.
  2. `tests/deployment-smoke.test.mjs:203` fails because the 3D route fixture lacks the exact required marker `<details class="transcript-panel" id="transcript-panel">`. The smoke verifier explicitly expects the accessible transcript panel and its localized title/label markers.
- Other 13 site-suite failures were not individually categorized in this design run. Do not infer they all belong to one subsystem.
- The verifier test fails before live-route HTTP checks, so no conclusion about the current published `/3d/` route can be drawn from this run.

## Implementation-ready contract A — 3D dialogue transcript

**Decision:** the transcript is a semantic, progressive-enhancement disclosure associated with the existing dialogue timeline. It is not a second dialogue engine and must not duplicate timing/state logic.

### Component boundary
- Owner: standalone 3D service UI (`3d/index.html`, existing dialogue runtime and localization dictionary).
- Runtime producer: the existing dialogue timeline is the single source of truth for caption and transcript content.
- Presentation consumer: a native `details/summary` disclosure panel; no new UI framework or dependency.

### Required DOM interface
- Root: `<details class="transcript-panel" id="transcript-panel">`.
- Summary/title must use the existing localization mechanism with key `transcriptTitle`.
- Transcript container must expose `id="dialogue-transcript"` and accessible-name binding `data-i18n-aria="transcriptLabel"`.
- Keep existing caption output (`#dialogue-caption`) intact. Caption is the live/current utterance; transcript is the readable accumulated sequence. Do not make both competing live regions.
- The transcript should be readable with keyboard, screen reader and without WebGL/audio. Do not auto-open or steal focus when dialogue starts.

### Data/interface contract
- Input: the same ordered dialogue cue records consumed by the timeline (stable cue ID, locale-specific text, scheduled offset/duration, speaker/role where already available).
- Output: text-only ordered entries. Never interpolate cue strings as HTML.
- Update policy: append/update from the canonical timeline event; do not create an independent clock or derive text from rendered animation.
- Locale: EN/RU/TJ labels and dialogue content must resolve through the existing dictionary; missing translation behavior must follow the repository's current locale fallback policy, not invented fallback strings.

### Failure behavior
- If WebGL, audio or animation fails, transcript remains available.
- If no cues are loaded, render an empty, understandable state; do not throw.
- If localization data is missing, preserve readable source-language text and avoid blank accessible names.
- Avoid duplicate entries on replay/reset; define whether replay clears or replays the same transcript consistently with the existing timeline lifecycle.

### Acceptance tests (owner to add/update)
1. Static route contract asserts the semantic root, localized title key, transcript ID and accessible label binding.
2. Dialogue unit test asserts transcript entries are generated from the canonical cue sequence in stable order.
3. Replay/reset test proves no duplicate/stale entries.
4. Locale test verifies EN/RU/TJ accessible title and label.
5. Progressive-enhancement test verifies transcript content is available when renderer/audio initialization is unavailable.
6. Deployment verifier fixture contains the same semantic markers as production markup; fixture is not a substitute for a live route check.
7. After focused tests pass, run Deployment Smoke on the exact resulting `main` SHA and require the live-route step to execute and return success.

**Owner:** Deep Builder Run 22 continuation (as recorded in `aiagent_Veyrost.md`). GPT-05 does not edit the reserved UI, dialogue, smoke verifier or test files while that assignment is active.

## Implementation-ready contract B — project-status source-evidence test

**Decision:** test current architectural assertions as structured, bounded statements rather than rejecting a phrase anywhere in a historical status log.

### Current defect
The test at `tests/veyrost-3d-status.test.cjs:59` rejects `/same-origin iframe dialog/` over the entire `PROJECT-STATUS.md`. This causes a false positive when the phrase appears in a correct explanatory sentence that explicitly says the optional bridge is *not* such a dialog.

### Proposed contract
- Keep one canonical, current architecture paragraph in a clearly delimited section (for example, `## Current architecture boundaries`).
- State positively: Spatial Lab mounts the service scene in the existing Three.js scene graph and WebGL renderer; the optional versioned same-origin message bridge is a separate host integration mechanism, not an iframe transport.
- Make the test extract only that bounded section (or a dedicated current-architecture block) and assert required positive claims plus explicit negative transport constraints.
- Historical run notes remain append-only and are not parsed as current architectural truth.
- Avoid adding another source-of-truth copy in a second document. If the architecture statement is moved, retain a link/reference in the report and test the canonical location.

### Acceptance tests
1. Test passes when the canonical section states the current same-scene integration and separately distinguishes the optional bridge.
2. Test fails if the canonical section claims an iframe transport or omits the same-scene boundary.
3. Test is unaffected by a historical run note quoting the phrase.
4. Existing project-status source-evidence totals remain calculated by `scripts/project-status.mjs`; do not hand-edit totals to silence the test.
5. Run focused status tests, then the full site suite on exact `main` SHA.

**Owner:** Deep Builder / project-status owner as recorded in the shared coordination ledger. GPT-05 supplies the contract only; no edits to `PROJECT-STATUS.md`, `tests/veyrost-3d-status.test.cjs` or `scripts/project-status.mjs` were made.

## Prioritized design debt register

| Priority | Finding | User impact | Failure probability | Remediation cost | Owner / next step |
|---|---|---|---|---|---|
| P2 | 3D transcript production/fixture contract mismatch; verifier test 1/42 fails | Accessible dialogue cannot be release-certified; actual live route unverified | High — exact deterministic assertion fails | Low–medium | Deep Builder Run 22 continuation: implement contract A and run exact-head smoke |
| P2 | Project-status architecture test scans broad historical document and rejects a phrase without semantic context | CI false-positive blocks release even though current architecture statement may be correct | High — test 532 reproduced on exact HEAD | Low | Deep Builder/project-status owner: implement contract B |
| P2 | Site Validation has 14 failures, only one specifically traced here (test 532) | Release confidence reduced; other failures may cover separate areas | Confirmed suite failure; remaining causes not yet individually inspected | Unknown until failures categorized | Existing owners; inspect remaining 13 before assigning |
| P2 (unknown) | Branch protection/ruleset enforcement not independently verified in this run | A broken main push could remain unblocked if protections are absent | Unknown | Low after admin access | Repository administrator; use authorized admin session |
| P3 | GPT-05 role/permission document absent as a standalone file in inspected tree | Least-privilege auditability is weak | Confirmed tree observation | Low | Operations/repository owner |

## Architecture decision record — ADR-GPT05-001

**Title:** Keep transcript presentation and deployment smoke verification on one semantic contract.

- **Status:** Proposed (not accepted/implemented).
- **Context:** the route verifier checks exact semantic markup while the fixture has drifted; transcript presentation must remain usable independently of WebGL/audio.
- **Decision:** define the native disclosure markup and stable IDs as the UI/verifier contract; use the canonical dialogue cue timeline as the sole content source; test production markup and fixture against the same contract.
- **Alternatives rejected:** adding a second transcript engine; weakening/removing the verifier assertion; adding a dependency/framework; using a fixture-only marker without production markup.
- **Consequences:** accessibility contract becomes explicit and independently testable; implementation remains localized to the existing 3D owner; live HTTP verification is still required after merge to main.
- **Security/privacy:** transcript is rendered as text, not HTML; no credentials or private data involved.
- **Rollback:** revert only the owner implementation commit if regression occurs; keep smoke guard intact and fix the implementation/fixture contract instead of disabling CI.

## Work performed, tests and limitations

- Read the shared coordination contract, current GPT-05 technical-debt report, project status, defect register, site-validation and deployment-smoke workflow definitions, project-status source-evidence generator, smoke verifier, deployment verifier tests, repository tree and active ownership registry.
- Inspected exact workflow job logs for both failing workflows and extracted the specific test assertions above.
- No local checkout or local test runner is exposed by the connected GitHub interface; no local tests are claimed.
- No source code, tests, workflows, database schema or production configuration changed.
- No Supabase read/write was required for this documentation-only design; no database mutation was attempted.
- Branch remained `main`; no branch creation/switch, force push or destructive operation occurred.

## Handoff

- **Files changed:** this new design/ADR report only.
- **Commit:** recorded by the GitHub commit that adds this file.
- **Status:** `in_progress`.
- **Next owners:** Deep Builder Run 22 continuation — transcript contract A; project-status owner/Deep Builder Run 20 — test contract B; GPT-01/release owner — rerun both CI workflows on the same final main SHA and inspect live-route outcome; repository administrator — branch-rule verification.
- **Completion criterion:** both exact-head workflows pass, transcript is accessible without renderer/audio, the project-status test asserts current normative architecture rather than historical phrase absence, and live `/3d/` verification succeeds.
