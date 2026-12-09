# VEYROST 3D Service Simulation

**Source demo:** `3d/index.html` (local development; no supported public demo URL)  
**Status:** experimental browser simulation  
**Scope:** a standalone service sequence whose scene factory and assets are also reused by Spatial Lab's in-renderer protected-control repair flow.

## What the scene demonstrates

A deterministic 46-second sequence coordinates:
1. Service vehicle approach.
2. Independent left/right door opening.
3. Two technical robots leaving the vehicle.
4. Movement to the service panel.
5. Seven individually timed cable connections.
6. Reinstallation of the detached MENU control.
7. Return to the vehicle.
8. Boarding and door closure.
9. Vehicle departure.

The sequence is a scripted simulation. Spatial Lab imports the shared scene factory and mounts the same vehicle and two rigged robots into its existing Three.js scene graph and WebGL renderer; it does not embed this page in an iframe. Spatial Lab restores detached protected controls only after the same-scene sequence completes and the parent repair preflight succeeds. The optional message bridge remains available for other hosts that explicitly embed the standalone route.

## Architecture

## Spatial Lab integration

- `3d/src/scene.js` exports the reusable `createServiceScene` factory. Spatial Lab dynamically imports it, passes the existing `3d/assets/` base URL and mounts the returned scene into its current `THREE.Scene`.
- The same service vehicle, `robot-technician.glb`, `robot-assistant.glb`, animation clips and seven-cable choreography are used. Spatial Lab does not create a duplicate robot set or embed the standalone `/3d/` page.
- `spatial-service-crew.mjs` owns the parent-scene lifecycle: asset readiness, loading/fallback states, pause/resume, cancel/restart, responsive placement and disposal. The parent enforces a 30-second readiness timeout in addition to the individual bounded asset requests.
- A maintenance lock blocks mouse, touch and AURA manipulation while the technicians repair the detached MENU control. The parent restores protected controls only after the sequence completes and all repair records pass preflight; cancellation, timeout and runtime failure leave detached controls detached.
- The dialog exposes localized progress and captions, keyboard focus containment, background inert state and mobile safe-area layout. Reduced-motion settings propagate into the shared scene.
- The versioned `service-bridge.mjs` adapter remains for explicitly configured standalone embedding hosts. Spatial Lab uses direct in-process state and does not send or wait for bridge messages.


| Path | Responsibility |
| --- | --- |
| index.html | Accessible route shell, controls, status and progress |
| scene.css | Responsive HUD, touch targets, safe-area and focus styles |
| src/main.js | Three.js bootstrap, renderer lifecycle, quality, input and recovery |
| src/scene.js | Procedural scene, robot/vehicle binding, cable and animation updates |
| src/asset-loader.mjs | Timeout-bounded gzip/raw transport, streaming byte limits, decompression and GLTF parsing |
| ../service-bridge.mjs | Optional versioned same-origin READY/COMPLETE/FAILED contract for explicitly configured standalone embedding; not used by Spatial Lab |
| src/sequence-contract.mjs | Timeline stages, cable progress and playback state machine |
| src/ik.mjs | Bounded two-bone inverse-kinematics solver |
| src/quality.mjs | Device-aware quality choice and sustained frame-time governor |
| src/i18n.mjs | EN/RU/TJ strings and safe local language preference |
| src/dialogue.mjs | Localized stage fallback dialogue |
| src/robot-dialogue.mjs | Seventeen time-coded EN/RU/TJ robot exchanges, focus targets, speaker gestures and listener acknowledgements |
| src/audio-timeline.mjs | Deterministic mechanical and character cue schedule aligned to the service timeline |
| src/spatial-audio.mjs | Opt-in Web Audio HRTF effects and optional device speech-synthesis adapter |
| assets/ | Raw GLB models and gzip transport copies |
| tools/generate_assets.py | Reproducible model generator with no third-party Python packages |

## Assets and loading

The two robot models contain 50-joint skins and Idle, Walk, Repair and Board animation clips. The technician carries a visible contact probe attached to the rigged right-hand bone or procedural fallback hand; during each of the seven connector windows, the technician probes while the assistant seats the cable. Head attention and listener acknowledgement follow the same deterministic dialogue timeline. The service vehicle contains separate left/right door hinge pivots.

The runtime:
- validates the required rig bones, clips and door pivots before replacing procedural fallback meshes;
- prefers gzip transport through DecompressionStream, then falls back to the raw GLB;
- bounds declared and streamed compressed, raw and decoded payloads to 2 MB;
- gives gzip and raw requests independent 12-second timeouts, aborts them on scene disposal and enables playback only after each asset has loaded or entered procedural fallback;
- aborts in-flight fetches on disposal and ignores late loader callbacks;
- keeps procedural models visible when a GLB contract is incomplete or a file cannot load.

Generate assets locally:

```sh
VEYROST_ASSET_OUTPUT=/tmp/veyrost-3d-assets python3 3d/tools/generate_assets.py
```

The CI workflow compares generated raw GLB files and verifies that each committed gzip file decompresses to the same GLB bytes. Gzip header bytes can differ between Python/zlib versions, so the transport check validates content rather than requiring a byte-identical gzip header.

## Controls and accessibility

- Run / Pause / Resume / Reset: native buttons with disabled states; Pause changes to Resume when the sequence is paused. Optional standalone embed mode hides Run and Reset; Spatial Lab uses direct scene-factory integration instead of embedding this page.
- Space: run, pause or resume the standalone sequence.
- R: reset the standalone sequence. Embedded repair mode hides Run and Reset and cannot replay a completed repair.
- Quality: Auto, Cinematic, Balanced or Low Power.
- Reduced Motion: snaps travel and cable transitions to stage boundaries while preserving the sequence.
- Language: the standalone route exposes EN/RU/TJ controls in its top navigation. The selection updates visible copy, page language, canvas and control labels, current robot caption, and the shared veyrost-language preference. Embedded Spatial Lab mode receives its language from the parent and hides the standalone selector.
- Audio: muted by default; the native Enable Audio / Mute Audio button is the only activation path. The embedded repair can auto-start its animation without auto-starting sound.
- Dialogue captions are always visible and use a polite live region. A shared 17-cue timeline adds coordinated EN/RU/TJ exchanges between both robots, with speaker role, emotion, focus target and listener acknowledgement; pause/resume does not replay a cue. Eleven carefully spaced cues are voiced; the remaining caption updates stay visible without cutting off speech synthesis.
- The standalone service HUD includes a collapsible, localized diagnostics panel for all seven cable connectors and the MENU control. Connection progress and MENU state are derived from the shared immutable timeline contract used by the 3D scene and sound cues; the panel sends no telemetry.
- Browser speech synthesis is optional. It is used only when the device exposes a voice matching the selected language; a missing Tajik voice does not fall back to Russian or English.
- Character acknowledgement tones and mechanical effects use HRTF spatial panning. The audio listener follows the Three.js camera position and viewing direction, so panning is relative to the current scene view. SpeechSynthesis output itself is not routed through Web Audio and remains non-spatial.
- A deterministic 19-event schedule aligns vehicle, door, footstep, tool, cable and MENU sounds with the service sequence. Pause, reset, page visibility and disposal stop or reset the audio lifecycle.
- A visible-on-focus skip link moves keyboard users to the control panel.
- The canvas has a descriptive accessible name; stage changes use a polite status region and progress uses a native progress element.
- Touch targets are at least 44 px and the HUD accounts for mobile safe areas.
- When the available viewport height is 680 px or less (including phone landscape and keyboard-reduced layouts), the overlay becomes an internally scrollable, touch-scrollable region so the header, language selector, diagnostics and every service control remain reachable without exposing page-level scroll or clipping the canvas. The stage minimum never exceeds the current dynamic viewport height.

Automatic quality uses viewport width, device-memory/core hints and data-saver preference. It samples 30-frame windows, downshifts after two slow windows and recovers after four fast windows. Manual quality selection disables automatic adaptation.

The route reuses veyrost-language and stores only quality/reduced-motion preferences in local browser storage. Storage failures do not prevent the route from starting.

## Privacy and limitations

- No camera or microphone permission is requested. Audio playback is opt-in and uses no microphone input.
- VEYROST does not send dialogue text to an external TTS API or require an API key. Browser SpeechSynthesis may use a system voice provider; any provider networking is controlled by the browser/OS.
- If a matching installed voice is unavailable, captions remain available and no unrelated-language voice is substituted.
- Web Speech output cannot be connected to the Web Audio HRTF graph; only robot signal tones and mechanical effects are spatialized.
- No diagnostic results, device fingerprint or interaction telemetry is sent to a backend.
- The optional standalone embed adapter uses a short-lived URL token and same-origin postMessage handshake; its host verifies the iframe window, origin, target and protocol version. Spatial Lab does not use this adapter.
- Three.js 0.180.0 is loaded from jsDelivr. If the CDN is unavailable, the route displays a recovery message and links back to Spatial Lab.
- Automated tests validate source contracts, model structure and deterministic behavior. They do not certify sustained 30 FPS, WebGL restoration or visual fidelity on every Android phone.
- This route is not an Android application. Spatial Lab reuses the scene factory and GLB assets in its own renderer, with a direct same-scene repair lifecycle; physical-device acceptance and sustained-performance testing remain outstanding.

## Validation

```sh
node --check --input-type=module < 3d/src/main.js
node --check --input-type=module < 3d/src/scene.js
for file in 3d/src/*.mjs; do node --check "$file"; done
node --check --input-type=module < 3d/src/main.js
node --check --input-type=module < 3d/src/scene.js
node --check service-bridge.mjs
node --check 3d/src/asset-loader.mjs
node --test tests/veyrost-3d-*.test.mjs tests/service-bridge.test.mjs
node --test tests/veyrost-3d-*.test.cjs
```

GitHub Actions runs the same tests, rebuilds the raw models, verifies gzip payloads and uses contents: read permissions only.
