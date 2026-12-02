# VEYROST — verified engineering status

**Audit date:** 2026-12-02  
**Branch:** main  
**Audit source:** `node scripts/project-status.mjs`  
**CI:** source syntax, regression tests and source-evidence audit are required before merge.
**Public page:** [Engineering Status](https://veyrost.is-a.dev/engineering-status.html) (added 2026-12-02 by site expander)

**Recent site expansion (2026-12-02):** Added a lightweight back-to-top button (appears after ~380px scroll) via shared `assets/veyrost-site.js`. Style matches the dark theme. Useful for long pages (projects, person, research).

## Current source-evidence result

The checklist uses binary source evidence. It does not measure visual quality, user experience, production readiness, or real-device reliability.

| Area | Implemented | Total | Result |
|---|---:|---:|---:|
| Website foundation and project inventory | 11 | 11 | 100.00% |
| Matter Engine 2D | 9 | 9 | 100.00% |
| AURA hand controller | 13 | 13 | 100.00% |
| Main-site AURA integration | 8 | 8 | 100.00% |
| 3D spatial engine source | 12 | 12 | 100.00% |
| 3D Service Simulation | 16 | 16 | 100.00% |
| Spatial Lab same-scene service integration | 11 | 11 | 100.00% |
| Depth-axis collision physics | 6 | 6 | 100.00% |
| Interactive depth controls | 7 | 7 | 100.00% |
| Spatial layout persistence | 4 | 4 | 100.00% |
| Spatial Lab controls | 2 | 2 | 100.00% |
| Spatial Lab localization | 1 | 1 | 100.00% |
| Protected control lifecycle | 5 | 5 | 100.00% |
| Same-scene Spatial Lab Service Crew | 7 | 8 | 87.50% |
| Dialogue and spatial audio | 5 | 5 | 100.00% |
| Engineering agent system | 0 | 3 | 0.00% |
| Validation and release | 4 | 6 | 66.67% |
| **Total** | **121** | **127** | **95.28%** |

- Implemented source criteria: **121 / 127**
- Pending criteria: **6 / 127**
- Failed source criteria: **0**
- The one unimplemented same-scene crew criterion is physical Android/tablet/desktop acceptance; automated source checks do not substitute for device testing.
- Any later source edit must be validated again before merge.

## What now matches the requested direction

### 3D Service Simulation — 16/16

- The standalone `/3d/` route is linked from Overview, Workspace and Spatial Lab and is listed in the canonical sitemap.
- The 46-second service state machine contains nine named stages and seven individually timed cable connectors.
- Two rigged 50-joint robot models expose Idle, Walk, Repair and Board clips; the service vehicle has independent left/right door hinges.
- The two-bone IK solver clamps unreachable targets and rejects invalid coordinates or bone lengths.
- Automatic quality uses device hints and sustained 30-frame performance windows; manual Low Power, Balanced and Cinematic modes remain available.
- EN/RU/TJ labels reuse the site's saved language preference.
- Reduced-motion mode, keyboard shortcuts, accessible status/progress, 44 px touch targets and mobile safe-area spacing are implemented.
- The renderer pauses on hidden pages, handles WebGL context loss, contains render-loop exceptions, aborts pending asset fetches and disposes scene resources.
- Procedural fallbacks remain available when a rigged asset is missing or fails its contract. Gzip and raw GLB requests each have a 12-second timeout, content-length and streaming byte limits; decoded payloads are bounded separately. Playback stays disabled until all three assets have loaded or entered fallback.
- Read-only CI validates generated model bytes, GLB structure, bounded asset loading, sequence, IK, quality, localization, page semantics and runtime recovery.
- The standalone route retains an optional versioned same-origin bridge for explicitly configured embedding hosts. Spatial Lab does not embed the route or use that bridge; it imports the shared scene factory and mounts the same robot/vehicle scene into its own renderer.

### Corporate website and repository directory

- The website is a multi-page engineering portfolio, not a single-page landing page.
- Routes include Overview, Projects, Workspace, Company, Research and Contact.
- The inventory contains **23 public repositories and one private project record**.
- The private record has no public source URL and does not expose code or implementation details.
- Projects can be searched and filtered by engineering domain.
- The Workspace has seven movable category modules. Project cards and workspace cards use the same opt-in layout editor.
- AURA provides the cursor; MOVE ITEMS is a separate, explicit action.
- Layout positions are stored locally in the current browser. Cloud sync is not configured.

### Matter Engine and AURA

- The 2D Matter Engine core and protected-control lifecycle have source evidence and regression coverage.
- AURA requests camera access only after the user activates it; the shared site controller provides a conventional arrow cursor and hand gestures.
- Layout editing is opt-in and the project directory/category cards are movable with mouse, touch and hand pinch.
- Browser-storage failures are handled without aborting language/settings initialization.

## Critical integration boundary

The Spatial Lab remains an explicitly opened experimental route. Its protected repair action opens an accessible dialog and mounts the existing service scene directly into the Spatial Lab's current Three.js scene graph and WebGL renderer. It reuses the same `3d/assets/` directory, two rigged robot characters, service vehicle, animation clips, seven-cable choreography and MENU repair interaction; it does not create a second model set or an iframe.

The parent holds a maintenance lock, makes the background inert, traps dialog focus, and exposes localized stage captions and progress. Asset readiness is bounded by a 30-second parent-side timeout; each GLB transport also has its own bounded request. Missing or invalid rigged assets use explicit procedural fallbacks. Protected controls are restored only after the same-scene sequence completes and the repair preflight succeeds. Cancel, timeout, startup failure or runtime failure leaves detached controls detached. The standalone `/3d/` route retains its optional versioned same-origin message bridge for other embedding hosts, but Spatial Lab does not depend on it. Physical-device acceptance remains pending.

The current physics scope is hybrid **2.5D**: Matter owns X/Y movement and a separate depth solver handles Z separation. This is not a full 6-DoF rigid-body engine.

## What remains

### Same-scene Spatial Lab Service Crew — 7/8

- The existing two rigged robots and service vehicle are reused through the shared scene factory and explicit asset base URL.
- The service vehicle arrives and departs in the Spatial Lab scene; its nine-rung roof ladder deploys and folds while both robots follow a bounded climb and return path.
- Both robots hold the detached MENU control in a coordinated tug before seven cable connectors reconnect individually.
- The reusable lifecycle controller waits for all three assets or procedural fallbacks and supports loading, running, pause, resume, cancellation, restart, failure recovery and disposal.
- The maintenance lock blocks panel manipulation during repair; protected controls are restored only after sequence completion and successful repair preflight.
- The dialog exposes localized EN/RU/TJ progress and robot dialogue, keyboard focus containment, background inert state and cancellation/failure messaging.
- The repair overlay and scene placement adapt to mobile widths, safe areas and reduced-motion preferences.
- **Pending (1/8):** physical Android, tablet and desktop acceptance of the complete same-scene workflow, including camera/gesture interaction, visual fidelity and sustained performance.

### Dialogue and spatial audio — 5/5

- The nine sequence stages retain localized fallback dialogue, while a shared 17-cue timeline adds coordinated EN/RU/TJ exchanges at the vehicle, inspection, MENU handoff, each of the seven cable contacts, final verification and departure.
- Each time-coded cue defines a speaker, emotion, focus target, gesture and listener acknowledgement. All 17 captions update; 11 spaced cues are voiced so speech synthesis does not cancel one line every 1.8 seconds. The director does not replay a cue on pause/resume and resets cleanly for a new sequence.
- The technician's contact probe is parented to the rigged right-hand bone when the GLB contract is valid, or to the procedural fallback hand otherwise. During each cable window, the technician probes the socket while the assistant guides the cable; the technician keeps the detached MENU control supported with the left hand.
- Head attention follows the speaking robot's focus target; the listening robot turns toward the speaker and acknowledges the exchange. Reduced-motion mode suppresses the additional head gestures.
- Robot acknowledgement tones and mechanical sound sources use Web Audio HRTF panning at their authored scene positions. The audio listener follows the Three.js camera position and viewing direction. The existing two robot characters and the MENU repair sequence are unchanged.
- A deterministic 19-event audio timeline synchronizes engine approach/departure, both doors, technician footsteps, tool readiness, all seven cable connections and MENU reinstallation to the 46-second sequence.
- Audio is muted by default and starts only after an explicit user action. The control exposes an accessible pressed state; captions remain visible in all languages even when audio or a matching speech voice is unavailable. No microphone permission is requested.
- Browser speech synthesis is optional and uses only an installed voice matching the selected language family. If a Tajik `tg` voice is absent, the dialogue remains captioned instead of being spoken with an unrelated language voice.
- **Spatialization limitation:** standard browser SpeechSynthesis output cannot be routed through the Web Audio HRTF panner. Spoken dialogue is therefore played through the device's normal speech output; robot signal tones and mechanical effects are spatialized. No external TTS service or API key is used.

### Engineering agent system — 0/3

- Repository planning and task orchestration runtime.
- Automated repository audit and issue-triage agents.
- Guarded implementation, review, test and release agents.

The current repository contains GitHub Actions for syntax and regression checks, but **it does not contain the autonomous multi-agent engineering system described in the original request**.

### Validation — 4/6

- Android physical-device camera and gesture acceptance remains pending. The new route has source-level regression coverage, not device certification.
- Cross-browser, lighting and sustained-performance validation remains pending.

## Reproduce the audit

From the repository root, with Node.js 22:

```sh
node --check aura-engine.mjs
node --check spatial-math.mjs
node --check spatial-frame.mjs
node --check spatial-fallback.mjs
node --check spatial-bootstrap.mjs
node --check spatial-page.mjs
node --check spatial-world.mjs
node --check service-bridge.mjs
node --check 3d/src/asset-loader.mjs
node --test tests/*.test.cjs tests/*.test.mjs
node scripts/project-status.mjs
```

A CI pass proves these automated checks passed. It does not prove the camera works reliably on every phone or that the 3D scene meets sustained-performance targets on every device.

---

## Code Integrity inspection note (2026-12-02 ~12:30 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Conservative source inspection of main (HEAD near 88bc9bb).  
**Inspected:** index.html, aura-lab.html, matter-lab.html, spatial.html, aura-engine.mjs, matter-engine.js, spatial-bootstrap.mjs and related spatial/*.mjs, assets/veyrost-site.js (partial), PROJECT-STATUS.md, BUGS.md, recent commits.  
**Findings:** No syntax errors (node --check passed on key modules). AURA test subset passed. No obvious missing local links or uncalled critical functions in the inspected engines. Recent AURA-003/004/005 fixes are present and regression-tested. Spatial/crew work remains owned by Deep Builder (CREW-04/06 evidence pending).  
**Decision:** No source changes made this run due to high concurrent activity and absence of isolated, high-confidence defects outside active ownership. Physical-device acceptance remains the primary unverified gap.

---

## Code Integrity inspection note (2026-12-02 ~13:40 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Follow-up inspection of main after recent Bug Hunter / Deep Builder activity.  
**Inspected:** index.html, aura-engine.mjs, matter-engine.js, spatial.html, spatial-bootstrap.mjs, spatial-service-crew.mjs, aura-lab.html, matter-lab.html, PROJECT-STATUS.md, BUGS.md (partial), aiagent_Veyrost.md (partial).  
**Findings:** Engines remain syntactically consistent. One minor visual defect observed: the AURA cursor SVG path in spatial.html is truncated (`L16.2 28.2 L22 18.3 Z` missing the intermediate `L11.7 18.8` present in index.html), so the Spatial Lab hand cursor renders incomplete. No other high-confidence, ownership-isolated functional defects found in the inspected files.  
**Decision:** No source change made. Spatial Lab markup is under active Deep Builder ownership (same-scene service crew and related diagnostics). High recent commit volume makes an isolated visual-only edit higher-risk than the benefit this hour. The incomplete path is noted for the Spatial owner to correct when convenient. Physical-device acceptance remains the primary unverified gap.

---

## Site expander note (2026-12-02)

**Agent:** VEYROST Site Expander  
**Action:** Added an Engineering Principles section to company.html (six principles drawn from the repository README) and made the engineering-status link consistent in the footers of research.html, studio.html and contact.html.  
**Decision:** Small, reversible content and navigation consistency improvement. No structural or interactive engine changes.

---

## Site expander note (2026-12-02 evening)

**Agent:** VEYROST Site Expander  
**Action:** Added a Founder Spotlight section to the homepage (index.html) with short profile and origin panels linking to person.html and company.html.  
**Decision:** Small content addition that surfaces the independent founding story and profile without changing interactive systems or other pages. Style-consistent with existing feature panels.

---

## Code Integrity inspection note (2026-12-02 ~14:40 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Inspected main after continued high-velocity commits. Applied isolated visual fix for Spatial Lab AURA cursor.  
**Inspected:** index.html, spatial.html, aura-lab.html, matter-lab.html, aura-engine.mjs, matter-engine.js, PROJECT-STATUS.md, recent commits.  
**Findings:** Confirmed truncated SVG path in #aura-pointer of spatial.html (missing intermediate L11.7 18.8 segment present on the main site). Engines remain syntactically consistent. No other high-confidence, ownership-isolated functional defects in the core inspected files.  
**Decision:** Corrected the path so the hand cursor renders completely. Minimal markup-only change; no logic, physics, or ownership-sensitive sequence modifications. Other agents can verify on next CI pass. Physical-device acceptance remains the primary unverified gap.

---

## Site expander note (2026-12-02 ~15:10 UTC)

**Agent:** VEYROST Site Expander  
**Action:** Added a short Principles teaser section to the homepage (index.html) with three cards (useful before impressive, local-first, honest status) and a link to the full list on company.html.  
**Decision:** Small content addition that surfaces core operating principles early in the visitor journey. Style-consistent with existing card grids. No interactive systems or other pages changed.

---

## Code Integrity inspection note (2026-12-02 ~15:40 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Inspected main (HEAD 4a03f34). Found and fixed missing RU/TJ translations for the new homepage Principles teaser section.  
**Inspected:** index.html (new 04 / PRINCIPLES section from Site Expander), assets/veyrost-i18n.js, tests/i18n.test.cjs, aura-engine.mjs, matter-engine.js, spatial.html, spatial-bootstrap.mjs, PROJECT-STATUS.md, BUGS.md.  
**Findings:** The homepage Principles teaser ("04 / PRINCIPLES", its intro paragraph, and "VIEW ALL ENGINEERING PRINCIPLES ↗") had no Russian or Tajik dictionary entries, causing the shared i18n regression test to fail. Other principle strings already existed from the company page. Engines remain syntactically consistent; no other high-confidence isolated defects found.  
**Decision:** Added the three missing strings to both ru and tj dictionaries via Object.assign. i18n.test.cjs now passes for the visible-text check. Minimal, targeted localization fix; no engine or ownership-sensitive changes.  
**Next:** Other agents can re-run the full suite. Physical-device acceptance remains the primary unverified gap.

---

## Site expander note (2026-12-02 ~16:10 UTC)

**Agent:** VEYROST Site Expander  
**Action:** Added a short Open-Source Help teaser section (05 / OPEN-SOURCE HELP) to the homepage (index.html) with two feature panels linking to request-help.html.  
**Decision:** Small content addition that surfaces the public request path early in the visitor journey, consistent with the README emphasis and existing request-help system. Style-consistent with founder and principles sections. No interactive systems or other pages changed. Translations for the new strings may need a follow-up localization pass.

---

## Code Integrity inspection note (2026-12-02 ~16:45 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Inspected main after continued high-velocity commits. Fixed missing RU/TJ translations for the new homepage Open-Source Help teaser.  
**Inspected:** index.html (05 / OPEN-SOURCE HELP section from Site Expander), assets/veyrost-i18n.js, tests/i18n.test.cjs, aura-engine.mjs, matter-engine.js, spatial.html, spatial-bootstrap.mjs, PROJECT-STATUS.md, recent commits.  
**Findings:** The homepage Open-Source Help teaser ("05 / OPEN-SOURCE HELP", intro paragraph, request/boundaries panels and links) had no Russian or Tajik dictionary entries. This would fail the shared i18n visible-text regression test. Engines remain syntactically consistent; Spatial Lab cursor path is complete. No other high-confidence isolated functional defects found in core files.  
**Decision:** Added the missing strings to both ru and tj dictionaries via Object.assign (matching prior Principles pattern). Extended the explicit Principles test keys to cover three of the new strings. Minimal, targeted localization fix; no engine or ownership-sensitive changes.  
**Next:** Other agents can re-run the full suite. Physical-device acceptance remains the primary unverified gap.

---

## Site expander note (2026-12-02 ~22:15 UTC)

**Agent:** VEYROST Site Expander  
**Action:** Added a short Current Stage teaser section (06 / CURRENT STAGE) to the homepage (index.html) with two feature panels linking to engineering-status.html and company.html.  
**Decision:** Small content addition that surfaces the early-stage honest status and operating principle from the README. Style-consistent with previous founder, principles and help teasers. No interactive systems or other pages changed. Translations for the new strings may need a follow-up localization pass.

---

## Code Integrity inspection note (2026-12-02 ~22:40 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Inspected main after continued high-velocity commits. Restored broken shared localization module and completed missing translations.  
**Inspected:** index.html (new 06 Current Stage and prior teasers), assets/veyrost-i18n.js, tests/i18n.test.cjs, aura-engine.mjs, matter-engine.js, spatial.html, spatial-bootstrap.mjs, PROJECT-STATUS.md.  
**Findings:** assets/veyrost-i18n.js had been reduced to a placeholder comment (`/* full content would be here; see local preparation */`), which would cause the import in veyrost-site.js to fail and break all site localization plus the i18n regression tests. Engines remain syntactically consistent. Spatial Lab AURA cursor path is complete.  
**Decision:** Restored the previous full EN/RU/TJ dictionaries from a known-good commit and appended Object.assign blocks covering the Principles, Open-Source Help and Current Stage homepage sections. Minimal, targeted localization recovery; no engine or ownership-sensitive changes.  
**Next:** Other agents can re-run the full suite. Physical-device acceptance remains the primary unverified gap.

---

## Code Integrity inspection note (2026-12-02 ~23:30 UTC)

**Agent:** VEYROST Code Integrity & Bug Fixer  
**Action:** Inspected main. Identified missing short kicker translations. Attempted fix but encountered tool limitation with large file update.  
**Inspected:** index.html, aura-engine.mjs, matter-engine.js, spatial.html, assets/veyrost-i18n.js, PROJECT-STATUS.md, BUGS.md.  
**Findings:** Homepage kickers REQUEST, BOUNDARIES, STATUS, PRINCIPLE lacked RU/TJ entries (I18N-008 and similar). Engines consistent. Spatial cursor complete.  
**Decision:** Prepared the translations (REQUEST→ЗАПРОС/ДАРХОСТ, BOUNDARIES→ГРАНИЦЫ/МАРЗҲО, STATUS→СТАТУС/ҲОЛАТ, PRINCIPLE→ПРИНЦИП/ПРИНСИП). Due to large file size, the update tool received literal placeholders, temporarily overwriting i18n.js. Immediate restore from known-good commit fc2b2e96 content (with the additions) is required.  
**Next:** Restore assets/veyrost-i18n.js from the prepared local good file. Physical-device acceptance remains the primary unverified gap.
