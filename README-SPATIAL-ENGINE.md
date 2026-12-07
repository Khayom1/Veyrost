# VEYROST Spatial Interface — experimental engine

## Current website status

The corporate website is now a multi-page engineering portfolio:

- `index.html` — overview and engineering domains
- `projects.html` — 22 source-linked projects plus two unlinked project records; GitHub inventory and portfolio link policy are separate (verified 2 Dec 2026)
- `studio.html` — seven movable workspace categories and local preferences
- `company.html`, `research.html`, and `contact.html` — supporting company pages

AURA is integrated through `assets/veyrost-site.js`. It provides a conventional hand-controlled cursor and an opt-in layout editor for workspace categories and project cards.

**Public experimental route:** `spatial.html` mounts `SpatialWorldController` through `spatial-page.mjs`. The Workspace page links to this route explicitly; it does not replace the normal corporate website. The route connects AURA pinch-start/end, hand movement, hand-loss cancellation, and pause/resume to the spatial controller. Camera permission is requested only after the user activates AURA. This is an experimental browser feature, not an Android-certified release.

## 3D Service Simulation — standalone and same-scene Spatial Lab repair

The standalone simulation remains available at https://veyrost.is-a.dev/3d/. Spatial Lab now reuses its exact scene factory, asset directory, two rigged robot characters, service vehicle, animation clips, seven-cable choreography and MENU repair interaction. The parent no longer creates an iframe: it mounts the service scene into the existing `SpatialWorldController` scene graph and renders it through the same WebGL renderer and camera. The two original robot characters and protected-control interaction are preserved.

- `3d/src/scene.js` accepts an explicit `assetBaseUrl`, so both routes use the same `/3d/assets/` files without copying models.
- The existing service vehicle receives a procedural nine-rung roof ladder. The ladder deploys during crew exit and folds before departure; both rigged robots follow a bounded 3D climb, approach and return path.
- At the start of the cable-repair stage, both robots hold the detached MENU control in a short coordinated tug-of-war. The seven connectors then engage individually, beginning at 14 seconds, while the original 46-second sequence contract remains unchanged.
- `spatial-service-crew.mjs` owns the same-scene lifecycle: bounded asset readiness, explicit loading/running/paused/complete/failed states, pause/resume, cancellation, restart, responsive placement and disposal.
- Spatial Lab loads Three.js `GLTFLoader` through an import map and dynamically imports the shared scene factory. Vehicle, technician and assistant assets are fetched from the same-origin `3d/assets/` directory.
- The maintenance lock blocks panel manipulation during the sequence. The repair dialog exposes accessible progress and localized stage captions. Protected controls are restored only after the complete sequence and a successful repair preflight; cancellation, asset timeout or runtime failure leaves them detached.
- The standalone `/3d/` route remains independent and retains the optional versioned bridge for its own embedded mode. Spatial Lab itself no longer depends on that bridge.
- Reduced motion suppresses continuous ladder/climb/tug interpolation while preserving the staged repair sequence. The existing standalone keyboard controls, audio captions and opt-in audio behavior remain available.
- The renderer pauses when the document is hidden, contains render-loop exceptions, handles WebGL context loss, aborts pending asset fetches and disposes scene resources on page exit.
- Gzip transport is used when supported; the uncompressed GLB is the fallback. Both requests have a 12-second timeout, declared and streamed byte limits, and decoded-output bounds. Procedural robots remain visible if a rigged asset is unavailable or fails its contract.
- The route does not request camera or microphone access and does not send diagnostics or interaction telemetry to a server. Quality and reduced-motion preferences are stored locally.
- Three.js 0.180.0 remains the standalone route's runtime; Spatial Lab uses Three.js 0.187.0 for its existing renderer and resolves the matching `three/addons/` modules through its import map.

This remains an experimental browser feature. Automated source, asset, sequence and accessibility checks do not certify performance on every Android device or browser.

## Experimental engine architecture

- `spatial-world.mjs` — Three.js perspective scene, panel meshes, raycasting, render loop and same-scene repair orchestration.
- `spatial-service-crew.mjs` — bounded service-asset readiness and pause/resume/cancel/disposal lifecycle mounted into the parent scene.
- `spatial-frame.mjs` — bounded physics deltas and a pause-aware simulation clock.
- `spatial-bootstrap.mjs` / `spatial-fallback.mjs` — startup watchdog, accessible failure/retry UI, and late-load recovery.
- `spatial-diagnostics.mjs` — local WebGL 2, secure-context, camera API, storage-access and reduced-motion readiness checks.
- `matter-engine.js` — 2D panel motion and collision response.
- `spatial-depth-physics.mjs` — Z-axis separation and restitution impulses for overlapping X/Y projections.
- `spatial-math.mjs` — screen/world mapping, panel layout and saved-layout validation.
- `protected-control.mjs` — protected component state machine and repair lifecycle.
- `service-bridge.mjs` — strict, versioned same-origin message contract retained for the standalone service route; Spatial Lab repair uses direct same-scene state.

The physics combination is hybrid **2.5D**: Matter owns X/Y motion and a separate solver owns Z separation. It is not a general six-degree-of-freedom rigid-body engine.

## Implemented source capabilities

- Perspective camera and responsive Three.js renderer.
- Physical-material panels, lights, depth layers and motion.
- Raycast selection methods for pointer and hand input.
- Matter-backed X/Y collisions and bounded compression.
- Z-axis overlap resolution with mass weighting and restitution.
- Depth slider, step controls, wheel adjustment and persistence.
- Versioned panel-layout validation and responsive restoration.
- Protected HOME and AI SYSTEMS lifecycle: first pull resists, second releases, repair restores the mount.

These are source-level capabilities, not proof of Android device certification, cross-browser compatibility, or sustained-performance readiness.

## Integration and remaining validation

- `spatial.html` is the dedicated, explicitly opened 3D route.
- `studio.html` links to the route; the default corporate pages remain unchanged.
- `spatial-page.mjs` connects AURA pinch, drag, cancel, hand-loss and pause/resume states.
- The AURA emergency-pause gesture now freezes Matter/depth physics and the simulation clock while the renderer remains alive; resuming does not accumulate a large frame delta.
- The 3D scene observes `prefers-reduced-motion`, stops decorative panel/core/ring/star movement, and removes the media-query listener on disposal while preserving direct interaction physics.
- Spatial Lab provides a focus-revealed keyboard navigation path to all six destinations and exposes its scene mount as the page's main landmark.
- A 15-second startup watchdog exposes an accessible retry when module loading stalls; a late successful load removes the temporary fallback, while a failed startup keeps it visible.
- The route includes a keyboard-operable pause/resume control that coordinates manual pause with AURA emergency pause; an explicit resume can clear either pause source.
- The route restores the saved EN/RU/TJ preference from `veyrost-language` and localizes its title, help, AURA, pause, reset, exit, keyboard-navigation labels and 3D panel labels.
- Startup failure, module-load timeout and unavailable-engine messages use the selected language; the retry button and its accessible name are localized even when the page module fails before language initialization.
- Startup failure disables both AURA and the pause control until the retry path confirms a successful engine start.
- The Device Check disclosure reports WebGL 2, secure-context, camera API availability, local-storage access and reduced-motion preference without requesting camera permission or sending diagnostic data off-device.
- The route includes reset, depth controls, a same-scene robot repair action, and an explicit exit to Workspace.
- The repair action reuses the two rigged robots and service vehicle in the existing canvas, exposes progress and localized dialogue, and preserves the detached-control state on cancel or failure.
- Physical Android/tablet acceptance, cross-browser checks, lighting review and sustained-performance testing remain necessary before calling this production-ready.

## Validation

Run on Node.js 22:

```sh
node --check spatial-math.mjs
node --check spatial-world.mjs
node --check spatial-service-crew.mjs
node --check service-bridge.mjs
node --check 3d/src/asset-loader.mjs
node --test tests/*.test.cjs tests/*.test.mjs
node scripts/project-status.mjs
```

The CI suite validates module syntax and deterministic source-level behavior. It does not replace physical-device, lighting, cross-browser or sustained-performance testing.
