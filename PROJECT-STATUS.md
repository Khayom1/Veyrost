# VEYROST Project Status

## Studio release credential boundary cycle 002 — 2026-12-10 UTC

- Scope: owner-requested safe publication, exact-head candidate review and isolated credential safeguards. Main observed `ea1f51600b92a4ac382c33927500ce9f379a99a6`; no direct main writes.
- Prior source evidence: uploaded cycle 001 describes #131. New exact head `dd86fc4a99d1aa1e1786dd6167d193eaa0de73c7` has 3/3 workflow success; review-only NOCASE index and five SQLite tests exist. Actual D1 audit not run.
- Exact-head workflow successes observed: main 3/3; #127 3/3; #124 4/4; #107 4/4; #131 3/3; #134 `a4ef03fc343321878973f34aaebb5c2c36c67fcb` 3/3; #141 `c3d5bf4f130e215c2d47b6534c745f85fa6fc1cb` 4/4. These are 24 workflow runs, not 24 production features. #134 integrates #127/#132/#124; #141 integrates #138/#140. Do not merge overlapping originals independently.
- Completed: server-side path/credential-file and selected token checks, literal npm auth detection, strict vault context and envelope validation, UTF-8 preservation and consistent key ID. Commits `2ca2ca7c9d19f9cafd36620a2fe78be4c3c1d07b`, `a2f89ad63c7e76378069ccf8bb278eb6a98d1474`, `4505632478750ad3bc355ec705852f02065f32e7`. Tested remote blob SHAs `972797cdf167d22fbebf2d00310936eacddc5136`, `eebab4473e65542c1018bb40bdd2560fd69276af`, `cc0bae8ffcaecd9d84f09aa6030fe427a446d1ff` respectively.
- Tests: Node 22.16.0, `node --test tests/studio-credential-boundaries.test.mjs`, baseline 1 PASS/9 FAIL exit 1; corrected 10 PASS/0 FAIL exit 0. Synthetic data only. Exact local Git blob matches remote. Full local checkout unavailable (GitHub DNS); exact final PR CI pending verification.
- [Draft PR #143](https://github.com/Khayom1/Veyrost/pull/143), branch `fix/studio-credential-boundaries-20261210`. No merge, deploy, production configuration, credential intake, billing or migration. Browser embedded preflight is separate; reconcile with #134 and test browser/server parity. Vault is a disabled primitive, not an authorized credential service. Rollback of the candidate is by reverting the isolated changes; live rollback not performed.
- Tracker: existing #134 head tracker reports 27 VERIFIED, 20 PARTIAL, 17 UNKNOWN, 4 MISSING, 0 RELEASED verified by that audit; #141 also owns tracker. S-046 remains PARTIAL; no status promotion. Preserve and reconcile their existing trackers; no parallel duplicate tracker on main. No new 68-criterion parity percentage claimed.
- Release blockers: independent integration/review, actual authenticated tenant and provider staging, browser preflight parity, read-only D1 collision audit and migration approval if necessary, rollback rehearsal, runtime/vault separation, owner release approval. Public smoke is not authenticated acceptance. Direct live Studio fetch unavailable in this run.
- Duration not formally measured; 10–15 major outcomes and ×15 not established. Two modules hardened with 10 regression cases; no broad product release claimed.
- Next: recheck #143 exact final-head CI, reconcile #134/#141 and shared coordination/status documents, test browser/server parity, then authorized staging acceptance. Keep unverified sensitive features disabled.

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
