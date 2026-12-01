# VEYROST Spatial Interface — experimental engine

## Current website status

The corporate website is now a multi-page engineering portfolio:

- `index.html` — overview and engineering domains
- `projects.html` — 27 public repositories plus one restricted private-project record (verified 1 Dec 2026)
- `studio.html` — seven movable workspace categories and local preferences
- `company.html`, `research.html`, and `contact.html` — supporting company pages

AURA is integrated through `assets/veyrost-site.js`. It provides a conventional hand-controlled cursor and an opt-in layout editor for workspace categories and project cards.

**Public experimental route:** `spatial.html` mounts `SpatialWorldController` through `spatial-page.mjs`. The Workspace page links to this route explicitly; it does not replace the normal corporate website. The route connects AURA pinch-start/end, hand movement, hand-loss cancellation, and pause/resume to the spatial controller. Camera permission is requested only after the user activates AURA. This is an experimental browser feature, not an Android-certified release.

## Experimental engine architecture

- `spatial-world.mjs` — Three.js perspective scene, panel meshes, raycasting, and render loop.
- `spatial-frame.mjs` — bounded physics deltas and a pause-aware simulation clock.
- `spatial-bootstrap.mjs` / `spatial-fallback.mjs` — startup watchdog, accessible failure/retry UI, and late-load recovery.\n- `spatial-diagnostics.mjs` — local WebGL 2, secure-context, camera API, storage-access and reduced-motion readiness checks.
- `matter-engine.js` — 2D panel motion and collision response.
- `spatial-depth-physics.mjs` — Z-axis separation and restitution impulses for overlapping X/Y projections.
- `spatial-math.mjs` — screen/world mapping, panel layout and saved-layout validation.
- `protected-control.mjs` — protected component state machine and repair lifecycle.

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
- Startup failure disables both AURA and the pause control until the retry path confirms a successful engine start.\n- The Device Check disclosure reports WebGL 2, secure-context, camera API availability, local-storage access and reduced-motion preference without requesting camera permission or sending diagnostic data off-device.
- The route includes reset, depth controls, repair action, and an explicit exit to Workspace.
- Full regression CI currently passes. Physical Android camera/gesture acceptance, cross-browser checks and sustained-performance testing remain necessary before calling this production-ready.

## Still not implemented from the Service Crew concept

- Rigged realistic technicians.
- Service-vehicle arrival/departure and physical ladder handling.
- Tug-of-war with a held detached component.
- Technician-controlled maintenance lock and repair sequence.
- Cable reconnection animation.
- Localized character dialogue and emotion state machine.
- Spatially positioned voices and synchronized mechanical sounds.

## Validation

Run on Node.js 22:

```sh
node --check spatial-math.mjs
node --check spatial-world.mjs
node --test tests/*.test.cjs tests/*.test.mjs
node scripts/project-status.mjs
```

The CI suite validates module syntax and deterministic source-level behavior. It does not replace physical-device, lighting, cross-browser or sustained-performance testing.
