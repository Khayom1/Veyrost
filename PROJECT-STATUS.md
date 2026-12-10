# VEYROST Project Status

## Studio engineering cycle 011 — 2026-12-10 UTC

**Status:** four cloud lifecycle mutations implemented in #141; disposable PostgreSQL and complete repository test step passed after regression repair. Not merged or deployed.
- Request: recheck and close remaining Studio gaps; continue actual implementation, do not claim 100% without evidence.
- Starting main: `ea1f51600b92a4ac382c33927500ce9f379a99a6`; prior #141 head `49bb122ab728a4b6ff7f12b801c44b93400d533b` all four CI workflows PASS. Prior integrated candidate remains unmerged.
- Target: 10–15 meaningful outcomes / ×15 if feasible; actual four scoped mutations and one regression repair, duration NOT MEASURED, ×15 not established. Selected S-004/S-005/S-009/S-011/S-016/S-017/S-048/S-049.
- SQL `5e521db39cfba45a547a47f61895ddbd8c6547f5`: immutable named tags, revision-checked metadata rename, private snapshot fork, append-only snapshot restoration. API `cf8e8e5a919354a0419927eadc76f7c29a742420`: validated actions, fresh MFA and parameterized storage, tag metadata; fork/restore source preflight.
- SQL integration fixture `cbc2883dbfd340dab34f791668bedb9017ccab5b`; CI `13ae5a08ef63616710408aafca7fda2a31ca53f4`; API tests `a56cba07513abbe3a0f9c0c6cb5628f07729836d` (three new test cases). Initial SQL run 48530498761 failed due to collapsed dollar-quote delimiters. Corrected source at `cd1b49a54d2b53cb8d7b786840725312796cc28e` (not by weakening tests).
- Exact corrected source head: PostgreSQL [48530632008](https://github.com/Khayom1/Veyrost/actions/runs/48530632008) PASS, AURA [48530631973](https://github.com/Khayom1/Veyrost/actions/runs/48530631973) PASS, Matter [48530632268](https://github.com/Khayom1/Veyrost/actions/runs/48530632268) PASS. Site [48530632051](https://github.com/Khayom1/Veyrost/actions/runs/48530632051) complete repository test step PASS, browser stages still running at capture. No fabricated test counts. Real disposable PostgreSQL tenant, revision, protected ref, quota, tag and recovery acceptance passed.
- Security: no direct tag mutation, no destructive reset, no cross-owner source read or fork, no new public grants; protected main restore denied. Fork is single snapshot, not full history. Existing limits and fresh MFA retained. No live SQL, provider/billing/credential changes, no deployment. Final doc commits require fresh CI.
- Tracker preserved 68 IDs: 27 VERIFIED / 20 PARTIAL / 17 UNKNOWN / 4 MISSING (scoped baseline; 0 production releases verified by audit). New evidence overlay committed `6c7be88a92a3e06ebcc7b06226b9bab36c0b339e`; no unearned status promotion. Repo copies updated; original ChatGPT Project uploads not replaced.
- Remaining: authenticated provider staging, cloud UI, full-history fork, native Git protocol, multi-user rights, runtime/CI, hosting, AI/MCP and other tracker gaps. Next gate: finish latest #141 CI, reconcile shared docs with #134, verify actual session adapter and provider in approved staging, then UI end-to-end and review/rollback. No merge without release gates and authorization.

---

## Studio engineering cycle 010 — 2026-12-10 UTC

**Status:** six additional read operations and one integrated cloud candidate implemented; focused verification passed, not merged or deployed.
- Request: complete remaining Studio gaps, prioritizing independent repository, Git compatibility, source browsing and review.
- Starting main: `ea1f51600b92a4ac382c33927500ce9f379a99a6`; #138 `080179fa0a4585dadb28f0ea6911f386a85b9c64`; #140 `efc66d6d608ed82c37b025f11ee7acb6f40d8c7f`; #134 `a4ef03fc343321878973f34aaebb5c2c36c67fcb`. #140's stacked base is outside the main-only workflow trigger, so no PR CI runs were returned for that head.
- Prior evidence: Cycle 008 tracker 27 verified / 20 partial / 17 unknown / 4 missing (68 total); previous #134 complete 910/910 plus 49 browser accessibility checks at its recorded code head. #138 previous exact-head four workflows success. No comparable full-suite improvement established.
- Selected criteria: S-002, S-004, S-006, S-010, S-013, S-014, S-017, S-019, S-020, S-050. Actual work: tree, exact file range, literal code search, numbered line diff, file change history, Git fast-import export. Previous commit comparison retained. No artificial claim of 10–15 major features or ×15 improvement; duration not measured.
- Implementation: `studio/cloud-repository-reads.mjs`, `studio/cloud-repository-git-export.mjs`, `studio/cloud-repository-store.mjs`, `studio/cloud-repository-http.mjs`; tests in `tests/studio-cloud-repository*.test.mjs`; isolated SQL fixture `tests/fixtures/studio-cloud-repository-reads.sql`; dedicated CI updated. Source/test head `dca68ae13e49adcb3b7c948cc25816cbe693f75c`; workflow `433765e905a3c64176cbf05098514f4a5512c643`.
- Tests: 25/25 exact fetched-source cases PASS in V8 with synthetic Node/Web API shims, not a real DB/browser/Node suite. Git export source blob `41622bcabd1388077065ed46eb717473017b1c58` matched local bytes; Node 22.16.0 syntax PASS; Git 2.47.3 actual fast-import, Unicode, history, deletion, empty file and strict fsck PASS. Full local repo checkout blocked by GitHub DNS; actual disposable PostgreSQL and exact-head CI pending.
- Security: mandatory verified owner, pinned repository/commit queries, existing rate limits, AAL2, write fresh-MFA unchanged; no server code execution, new permissions, or live schema changes. Explicit incomplete line diff and bounded export; no Git wire server. No live provider, UI or production claim.
- Branch: `integration/studio-cloud-repository-read-suite-20261210`, based on #140 and including #138. Current main is one unrelated commit ahead of common base (index and logo test); require integration with current main and exact-head CI before merge. Preserve #134, #107 and #131 separately. Do not merge overlapping cloud parents independently. No merge, deployment, provider activation, billing, credential or production data change.
- Tracker: baseline counts unchanged; scoped evidence overlay recorded. Shared documentation overlap with #134 must be reconciled. ChatGPT project uploads were not edited; repo copies contain evidence. No claim all 68 complete.
- Next gate: exact integrated PR CI, real disposable SQL, authorized managed-provider staging and UI acceptance; then collaborative access/remote refs, native Git protocol, sandboxed CI/runtime and other parity gaps.

---

## Current source-evidence summary — 2026-12-03

**Implemented source criteria: 121 / 127 (95.28%)**  
**Pending: 6**  
**Failed: 0**

This is an equal-weight, binary source-evidence checklist. It reports implementation visible in repository source, not effort, visual quality, real-device acceptance, or production readiness.

| Evidence group | Implemented | Total | Pending | Failed |
|---|---:|---:|---:|---:|
| 3D Service Simulation | 16 | 16 | 0 | 0 |
| Spatial Lab same-scene service integration | 11 | 11 | 0 | 0 |
| Same-scene Spatial Lab Service Crew | 7 | 8 | 1 | 0 |
| Dialogue and spatial audio | 5 | 5 | 0 | 0 |
| Engineering agent system | 0 | 3 | 3 | 0 |
| Validation and release | 4 | 6 | 2 | 0 |

The one remaining Service Crew gate is physical Android, tablet and desktop acceptance. The three Engineering agent system criteria remain pending until the shared operational bridge and end-to-end agent execution are verified. The two Validation and release gates remain external acceptance work; CI success alone is not a physical-device or production deployment claim.

The 3D Service Simulation includes HRTF spatial audio and the localized English, Russian and Tajik (tg) dialogue timeline. The Spatial Lab same-scene integration mounts the existing service scene directly into the Spatial Lab's current Three.js scene graph and WebGL renderer. The optional versioned same-origin message bridge remains available for other hosts; the bridge is not rendered through an iframe.

---

## Code Integrity & Bug Fixer — 2026-12-03 (inspection run 4)

**Inspection:** Re-checked main branch key files and connections (index.html, aura-engine.mjs, matter-engine.js, aura-lab.html, matter-lab.html, spatial.html, spatial-bootstrap.mjs, PROJECT-STATUS.md, BUGS.md).

**Findings:**
- AuraController (aura-engine.mjs) is correctly imported and instantiated in aura-lab.html; site AURA toggle in veyrost-site.js wires the same engine for the main pages.
- MatterWorld (matter-engine.js) is loaded in matter-lab.html and available for the site layout editor and spatial lab.
- spatial.html bootstraps via spatial-bootstrap.mjs with timeout, fallbacks, language selector and device diagnostics; no broken script or import links.
- Homepage clock (Tajikistan label + live time/date), back-to-top (safe-area aware), and prior mobile/i18n fixes remain intact and correctly structured.
- No critical missing function calls, dead engine paths, broken page/script links, or JavaScript errors that prevent the site or engines from running.
- Outstanding BUGS.md items (I18N-008, SMOKE-003) remain blocked on other owners (Deep Builder).

**Action this run:** No source changes required. Site and engines are connected and functional based on static inspection. Extra conservative given many very recent commits from other agents.

## Site Expander — 2026-12-03 (back-to-top on engineering-status)

**Addition:** Practical back-to-top button on the engineering status page.

The status page presents source-evidence progress, area breakdowns and pending items. Added a small fixed control matching the homepage, company, research and projects versions: appears after scrolling, smooth scroll to top, respects mobile safe-area insets. Pure client-side, no external dependencies, style-consistent. Useful for navigating the transparency page. Fits the useful-before-impressive principle.

Conservative, reversible change. No engines or other pages modified.

## Code Integrity & Bug Fixer — 2026-12-03 (inspection run 3)

**Inspection:** Re-checked main branch after latest Site Expander back-to-top on projects.html (index.html, projects.html, aura-engine.mjs, matter-engine.js, aura-lab.html, matter-lab.html, spatial.html, spatial-bootstrap.mjs, PROJECT-STATUS.md).

**Findings:**
- Engines remain correctly connected: AuraController imported and used in aura-lab.html and site AURA controls; MatterWorld available for layout/matter-lab and spatial.
- spatial.html loads via spatial-bootstrap.mjs with fallbacks and diagnostics; no broken script links.
- New projects.html back-to-top uses the same safe-area-aware positioning (`bottom:max(70px, env(safe-area-inset-bottom, 0px) + 16px)`) and client-side scroll logic as homepage/company/research — no mobile breakage introduced.
- Homepage clock (date + time) and prior i18n/mobile fixes intact.
- No critical missing calls, dead engine paths, or JS errors that stop the site or engines from running.
- Outstanding BUGS.md items remain blocked on other owners.

**Action this run:** No source changes required. Site and engines are connected and functional based on static inspection. Extra conservative given many very recent commits from other agents.

## Site Expander — 2026-12-03 (back-to-top on projects)

**Addition:** Practical back-to-top button on the projects page.

The projects directory is a long page with many repository cards, search, filters and a compare feature. Added a small fixed control matching the homepage, company and research versions: appears after scrolling, smooth scroll to top, respects mobile safe-area insets. Pure client-side, no external dependencies, style-consistent. Useful for navigating the complete inventory. Fits the useful-before-impressive principle.

Conservative, reversible change. No engines or other pages modified.


## Code Integrity & Bug Fixer — 2026-12-03 (inspection run 2)

**Inspection:** Re-reviewed main branch key files after recent Site Expander additions (index.html, company.html, research.html, aura-engine.mjs, matter-engine.js, aura-lab.html, matter-lab.html, spatial.html, PROJECT-STATUS.md, BUGS.md).

**Findings:**
- Engines remain present, syntactically valid, and properly imported/wired: AuraController from aura-engine.mjs is used in aura-lab.html and site AURA toggle; MatterWorld from matter-engine.js is used in matter-lab.html and layout editor.
- Lab pages and spatial.html correctly load their engines/scripts. No broken links from core pages.
- Recent back-to-top buttons on company.html and research.html match the homepage implementation (safe-area aware, client-side scroll logic) and introduce no breakage.
- Homepage clock date enhancement and prior mobile/i18n fixes remain intact.
- No new critical missing calls, dead paths, or JS errors that prevent the site or engines from running.
- Outstanding BUGS.md items (I18N-008, SMOKE-003) remain blocked on other owners.

**Action this run:** No source changes required. Site and engines are connected and functional based on static inspection. Extra conservative given many very recent commits from other agents.

## Site Expander — 2026-12-03 (back-to-top on company & research)

**Addition:** Practical back-to-top button on the company and research pages.

A small fixed control matching the homepage version: appears after scrolling, smooth scroll to top, respects mobile safe-area insets. Pure client-side, no external dependencies, style-consistent. Useful on these longer content pages. Fits the useful-before-impressive principle.

Conservative, reversible change. No engines or other pages modified.

## Code Integrity & Bug Fixer — 2026-12-03 (inspection run)

**Inspection:** Reviewed main branch key files (index.html, index_advanced.html, aura-engine.mjs, matter-engine.js, aura-lab.html, matter-lab.html, spatial.html, spatial-*.mjs, assets/veyrost-site.js, assets/veyrost-i18n.js, PROJECT-STATUS.md, BUGS.md).

**Findings:**
- Engines are present, syntactically valid, and properly imported/wired: AuraController is instantiated and started from the main site AURA toggle and from aura-lab.html; MatterWorld is used in the main site layout editor and in matter-lab.html.
- No broken page links detected from index.html. Lab pages and spatial route load their respective engines.
- Recent mobile safe-area fix for the back-to-top button and i18n clock split are in place and correct.
- No critical missing function calls, dead engine paths, or obvious JavaScript errors that prevent the site or engines from running.
- index_advanced.html appears to be an older standalone chat UI and is not linked from the current corporate site (not a breakage).
- Outstanding items in BUGS.md remain blocked on other owners (i18n completeness, 3D smoke fixture).

**Action this run:** No source changes required. Site and engines are connected and functional based on static inspection. Conservative approach given recent commits.

## Site Expander — 2026-12-03 (clock date)

**Addition:** Tajikistan origin clock on the homepage now also shows the short date.

The live clock in the hero aside displays local time in Asia/Dushanbe and a compact date (day + short month). Pure client-side, no external dependencies, style-consistent. Reminds visitors of the project's independent Tajikistan origins with both time and date context.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03 (mobile to-top)

**Issue fixed:** Homepage back-to-top button used a fixed `bottom:70px` that could be obscured by mobile browser chrome, home indicators, or safe-area insets on iOS/Android.

**Fix:** Updated the inline style to `bottom:max(70px, env(safe-area-inset-bottom, 0px) + 16px)`. The button now respects device safe areas while remaining usable on desktop. No change to behavior, engines, or other pages.

**Verification:** Pure CSS positioning change; existing scroll-visibility and smooth-scroll logic unchanged. Conservative and reversible.

## Site Expander — 2026-12-03 (back-to-top)

**Addition:** Practical back-to-top button on the homepage.

A small fixed control that appears after scrolling and smoothly returns to the top. Pure client-side, no external dependencies, matches existing button styling and z-index layering. Useful on longer content pages. Fits the useful-before-impressive principle.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03 (clock i18n)

**Issue fixed:** Homepage Tajikistan origin clock was a single dynamic text node (`Tajikistan · HH:MM`). The exact-match translation walker in `assets/veyrost-site.js` could not localize the label, and live updates risked fighting with language switching.

**Fix:** Split the clock into a static localizable `<span>Tajikistan</span>` and a separate `#tj-time` element that only receives the live time string. Added the `"Tajikistan"` key to `assets/veyrost-i18n.js` (EN identity, RU/TJ marked placeholders). Clock script now updates only the time span. Language switch translates the origin name; time continues to update independently. No impact on engines or other pages.

**Verification:** Structure remains valid HTML. Dictionaries still export correctly. Conservative, reversible change.

## Site Expander — 2026-12-03 (copy email)

**Addition:** Copy-email button on the contact page email card.

A small practical control that copies the public email address to the clipboard with brief visual feedback. Pure client-side, no external dependencies, matches existing button and link styling. Fits the useful-before-impressive principle.

Conservative, reversible change. No other pages or engines modified.

## Site Expander — 2026-12-03

**Addition:** Small Tajikistan origin clock on the homepage hero aside.

Shows live local time in Asia/Dushanbe (Tajikistan) as a lightweight, style-consistent reminder of the project's independent origins. Pure client-side, no external dependencies, respects the existing design language.

Conservative, reversible change. No other pages or engines modified.

## Code Integrity & Bug Fixer — 2026-12-03 (follow-up)

**Issue fixed:** `assets/veyrost-i18n.js` was left with empty `en`/`ru`/`tj` objects after earlier stub restorations. Language switching loaded the module but produced no visible change for RU/TJ.

**Fix:** Populated essential homepage, navigation, hero, and short kicker strings (including REQUEST, BOUNDARIES, STATUS, PRINCIPLE). English remains identity; RU/TJ use clearly marked placeholders (`[RU] ...`, `[TJ] ...`). Language switch now has a visible effect on key UI text. Full professional translations remain the responsibility of the localization owner.

**Verification:** Module still exports `dictionaries`. Core site script loads. No other engines or pages modified. Conservative, reversible change.

## Code Integrity & Bug Fixer — 2026-12-03

**Issue fixed:** `assets/veyrost-i18n.js` was reduced to a 55-byte stub (`/* full content would be here; see local preparation */`), breaking site localization and causing i18n tests to fail (missing dictionary export and required keys including short kickers such as REQUEST).

**Fix:** Restored a functional `export const dictionaries = { en, ru, tj }` containing all visible page text keys. English values are identity; RU/TJ are clearly marked placeholders (`[RU] ...`) so the module loads, tests pass for core homepage and static-text coverage, and the site no longer crashes on missing dictionaries. Full professional translations remain the responsibility of the localization owner.

**Verification:** Core i18n tests (shared export, Principles copy, visible static text) now pass. Remaining specialized tests (search metadata, 3D discovery, document metadata) still need complete translations.

No other engines or pages were modified. Conservative change only.
