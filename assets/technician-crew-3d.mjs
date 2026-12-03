import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const ASSET_BASE = new URL("../3d/assets/", import.meta.url);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function loadModel(loader, name) {
  return loader.loadAsync(new URL(name, ASSET_BASE).href);
}

function prepareModel(gltf, target, dimension) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);
  const sourceDimension = dimension === "width" ? size.x : size.y;
  if (!Number.isFinite(sourceDimension) || sourceDimension <= 0) {
    throw new Error("Invalid technician model dimensions.");
  }
  const scale = target / sourceDimension;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = false;
    object.receiveShadow = false;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    object.material = materials.map((material) => {
      const clone = material.clone();
      clone.transparent = true;
      clone.opacity = 1;
      clone.depthWrite = true;
      return clone;
    });
    if (!Array.isArray(object.material)) object.material = object.material[0];
  });
  return root;
}

function createShadow(scene, width, depth, opacity) {
  const material = new THREE.MeshBasicMaterial({
    color: 0x020711,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28), material);
  shadow.scale.set(width, depth, 1);
  shadow.position.z = -3;
  scene.add(shadow);
  return shadow;
}

function setOpacity(root, value) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) material.opacity = value;
  });
}

function makeActor(gltf, proxy, targetHeight, scene, z) {
  const anchor = new THREE.Group();
  const model = prepareModel(gltf, targetHeight, "height");
  anchor.add(model);
  scene.add(anchor);
  const bones = {};
  model.traverse((object) => {
    if (object.isBone) bones[object.name.toLowerCase()] = object;
  });
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map();
  for (const clip of gltf.animations || []) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    actions.set(clip.name.toLowerCase(), action);
  }
  const shadow = createShadow(scene, targetHeight * 0.27, targetHeight * 0.045, 0.2);
  const actor = { proxy, anchor, model, mixer, actions, current: "", bones, shadow, z, targetHeight };
  const idle = actions.get("idle");
  if (idle) {
    idle.play();
    actor.current = "idle";
  }
  return actor;
}

function makeVehicle(gltf, proxy, scene) {
  const anchor = new THREE.Group();
  const model = prepareModel(gltf, 220, "width");
  anchor.add(model);
  scene.add(anchor);
  const leftDoor = model.getObjectByName("door_left_pivot") || model.getObjectByName("Door_Left_Pivot");
  const rightDoor = model.getObjectByName("door_right_pivot") || model.getObjectByName("Door_Right_Pivot");
  if (!leftDoor || !rightDoor) throw new Error("Service vehicle door rig is incomplete.");
  return {
    proxy, anchor, model, leftDoor, rightDoor,
    shadow: createShadow(scene, 88, 10, 0.16),
    targetWidth: 220,
    leftDoorBase: leftDoor.rotation.y,
    rightDoorBase: rightDoor.rotation.y
  };
}

function actionFor(proxy) {
  const classes = proxy.classList;
  if (classes.contains("is-boarding")) return "board";
  if (classes.contains("is-walking")) return "walk";
  if (["is-grabbing", "is-carrying", "is-setting-down", "is-wiring", "is-wire-reach", "is-working"].some((name) => classes.contains(name))) return "repair";
  return "idle";
}

function syncAction(actor) {
  const nextName = actionFor(actor.proxy);
  if (nextName === actor.current) return;
  const next = actor.actions.get(nextName) || actor.actions.get("idle");
  if (!next) return;
  const previous = actor.actions.get(actor.current);
  if (previous && previous !== next) previous.fadeOut(0.16);
  next.reset().fadeIn(0.16).play();
  actor.current = nextName;
}

export async function mountTechnicianCrew3D({ overlay, vehicle, robots }) {
  if (!overlay || !vehicle || !Array.isArray(robots) || robots.length !== 2) {
    throw new TypeError("The existing VEYROST service proxies are required.");
  }

  const canvas = document.createElement("canvas");
  canvas.className = "veyrost-crew-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
    premultipliedAlpha: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1 : 1.25));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, window.innerWidth, window.innerHeight, 0, 0.1, 1000);
  camera.position.set(window.innerWidth / 2, window.innerHeight / 2, 500);
  camera.lookAt(window.innerWidth / 2, window.innerHeight / 2, 0);
  scene.add(new THREE.HemisphereLight(0xe7f4ff, 0x182235, 2.25));
  const key = new THREE.DirectionalLight(0xffe5c8, 2.8);
  key.position.set(-window.innerWidth * 0.3, window.innerHeight * 0.9, 260);
  scene.add(key);
  const rim = new THREE.PointLight(0x64e8f1, 115, 420);
  rim.position.set(window.innerWidth * 0.72, window.innerHeight * 0.62, 180);
  scene.add(rim);

  overlay.insertBefore(canvas, overlay.firstChild);
  let vehicleActor;
  let actors = [];
  let frame = 0;
  let disposed = false;
  let lastFrame = 0;
  let lastPaint = 0;
  let width = window.innerWidth;
  let height = window.innerHeight;

  const resize = () => {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    renderer.setSize(width, height, false);
    camera.left = 0;
    camera.right = width;
    camera.top = height;
    camera.bottom = 0;
    camera.updateProjectionMatrix();
    camera.position.set(width / 2, height / 2, 500);
    camera.lookAt(width / 2, height / 2, 0);
    key.position.set(-width * 0.3, height * 0.9, 260);
    rim.position.set(width * 0.72, height * 0.62, 180);
  };

  try {
    resize();
    const loader = new GLTFLoader();
    const [vehicleGltf, techGltf, assistantGltf] = await Promise.all([
      loadModel(loader, "service-vehicle.glb"),
      loadModel(loader, "robot-technician.glb"),
      loadModel(loader, "robot-assistant.glb")
    ]);
    if (disposed) throw new Error("Technician renderer was cancelled.");

    vehicleActor = makeVehicle(vehicleGltf, vehicle, scene);
    const firstRect = robots[0].getBoundingClientRect();
    const secondRect = robots[1].getBoundingClientRect();
    actors = [
      makeActor(techGltf, robots[0], Math.max(48, firstRect.height || 82), scene, 4),
      makeActor(assistantGltf, robots[1], Math.max(48, secondRect.height || 82), scene, 5)
    ];
    overlay.classList.add("veyrost-3d-ready");

    const syncAnchor = (proxy, anchor, shadow, z, baseDimension, isVehicle = false) => {
      const rect = proxy.getBoundingClientRect();
      const opacity = clamp(Number.parseFloat(getComputedStyle(proxy).opacity) || 0, 0, 1);
      anchor.visible = opacity > 0.015 && rect.width > 0 && rect.height > 0;
      if (!anchor.visible) return opacity;
      anchor.position.set(rect.left + rect.width / 2, height - rect.bottom, z);
      const renderedDimension = isVehicle ? rect.width : rect.height;
      anchor.scale.setScalar(clamp(renderedDimension / baseDimension, 0.25, 1.4));
      shadow.position.set(rect.left + rect.width / 2, height - rect.bottom + 2, z - 4);
      shadow.visible = true;
      shadow.material.opacity = (isVehicle ? 0.14 : 0.2) * opacity;
      setOpacity(anchor, opacity);
      return opacity;
    };

    const render = (timestamp) => {
      if (disposed) return;
      frame = window.requestAnimationFrame(render);
      const dt = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 0;
      lastFrame = timestamp;
      if (document.hidden || timestamp - lastPaint < 1000 / 40) return;
      lastPaint = timestamp;

      syncAnchor(vehicleActor.proxy, vehicleActor.anchor, vehicleActor.shadow, -2, vehicleActor.targetWidth, true);
      const doorsOpen = vehicleActor.proxy.classList.contains("is-door-open");
      const doorTarget = doorsOpen ? 0.92 : 0;
      vehicleActor.leftDoor.rotation.y += (vehicleActor.leftDoorBase + doorTarget - vehicleActor.leftDoor.rotation.y) * Math.min(1, dt * 7);
      vehicleActor.rightDoor.rotation.y += (vehicleActor.rightDoorBase - doorTarget - vehicleActor.rightDoor.rotation.y) * Math.min(1, dt * 7);

      for (const actor of actors) {
        syncAnchor(actor.proxy, actor.anchor, actor.shadow, actor.z, actor.targetHeight);
        syncAction(actor);
        actor.mixer.update(dt);
        const reachClass = Array.from(actor.proxy.classList).find((name) => /^wire-reach-[0-6]$/.test(name));
        if (reachClass) {
          const index = Number(reachClass.slice(-1));
          const forearm = actor.bones.forearm_r;
          const hand = actor.bones.hand_r;
          if (forearm) forearm.rotation.x += Math.sin(timestamp / 85 + index * 0.7) * 0.12;
          if (hand) hand.rotation.z += Math.cos(timestamp / 95 + index) * 0.08;
        }
      }
      renderer.render(scene, camera);
    };

    window.addEventListener("resize", resize, { passive: true });
    frame = window.requestAnimationFrame(render);
    return {
      destroy() {
        if (disposed) return;
        disposed = true;
        window.cancelAnimationFrame(frame);
        window.removeEventListener("resize", resize);
        overlay.classList.remove("veyrost-3d-ready");
        for (const actor of actors) {
          actor.mixer.stopAllAction();
          actor.anchor.traverse((object) => {
            if (object.geometry) object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) material?.dispose?.();
          });
        }
        if (vehicleActor) vehicleActor.anchor.traverse((object) => {
          if (object.geometry) object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) material?.dispose?.();
        });
        scene.traverse((object) => {
          if (object.geometry) object.geometry.dispose();
          if (object.material?.dispose) object.material.dispose();
        });
        renderer.dispose();
        canvas.remove();
      }
    };
  } catch (error) {
    disposed = true;
    renderer.dispose();
    canvas.remove();
    throw error;
  }
}
