# VEYROST Spatial Interface — experimental engine

## Current website status

The corporate website is now a multi-page engineering portfolio:

- `index.html` — overview and engineering domains
- `projects.html` — 23 public repositories plus one restricted private-project record (verified 2 Dec 2026)
- `studio.html` — seven movable workspace categories and local preferences
- `company.html`, `research.html`, and `contact.html` — supporting company pages

AURA is integrated through `assets/veyrost-site.js`. It provides a conventional hand-controlled cursor and an opt-in layout editor for workspace categories and project cards.

**Public experimental route:** `spatial.html` mounts `SpatialWorldController` through `spatial-page.mjs`. The Workspace page links to this route explicitly; it does not replace the normal corporate website. The route connects AURA pinch-start/end, hand movement, hand-loss cancellation, and pause/resume to the spatial controller. Camera permission is requested only after the user activates AURA. This is an experimental browser feature, not an Android-certified release.

## 3D Service Simulation — standalone and Spatial Lab repair route

The service simulation remains available at https://veyrost.is-a.dev/3d/ and is also launched from the Spatial Lab protected-control repair action. The Spatial Lab opens it in an accessible same-origin iframe dialog; the same two rigged technical robots, service vehicle, seven-cable sequence and MENU reinstallation are reused. The original robot characters and the protected-control interaction are preserved.

- 3d/src/sequence-contract.mjs owns a deterministic 46-second state machine: vehicle approach, door opening, technician exit, seven cable connections, MENU control reinstallation, boarding and departure.
- 3d/assets/ contains two skinned 50-joint robot models and a service vehicle with independent left/right door hinges. Each robot has Idle, Walk, Repair and Board clips.
- 3d/src/ik.mjs provides a bounded two-bone arm solver; unreachable targets are clamped and invalid inputs are rejected.
- 3d/src/quality.mjs chooses a mobile-aware initial tier and changes quality only after sustained 30-frame performance windows.
- 3d/src/i18n.mjs provides EN/RU/TJ labels and restores the site's saved language preference.
- 3d/src/asset-loader.mjs bounds gzip and raw requests independently, enforces streaming and decoded byte limits, and propagates scene-disposal aborts.
- service-bridge.mjs defines the versioned READY/COMPLETE/FAILED protocol shared by Spatial Lab and the embedded service route.
- Reduced motion replaces continuous travel/cable interpolation with discrete stage changes. Space toggles playback, R resets, and all controls remain native keyboard-operable elements.
- The renderer pauses when the document is hidden, contains render-loop exceptions, handles WebGL context loss, aborts pending asset fetches and disposes scene resources on page exit.
- Gzip transport is used when supported; the uncompressed GLB is the fallback. Both requests have a 12-second timeout, declared and streamed byte limits, and decoded-output bounds. Procedural robots remain visible if a rigged asset is unavailable or fails its contract.
- The route does not request camera or microphone access and does not send diagnostics or interaction telemetry to a server. Quality and reduced-motion preferences are stored locally.
- In embedded mode, the child announces READY, auto-starts only after all assets settle, and sends COMPLETE only after the 46-second sequence finishes. Spatial Lab validates the exact iframe source, same origin, ephemeral token, target and protocol version before restoring protected controls. Startup failure, runtime failure, cancel and the 30-second bootstrap timeout leave controls detached.
- Three.js 0.180.0 is loaded from jsDelivr through an import map. If the CDN or WebGL is unavailable, the route displays a recovery message and links back to Spatial Lab.

This route is still experimental. Automated source, asset, sequence and accessibility checks do not certify performance on every Android device or browser.
## Experimental engine architecture

- `spatial-world.mjs` — Three.js perspective scene, panel meshes, raycasting, and render loop.
- `spatial-frame.mjs` — bounded physics deltas and a pause-aware simulation clock.
- `spatial-bootstrap.mjs` / `spatial-fallback.mjs` — startup watchdog, accessible failure/retry UI, and late-load recovery.
- `spatial-diagnostics.mjs` — local WebGL 2, secure-context, camera API, storage-access and reduced-motion readiness checks.
- `matter-engine.js` — 2D panel motion and collision response.
- `spatial-depth-physics.mjs` — Z-axis separation and restitution impulses for overlapping X/Y projections.
- `spatial-math.mjs` — screen/world mapping, panel layout and saved-layout validation.
- `protected-control.mjs` — protected component state machine and repair lifecycle.
- `service-bridge.mjs` — strict, versioned same-origin iframe message contract.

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
- The route includes reset, depth controls, repair action, and an explicit exit to Workspace.
- The standalone service route has dedicated asset, sequence, IK, localization and runtime checks; physical Android acceptance remains pending. Physical Android camera/gesture acceptance, cross-browser checks and sustained-performance testing remain necessary before calling this production-ready.

## Remaining same-scene Service Crew work

The protected repair lifecycle now launches the existing robot simulation through a verified iframe bridge and restores controls only after sequence completion. The following work is still pending because the robot scene remains a separate renderer:

- Move both rigged robots and the service vehicle into the Spatial Lab renderer.
- Add physical ladder extraction, unfolding and robot climbing.
- Add a same-scene tug-of-war with a held detached component.
- Replace the iframe-level maintenance lock with a shared same-scene crew state machine.
- Render cable reconnection directly in the Spatial Lab canvas.
- Add localized character dialogue, emotion states and spatial audio.

## Validation

Run on Node.js 22:

```sh
node --check spatial-math.mjs
node --check spatial-world.mjs
node --check service-bridge.mjs
node --check 3d/src/asset-loader.mjs
node --test tests/*.test.cjs tests/*.test.mjs
node scripts/project-status.mjs
```

The CI suite validates module syntax and deterministic source-level behavior. It does not replace physical-device, lighting, cross-browser or sustained-performance testing.
