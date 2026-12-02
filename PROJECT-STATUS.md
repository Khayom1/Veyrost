# VEYROST — verified engineering status

**Audit date:** 2026-12-02  
**Branch:** main  
**Audit source:** node scripts/project-status.mjs  
**CI:** source syntax, regression tests and source-evidence audit are required before merge.

## Current source-evidence result

The checklist uses binary source evidence. It does not measure visual quality, user experience, production readiness, or real-device reliability.

| Area | Implemented | Total | Result |
|---|---:|---:|---:|
| Website foundation and project inventory | 11 | 11 | 100.00% |
| Matter Engine 2D | 9 | 9 | 100.00% |
| AURA hand controller | 13 | 13 | 100.00% |
| Main-site AURA integration | 8 | 8 | 100.00% |
| 3D spatial engine source | 12 | 12 | 100.00% |
| 3D Service Simulation | 12 | 12 | 100.00% |
| Depth-axis collision physics | 6 | 6 | 100.00% |
| Interactive depth controls | 7 | 7 | 100.00% |
| Spatial layout persistence | 4 | 4 | 100.00% |
| Spatial Lab controls | 2 | 2 | 100.00% |
| Spatial Lab localization | 1 | 1 | 100.00% |
| Protected control lifecycle | 5 | 5 | 100.00% |
| Technician service sequence | 0 | 8 | 0.00% |
| Dialogue and spatial audio | 0 | 5 | 0.00% |
| Engineering agent system | 0 | 3 | 0.00% |
| Validation and release | 4 | 6 | 66.67% |
| **Total** | **94** | **112** | **83.93%** |

- Implemented source criteria: **94 / 112**
- Pending criteria: **18 / 111**
- Failed source criteria: **0**
- Any later source edit must be validated again before merge.

## What now matches the requested direction

### 3D Service Simulation — 11/11

- The standalone /3d/ route is linked from Overview, Workspace and Spatial Lab and is listed in the canonical sitemap.
- The 46-second service state machine contains nine named stages and seven individually timed cable connectors.
- Two rigged 50-joint robot models expose Idle, Walk, Repair and Board clips; the service vehicle has independent left/right door hinges.
- The two-bone IK solver clamps unreachable targets and rejects invalid coordinates or bone lengths.
- Automatic quality uses device hints and sustained 30-frame performance windows; manual Low Power, Balanced and Cinematic modes remain available.
- EN/RU/TJ labels reuse the site's saved language preference.
- Reduced-motion mode, keyboard shortcuts, accessible status/progress, 44 px touch targets and mobile safe-area spacing are implemented.
- The renderer pauses on hidden pages, handles WebGL context loss, aborts pending asset fetches and disposes scene resources.
- Procedural fallbacks remain available when a rigged asset is missing or fails its contract; gzip transport falls back to raw GLB. Playback stays disabled until all three assets have loaded or entered fallback, and compressed requests have a 12-second timeout.
- Read-only CI validates generated model bytes, GLB structure, sequence, IK, quality, localization, page semantics and runtime recovery.
- This is a separate experimental route; it is not integrated into the Spatial Lab protected-control lifecycle and is not Android-certified.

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

The 3D source modules are mounted on a dedicated experimental route: `spatial.html` via `spatial-page.mjs`. The Workspace page links to this route, and the normal corporate pages remain unchanged. AURA pinch, hand movement, cancellation, hand-loss and pause/resume are connected to the spatial controller. The route restores the saved EN/RU/TJ language preference, localizes its title, help and controls, and provides an accessible manual pause/resume control coordinated with AURA emergency pause. The manual pause and AURA controls are disabled while startup fallback is active. The floating 3D scene and depth HUD are available only after explicitly opening this experimental route. All 3D source-level integration criteria are now present. Physical-device acceptance remains pending under Validation.

The current physics scope is hybrid **2.5D**: Matter owns X/Y movement and a separate depth solver handles Z separation. This is not a full 6-DoF rigid-body engine.

## What remains

### Spatial Lab-integrated Service Crew — 0/8

- Integrate the rigged technician and assistant models into the Spatial Lab scene.
- Integrate service-vehicle arrival/departure into the Spatial Lab scene.
- Physical ladder extraction, unfolding and climbing.
- Tug-of-war with a held detached interface component.
- Technician-controlled maintenance lock shared with the live Spatial Lab state.
- Connect the cable-reconnection sequence to the protected-control repair lifecycle.
- Connect sequence completion to live MENU control restoration.
- Complete cross-device acceptance of the integrated crew workflow.

### Dialogue and spatial audio — 0/5

- Localized character voice lines (EN/RU/TJ).
- Emotion and dialogue state machine.
- Positional character audio.
- Synchronized mechanical sound effects.
- Mute, permission and accessibility controls.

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
node --test tests/*.test.cjs tests/*.test.mjs
node scripts/project-status.mjs
```

A CI pass proves these automated checks passed. It does not prove the camera works reliably on every phone or that the 3D scene is integrated into a public route.