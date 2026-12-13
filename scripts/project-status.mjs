import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checks = [
  // Website foundation: exact source-level acceptance checks.
  ["WEB-01","Website foundation","Canonical production URL","index.html",/<link rel="canonical"/],
  ["WEB-02","Website foundation","Open Graph metadata","index.html",/<meta property="og:title"/],
  ["WEB-03","Website foundation","Responsive mobile layout","assets/veyrost-corporate.css",/@media\(max-width:760px\)/],
  ["WEB-04","Website foundation","EN/RU/TJ language selectors","index.html",/data-lang="en"[\s\S]*data-lang="ru"[\s\S]*data-lang="tj"/],
  ["WEB-05","Website foundation","Multi-page navigation includes projects, Studio and company","index.html",/href="projects\.html"[\s\S]*href="https:\/\/studio\.veyrost\.com\/"[\s\S]*href="company\.html"/],
  ["WEB-06","Website foundation","The homepage presents products, selected work and paused service intake","index.html",/href="\/products"[\s\S]*id="home-work"[\s\S]*Custom software development and new orders are postponed/],
  ["WEB-07","Website foundation","Project directory has category filters and an inventory grid","projects.html",/project-filter[\s\S]*id="project-grid"/],
  ["WEB-08","Website foundation","Dedicated contact and collaboration page","contact.html",/mailto:prafessorittiloot@gmail\.com/],
  ["WEB-09","Website foundation","Project inventory advertises the public portfolio only","projects.html",/22 PUBLIC PROJECTS/],
  ["WEB-10","Website foundation","Workspace excludes the former private systems category","studio.html",/^(?![\s\S]*data-layout-id="workspace-private")[\s\S]*data-layout-id="workspace-commerce"/],
  ["WEB-11","Website foundation","Project grid excludes private entries before rendering","assets/veyrost-site.js",/\.filter\(p=>p\.visibility!=="private"&&getSafeRepositoryUrl\(p\.url\)\)/],

  // Matter Engine: prototype behavior present in source.
  ["MAT-01","Matter Engine 2D","Physics world implementation","matter-engine.js",/class MatterWorld/],
  ["MAT-02","Matter Engine 2D","Mass parameter","matter-engine.js",/mass/],
  ["MAT-03","Matter Engine 2D","Elasticity parameter","matter-engine.js",/elasticity/],
  ["MAT-04","Matter Engine 2D","Friction parameter","matter-engine.js",/friction/],
  ["MAT-05","Matter Engine 2D","Collision resolution and impulse response","matter-engine.js",/normalSpeed[\s\S]*impulse/],
  ["MAT-06","Matter Engine 2D","Bounded material compression","matter-engine.js",/maxCompression/],
  ["MAT-07","Matter Engine 2D","Protected two-stage detachment","matter-engine.js",/tryDetach[\s\S]*heavy-lock/],
  ["MAT-08","Matter Engine 2D","Protected component repair","matter-engine.js",/repair\(/],
  ["MAT-09","Matter Engine 2D","Pointer/touch editing and local persistence","matter-lab.html",/pointerdown[\s\S]*localStorage/],

  // AURA hand-input controller: source checks, not a physical-camera certification.
  ["AUR-01","AURA hand controller","Explicit browser camera permission request","aura-engine.mjs",/getUserMedia/],
  ["AUR-02","AURA hand controller","MediaPipe Tasks Vision integration","aura-engine.mjs",/tasks-vision/],
  ["AUR-03","AURA hand controller","Live video landmark inference","aura-engine.mjs",/detectForVideo/],
  ["AUR-04","AURA hand controller","Mirrored selfie-camera coordinate mapping","aura-engine.mjs",/\(1\s*-\s*x\)/],
  ["AUR-05","AURA hand controller","Smoothed cursor coordinates","aura-engine.mjs",/AURA_CONFIG\.smoothing/],
  ["AUR-06","AURA hand controller","Cursor visibility controlled by hand tracking","aura-engine.mjs",/cursor\.style\.visibility = "visible"/],
  ["AUR-07","AURA hand controller","Pinch gesture classification","aura-engine.mjs",/pinchThreshold/],
  ["AUR-08","AURA hand controller","Pinch activates underlying control","aura-engine.mjs",/target\.click\(\)/],
  ["AUR-09","AURA hand controller","Two-finger scrolling","aura-engine.mjs",/scrollBy\(/],
  ["AUR-10","AURA hand controller","Open-palm cancel event","aura-engine.mjs",/gesture === "open_palm"[\s\S]*"cancel"/],
  ["AUR-11","AURA hand controller","Fist emergency pause and open-palm resume","aura-engine.mjs",/emergency-pause[\s\S]*"resume"/],
  ["AUR-12","AURA hand controller","GPU initialization with CPU fallback","aura-engine.mjs",/\["GPU", "CPU"\]/],
  ["AUR-13","AURA hand controller","Camera stream tracks explicitly stopped","aura-engine.mjs",/getTracks\(\)[\s\S]*track\.stop\(\)/],

  // Customer-facing navigation.
  ["INT-01","Public navigation","Homepage links to the service guide","index.html",/data-service-guide/],
  ["INT-02","Public navigation","Local help links follow the selected language","assets/veyrost-site.js",/language==="tj"\?"-tg":language==="ru"\?"-ru"[\s\S]*services\|help[\s\S]*link\.href=.*suffix/],
  ["INT-03","Public navigation","Homepage offers a keyboard skip link","index.html",/href="#main-content"/],
  ["INT-04","Public navigation","Project directory can filter public projects","assets/veyrost-site.js",/filterProjects\(/],
  ["INT-05","Public navigation","Guest order page links back to the form after sign-in","orders.html",/next=%2Forders\.html%23order-form/],
  ["INT-06","Public navigation","Homepage omits camera and layout controls","index.html",/^(?![\s\S]*id="(?:aura-toggle|layout-toggle)")[\s\S]+/],
  ["INT-07","Public navigation","Shared UI exposes EN/RU/TJ labels","assets/veyrost-site.js",/translations=/],
  ["INT-08","Public navigation","Language and settings controls tolerate unavailable browser storage","assets/veyrost-site.js",/try\{saved=localStorage\.getItem\(key\)/],

  // Not yet implemented: each row is a specific acceptance requirement.
  ["3D-01","3D spatial environment","Three.js WebGL scene renderer","spatial-world.mjs",/new THREE\.WebGLRenderer/],
  ["3D-02","3D spatial environment","Perspective camera with responsive field of view","spatial-world.mjs",/new THREE\.PerspectiveCamera[\s\S]*camera\.fov[\s\S]*_resize/],
  ["3D-03","3D spatial environment","Lit physical 3D interface panels","spatial-world.mjs",/new THREE\.MeshPhysicalMaterial/],
  ["3D-04","3D spatial environment","2D Matter-backed planar collision and bounded deformation","spatial-world.mjs",/new Matter\.MatterWorld[\s\S]*this\.physics\.step\(delta\)/],
  ["3D-05","3D spatial environment","Raycast selection and hand-driven object control","spatial-world.mjs",/new THREE\.Raycaster[\s\S]*beginHandPress\(x, y\)[\s\S]*onHandMove\(x, y\)/],
  ["3D-06","3D spatial environment","Mobile pixel-ratio cap and responsive layout","spatial-world.mjs",/setPixelRatio\(Math\.min[\s\S]*width < 680 \? 1\.2 : 1\.5/],
  ["3D-07","3D spatial environment","Independent panel depth layers in perspective scene","spatial-world.mjs",/userData\.depth = \[[-0-9., ]+\][\s\S]*position\.set\(position\.x, position\.y, panel\.group\.userData\.depth/],
  ["3D-08","3D spatial environment","Depth-aware panel tilt and floating animation","spatial-world.mjs",/group\.rotation\.set\([\s\S]*group\.rotation\.y \+=/],
  ["3D-09","3D spatial environment","Spatial engine is mounted from a reachable public website route","spatial-page.mjs",/new SpatialWorldController[\s\S]*\.start\(\)/],
  ["3D-10","3D spatial environment","AURA pause freezes simulation updates while rendering remains active","spatial-world.mjs",/advanceSpatialTime\(this\.simulationElapsed, delta, this\.paused \|\| this\.reducedMotion\)[\s\S]*if \(!this\.paused\) this\._stepSimulation/],
  ["3D-11","3D spatial environment","Reduced-motion preference suppresses decorative 3D movement","spatial-world.mjs",/prefers-reduced-motion: reduce[\s\S]*this\.paused \|\| this\.reducedMotion[\s\S]*if \(!this\.reducedMotion\)/],
  ["3D-12","3D spatial environment","Spatial route exposes keyboard-accessible destinations","spatial.html",/spatial-keyboard-nav/],
  ["DPH-01","Depth-axis collision physics","Dedicated Z-axis physics world and body registry","spatial-depth-physics.mjs",/export class DepthPhysicsWorld[\s\S]*this\.bodies = new Map\(\)/],
  ["DPH-02","Depth-axis collision physics","Projected X/Y overlap gates depth collision","spatial-depth-physics.mjs",/function overlap2D[\s\S]*a\.width \+ b\.width[\s\S]*a\.height \+ b\.height/],
  ["DPH-03","Depth-axis collision physics","Mass-weighted positional correction","spatial-depth-physics.mjs",/referenceMass[\s\S]*a\.mass[\s\S]*b\.mass[\s\S]*shareA[\s\S]*shareB[\s\S]*correction \* shareA[\s\S]*correction \* shareB/],
  ["DPH-04","Depth-axis collision physics","Restitution-based depth impulse response","spatial-depth-physics.mjs",/1 \+ this\.restitution[\s\S]*velocityZ/],
  ["DPH-05","Depth-axis collision physics","Matter X/Y synchronization and depth-render integration","spatial-world.mjs",/depthBody\.x = planar\.x \+ planar\.width \/ 2[\s\S]*this\.depthPhysics\.step\(delta\)[\s\S]*panel\.group\.position\.z = depthBody\.z/],
  ["DPH-06","Depth-axis collision physics","Layout reset restores initial depth and clears Z velocity","spatial-world.mjs",/this\.physics\.reset\(\)[\s\S]*this\.depthPhysics\?\.reset\(\)/],
  ["DUI-01","Interactive depth controls","Touch-friendly depth slider and step buttons","spatial-world.mjs",/_buildDepthControl\(\)[\s\S]*type = "range"[\s\S]*adjustSelectedDepth\(-0\.05, true\)[\s\S]*adjustSelectedDepth\(0\.05, true\)/],
  ["DUI-02","Interactive depth controls","Mouse wheel and precision modifier change panel depth","spatial-world.mjs",/addEventListener\("wheel", this\._wheel, \{ passive: false \}\)[\s\S]*event\.shiftKey \? 0\.01 : 0\.035[\s\S]*setPanelDepth\(id, body\.z \+ direction \* fine, true\)/],
  ["DUI-03","Interactive depth controls","Depth range is clamped and anchored controls are immutable","spatial-world.mjs",/body\.anchored \|\| !Number\.isFinite[\s\S]*Math\.max\(-1\.25, Math\.min\(1\.25/],
  ["DUI-04","Interactive depth controls","Depth values are persisted and restored in the existing layout format","spatial-world.mjs",/depthBody\.z = item\.z[\s\S]*z: Number\(\(depthBody\?\.z \?\? 0\)\.toFixed\(4\)\)/],
  ["DUI-05","Interactive depth controls","Depth controls have EN/RU/TJ labels and instructions","spatial-world.mjs",/depth: "PANEL DEPTH"[\s\S]*depth: "ГЛУБИНА ПАНЕЛИ"[\s\S]*depth: "ЧУҚУРИИ ПАНЕЛ"/],
  ["DUI-06","Interactive depth controls","AURA pinch can activate the depth step buttons","aura-engine.mjs",/elementFromPoint\(x, y\)[\s\S]*target\.click\(\)/],
  ["DUI-07","Interactive depth controls","Mobile depth HUD avoids repair control and shields AURA overlay pinches","spatial-world.mjs",/repairButton\?\.style\.display === "block"[\s\S]*max\(132px, env\(safe-area-inset-bottom\)\)[\s\S]*elementFromPoint[\s\S]*spatial-depth-control[\s\S]*spatial-repair-control/],
  ["LAY-01","Spatial layout persistence","Versioned local layout serialization","spatial-world.mjs",/version: 1, panels/],
  ["LAY-02","Spatial layout persistence","Saved layout validation and unknown-ID rejection","spatial-math.mjs",/validateSavedLayout[\s\S]*allowed\.has\(panel\.id\)/],
  ["LAY-03","Spatial layout persistence","Normalized panel coordinates restored from local storage","spatial-world.mjs",/localStorage\?\.getItem[\s\S]*item\.x \* this\.window\.innerWidth/],
  ["LAY-04","Spatial layout persistence","Reset clears saved layout and restores initial layout","spatial-world.mjs",/removeItem\(this\.storageKey\)[\s\S]*this\.physics\.reset\(\)/],
  ["PRO-01","Protected control lifecycle","Protected navigation controls are anchored on mount","spatial-world.mjs",/protectedIds = new Set\(\["home", "ai-systems"\]\)[\s\S]*anchored: isProtected/],
  ["PRO-02","Protected control lifecycle","First pull resists and second pull detaches","protected-control.mjs",/first-pull-resisted[\s\S]*mount-released/],
  ["PRO-03","Protected control lifecycle","Detached control reveals fixed 3D mount socket","spatial-world.mjs",/_buildProtectedSocket[\s\S]*socket\.visible = true/],
  ["PRO-04","Protected control lifecycle","Repair restores mount, original depth and hides socket","spatial-world.mjs",/records\.some\(record => !record\.body \|\| !record\.depthBody\)[\s\S]*record\.control\.beginRepair\(\)[\s\S]*this\.physics\.repair\(record\.id\)[\s\S]*record\.depthBody\.z = record\.depthBody\.initialZ[\s\S]*record\.control\.completeRepair\(\)[\s\S]*socket\.visible = false/],
  ["PRO-05","Protected control lifecycle","Repair action is localized in EN/RU/TJ","spatial-world.mjs",/repair: "REPAIR MOUNT"[\s\S]*repair: "ВОССТАНОВИТЬ КРЕПЛЕНИЕ"[\s\S]*repair: "ПАЙВАСТКУНИРО БАРҚАРОР КУН"/],


  ["CREW-01","Same-scene Spatial Lab Service Crew","Existing two rigged robots and service vehicle reuse a configurable asset base","3d/src/scene.js",/options\.assetBaseUrl[\s\S]*service-vehicle\.glb[\s\S]*robot-technician\.glb[\s\S]*robot-assistant\.glb/],
  ["CREW-02","Same-scene Spatial Lab Service Crew","Service vehicle arrival and departure remain in the shared scene","3d/src/scene.js",/vehicle\.position\.x=-5\+approach\*1\.5-depart\*7/],
  ["CREW-03","Same-scene Spatial Lab Service Crew","Procedural roof ladder deploys and folds with nine rungs","3d/src/scene.js",/service-ladder-pivot[\s\S]*for\(let rung=0;rung<9;rung\+\+\)[\s\S]*ladderPivot\.rotation\.z=phase\(4,7\)\*\(1-ladderFold\)\*1\.18/],
  ["CREW-04","Same-scene Spatial Lab Service Crew","Both robots follow a bounded ladder-climb and return path","3d/src/scene.js",/returnWalk=phase\(35,40\)[\s\S]*climb=reducedMotion\?0:smooth\(\(t-7\)\/1\.7\)\*\(1-smooth\(\(t-8\.7\)\/2\.3\)\)[\s\S]*const out=clamp\(walk,0,1\),back=returnWalk;[\s\S]*const z=2\.5-.35\*exit-4\.15\*out\+4\.15\*back\+\.35\*board;[\s\S]*const climbOffset=climb\*\(i===0\?1\.22:\.92\)[\s\S]*actor\.root\.position\.set\(x-repairShift,climbOffset,z\)/],
  ["CREW-05","Same-scene Spatial Lab Service Crew","Both rigged robots hold the moving MENU control before wiring","3d/src/scene.js",/(?=[\s\S]*const tugging=detached&&t<14)(?=[\s\S]*assistant\.ikTargets=\[)(?=[\s\S]*button\.position\.copy\(menuCenter\))/],
  ["CREW-06","Same-scene Spatial Lab Service Crew","Seven cable connectors reconnect individually after the MENU handoff","3d/src/scene.js",/import \{ WIRE_CONNECTIONS, wireProgress, createSequenceController \} from "\.\/sequence-contract\.mjs";[\s\S]*const cables=\[\];[\s\S]*for\(let i=0;i<7;i\+\+\)[\s\S]*cables\.push\(mesh\)[\s\S]*function updateCableMeshes\(time\)\{[\s\S]*cables\.forEach\(\(c,i\)=>\{[\s\S]*const wire=WIRE_CONNECTIONS\[i\][\s\S]*wireProgress\(time,i\)[\s\S]*WIRE_CONNECTIONS\.find\(wire=>t>=wire\.start&&t<wire\.start\+wire\.duration\)/],
  ["CREW-07","Same-scene Spatial Lab Service Crew","Same-scene controller bounds readiness and supports pause, resume, cancel and disposal","spatial-service-crew.mjs",/SERVICE_CREW_LOAD_TIMEOUT_MS[\s\S]*areServiceAssetsSettled[\s\S]*this\.runtime\.sequence\.play\(\)[\s\S]*pause\(\)[\s\S]*resume\(\)[\s\S]*cancel\(\)[\s\S]*dispose\(\)/],
  ["CREW-08","Same-scene Spatial Lab Service Crew","Physical Android/tablet/desktop acceptance of the complete same-scene workflow",null,null],

  ["AUD-01","Dialogue and spatial audio","Localized character dialogue and device speech-language tags (EN/RU/TJ)","3d/src/dialogue.mjs",/const CUES = Object\.freeze\(\{\s*en:[\s\S]*?ru:[\s\S]*?tj:/],
  ["AUD-02","Dialogue and spatial audio","Stage-aware dialogue director with actor and emotion state","3d/src/dialogue.mjs",/emotion[\s\S]*createDialogueDirector[\s\S]*observe/],
  ["AUD-03","Dialogue and spatial audio","HRTF spatial positioning for robot signal tones and mechanical sound sources","3d/src/spatial-audio.mjs",/createPanner[\s\S]*panningModel = "HRTF"[\s\S]*setPannerPosition/],
  ["AUD-04","Dialogue and spatial audio","Timeline-synchronized vehicle, door, footstep, tool, wire and MENU repair effects","3d/src/audio-timeline.mjs",/AUDIO_EVENTS[\s\S]*wire-connect[\s\S]*engine-departure/],
  ["AUD-05","Dialogue and spatial audio","Opt-in/mute button, accessible status and persistent dialogue captions","3d/index.html",/id="audio-toggle"[\s\S]*aria-pressed="false"[\s\S]*id="audio-status"[\s\S]*id="dialogue-caption"/],

  // Retired historical inventory only. These IDs are preserved for regression comparisons and assign no work.
  ["AGT-01","Engineering agent system","Repository planning and task orchestration runtime",null,null],
  ["AGT-02","Engineering agent system","Automated repository audit and issue triage agents",null,null],
  ["AGT-03","Engineering agent system","Guarded implementation, review, test and release agents",null,null],

  // Standalone 3D service simulation. These checks prove source contracts, not device certification.
  ["SIM-01","3D Service Simulation","Canonical accessible route with native controls","3d/index.html",/id="scene"[\s\S]*id="service-controls"[\s\S]*id="reduced-motion"/],
  ["SIM-02","3D Service Simulation","Deterministic 46-second service sequence controller","3d/src/sequence-contract.mjs",/SEQUENCE_DURATION = SEQUENCE\.at\(-1\)\[2\][\s\S]*createSequenceController/],
  ["SIM-03","3D Service Simulation","Seven individually timed cable connectors","3d/src/sequence-contract.mjs",/WIRE_CONNECTIONS = Object\.freeze\(Array\.from\(\{ length: 7 \}[\s\S]*duration: 1\.1[\s\S]*const \{ start, duration \} = WIRE_CONNECTIONS\[index\]/],
  ["SIM-04","3D Service Simulation","Robot asset contract verifies 50-joint skinned models","tests/veyrost-3d-assets.test.mjs",/skin\.joints\.length, 50/],
  ["SIM-05","3D Service Simulation","Vehicle asset contract verifies both door hinges","3d/src/scene.js",/door_left_pivot[\s\S]*door_right_pivot/],
  ["SIM-06","3D Service Simulation","Two-bone IK reports reachability and clamps target distance","3d/src/ik.mjs",/rawDistance >= minimumReach && rawDistance <= maximumReach/],
  ["SIM-07","3D Service Simulation","Adaptive quality requires sustained 30-frame performance windows","3d/src/quality.mjs",/windowSize = 30[\s\S]*slowWindows >= 2[\s\S]*fastWindows >= 4/],
  ["SIM-08","3D Service Simulation","EN/RU/TJ service localization restores saved language","3d/src/i18n.mjs",/serviceTranslations = Object\.freeze\(\{ en: EN, ru: RU, tj: TJ \}\)[\s\S]*readServiceLanguage/],
  ["SIM-09","3D Service Simulation","Renderer pauses on hidden page and handles WebGL context recovery","3d/src/main.js",/webglcontextlost[\s\S]*webglcontextrestored[\s\S]*visibilitychange/],
  ["SIM-10","3D Service Simulation","GLB transport has per-request timeouts, streaming byte limits, abort and raw fallback","3d/src/asset-loader.mjs",/(?=[\s\S]*AbortController)(?=[\s\S]*MAX_ASSET_BYTES)(?=[\s\S]*ASSET_LOAD_TIMEOUT_MS)(?=[\s\S]*readBoundedStream)(?=[\s\S]*signal)/],
  ["SIM-11","3D Service Simulation","Read-only CI validates deterministic assets and all 3D tests",".github/workflows/veyrost-3d.yml",/permissions:[\s\S]*contents: read[\s\S]*node --test tests\/veyrost-3d-/],
  ["SIM-12","3D Service Simulation","Playback waits for settled assets and embedded auto-start occurs only once","3d/src/main.js",/summarizeAssetStates[\s\S]*assetsSettled[\s\S]*embedAutoStarted = true[\s\S]*playButton\.disabled = state\.running \|\| !assetsSettled/],
  ["SIM-13","3D Service Simulation","Scene disposal aborts pending asset loads and releases scene resources","3d/src/scene.js",/assetControllers[\s\S]*controller\.abort\(\)[\s\S]*scene\.traverse[\s\S]*scene\.clear\(\)/],
  ["SIM-14","3D Service Simulation","Seventeen localized caption cues and eleven paced speech cues cover the robot operation in EN/RU/TJ","3d/src/robot-dialogue.mjs",/SCRIPT = Object\.freeze\(\[[\s\S]*speak:speak!==false[\s\S]*TEXT = Object\.freeze\(\{[\s\S]*en:[\s\S]*ru:[\s\S]*tj:/],
  ["SIM-15","3D Service Simulation","Technician diagnostic probe follows the rigged or procedural right hand through seven cable checks","3d/src/scene.js",/technician-diagnostic-probe[\s\S]*bones\.hand_r\.add\(probe\)[\s\S]*probe\.visible=Boolean\(activeWire\)[\s\S]*tech\.ikTargets\.push/],
  ["SIM-16","3D Service Simulation","Speaker gaze and listener acknowledgement follow the shared deterministic dialogue timeline","3d/src/scene.js",/getDialogueActionAt\(t\)[\s\S]*headTurn\(speaker,focus\)[\s\S]*headTurn\(listener,listenerTarget\)/],
  // Test/acceptance: source checks that are part of the current CI pipeline.
  ["QA-01","Validation and release","AURA engine syntax validation in CI",".github/workflows/aura-engine-tests.yml",/node --check aura-engine\.mjs/],
  ["QA-02","Validation and release","Standalone AURA lab module syntax validation in CI",".github/workflows/aura-engine-tests.yml",/aura-lab\.html[\s\S]*node --check \/tmp\/aura-lab\.mjs/],
  ["QA-03","Validation and release","Shared site module syntax validation in CI",".github/workflows/aura-engine-tests.yml",/veyrost-site\.mjs/],
  ["QA-04","Validation and release","Combined regression suite covers CommonJS and ES module tests",".github/workflows/site-validation.yml",/node --test tests\/\*\.test\.cjs tests\/\*\.test\.mjs/],
  ["QA-05","Validation and release","Android physical-device camera and gesture test",null,null],
  ["QA-06","Validation and release","Cross-browser, lighting and sustained-performance validation",null,null],

  ["SPA-01","Spatial Lab controls","Manual pause control exposes an accessible pressed state","spatial-pause.mjs",/aria-pressed[\s\S]*addEventListener\("click"/],
  ["SPA-02","Spatial Lab controls","Manual and AURA pause states are coordinated","spatial-pause.mjs",/manualPaused[\s\S]*auraPaused/],
  ["LOC-01","Spatial Lab localization","Spatial Lab restores the saved EN/RU/TJ language preference","spatial-page.mjs",/veyrost-language[\s\S]*document\.documentElement\.dataset\.language/],

  // Same-scene Spatial Lab integration; the optional message bridge remains only for standalone embedding.
  ["SRI-01","Spatial Lab same-scene service integration","Accessible repair dialog exposes progress and captions without a parent iframe","spatial.html",/(?=[\s\S]*id="service-repair-dialog")(?=[\s\S]*aria-modal="true")(?=[\s\S]*id="service-repair-progress")(?=[\s\S]*id="service-repair-dialogue")(?![\s\S]*id="service-repair-frame")/],
  ["SRI-02","Spatial Lab same-scene service integration","Optional standalone bridge validates exact origin, source, token and target","service-bridge.mjs",/event\?\.origin !== expected\.origin[\s\S]*event\?\.source !== expected\.source[\s\S]*data\.token === expected\.token[\s\S]*data\.targetId === expected\.targetId/],
  ["SRI-03","Spatial Lab same-scene service integration","Repair starts only for detached controls, locks manipulation and creates the shared crew","spatial-world.mjs",/(?=[\s\S]*async startProtectedRepair\(\))(?=[\s\S]*_hasDetachedProtectedControl)(?=[\s\S]*maintenanceLock = true)(?=[\s\S]*new SpatialServiceCrew)(?=[\s\S]*createServiceScene\(THREE, loader, notice, options\))/],
  ["SRI-04","Spatial Lab same-scene service integration","Standalone embedded route still inherits language and starts once after assets settle","3d/src/main.js",/readServiceEmbedConfig[\s\S]*assetsSettled[\s\S]*world\.sequence\.play\(\)[\s\S]*embedAutoStarted = true/],
  ["SRI-05","Spatial Lab same-scene service integration","Standalone embedded route still reports readiness, completion and startup/runtime failure","3d/src/main.js",/(?=[\s\S]*SERVICE_BRIDGE_MESSAGES\.READY)(?=[\s\S]*SERVICE_BRIDGE_MESSAGES\.STARTED)(?=[\s\S]*SERVICE_BRIDGE_MESSAGES\.COMPLETE)(?=[\s\S]*SERVICE_BRIDGE_MESSAGES\.FAILED)(?=[\s\S]*state\.completed)/],
  ["SRI-06","Spatial Lab same-scene service integration","Parent restores controls only after the same-scene sequence and repair preflight complete","spatial-world.mjs",/snapshot\.state === SERVICE_CREW_STATES\.COMPLETE[\s\S]*_completeServiceRepair\(\)[\s\S]*repairDetachedControls\(\)[\s\S]*_hasDetachedProtectedControl/],
  ["SRI-07","Spatial Lab same-scene service integration","Timeout, cancel and failure reset the crew while leaving detached controls detached","spatial-world.mjs",/(?=[\s\S]*SERVICE_CREW_LOAD_TIMEOUT_MS)(?=[\s\S]*cancelServiceRepair)(?=[\s\S]*serviceCrew\?\.cancel\(\))(?=[\s\S]*repairCancelled)/],
  ["SRI-08","Spatial Lab same-scene service integration","Repair dialog traps keyboard focus and makes the background inert","spatial-world.mjs",/(?=[\s\S]*event\.key === "Escape")(?=[\s\S]*event\.key === "Tab")(?=[\s\S]*child\.inert = true)(?=[\s\S]*serviceCloseButton\?\.focus\(\))/],
  ["SRI-09","Spatial Lab same-scene service integration","Repair dialogue and stage captions are localized in EN/RU/TJ","spatial-world.mjs",/repairDialogTitle: "RESTORE THE SPATIAL INTERFACE"[\s\S]*repairDialogTitle: "ВОССТАНОВИТЬ ПРОСТРАНСТВЕННЫЙ ИНТЕРФЕЙС"[\s\S]*repairDialogTitle: "ИНТЕРФЕЙСИ ФАЗОИРО БАРҚАРОР КУН"[\s\S]*getDialogueCueAtTime\(snapshot\.time, this\.language\)/],
  ["SRI-10","Spatial Lab same-scene service integration","Same-scene repair overlay respects mobile safe areas and responsive widths","spatial.html",/\.service-repair-dialog\{[\s\S]*env\(safe-area-inset-bottom\)[\s\S]*@media\(max-width:680px\)[\s\S]*#service-repair-progress/],
  ["SRI-11","Spatial Lab same-scene service integration","Spatial Lab captions use the shared localized 17-cue service timeline","spatial-world.mjs",/getDialogueCueAtTime\(snapshot\.time, this\.language\)[\s\S]*cue\.id !== this\.serviceLastCue/]
];

const groups = new Map();
let implemented = 0;
let failed = 0;
for (const [id, group, label, file, pattern] of checks) {
  const record = groups.get(group) ?? { total: 0, implemented: 0, pending: 0, failed: 0 };
  record.total += 1;
  if (file && pattern) {
    const absolute = path.join(root, file);
    if (!fs.existsSync(absolute)) {
      failed += 1;
      record.failed += 1;
      console.error("MISSING FILE", id, file);
    } else if (pattern.test(fs.readFileSync(absolute, "utf8"))) {
      implemented += 1;
      record.implemented += 1;
    } else {
      failed += 1;
      record.failed += 1;
      console.error("MISSING EVIDENCE", id, file, label);
    }
  } else {
    record.pending += 1;
  }
  groups.set(group, record);
}
const total = checks.length;
const pct = value => (100 * value / total).toFixed(2);
const output = {
  methodology: "Equal-weight binary source-evidence checklist. This measures implemented source criteria, not effort, visual quality, or physical-device readiness.",
  implemented,
  pending: total - implemented - failed,
  failed,
  total,
  percentage: Number(pct(implemented)),
  groups: Object.fromEntries([...groups.entries()].map(([name, v]) => [name, {
    ...v, percentage: Number((100 * v.implemented / v.total).toFixed(2))
  }]))
};
console.log(JSON.stringify(output, null, 2));
if (failed > 0) process.exitCode = 1;
