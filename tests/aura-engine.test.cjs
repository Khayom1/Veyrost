"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const apiPromise = import("../aura-engine.mjs");

function hand() {
  return Array.from({ length: 21 }, (_, i) => ({ x: 0.3 + i * 0.001, y: 0.5 }));
}
function setFinger(points, tip, pip, extended) {
  points[pip] = { x: 0.5, y: 0.6 };
  points[tip] = { x: 0.5, y: extended ? 0.25 : 0.72 };
}

test("distance2d measures normalized landmark distance", async () => {
  const { distance2d } = await apiPromise;
  assert.equal(distance2d({x:0,y:0},{x:3,y:4}),5);
  assert.equal(distance2d(null,{x:0,y:0}),Infinity);
});

test("pinch is classified before other finger poses", async () => {
  const { classifyHand } = await apiPromise;
  const points=hand();
  points[8]={x:0.52,y:0.25}; points[4]={x:0.51,y:0.25};
  setFinger(points,8,6,true);
  assert.equal(classifyHand(points),"pinch");
});

test("four extended fingers classify as an open palm", async () => {
  const { classifyHand } = await apiPromise;
  const points=hand();
  setFinger(points,8,6,true); setFinger(points,12,10,true);
  setFinger(points,16,14,true); setFinger(points,20,18,true);
  points[4]={x:0.1,y:0.1};
  assert.equal(classifyHand(points),"open_palm");
});

test("index and middle only classify as scroll", async () => {
  const { classifyHand } = await apiPromise;
  const points=hand();
  setFinger(points,8,6,true); setFinger(points,12,10,true);
  setFinger(points,16,14,false); setFinger(points,20,18,false);
  points[4]={x:0.1,y:0.1};
  assert.equal(classifyHand(points),"scroll");
});

test("closed fingers classify as fist", async () => {
  const { classifyHand } = await apiPromise;
  const points=hand();
  setFinger(points,8,6,false); setFinger(points,12,10,false);
  setFinger(points,16,14,false); setFinger(points,20,18,false);
  points[4]={x:0.1,y:0.1};
  assert.equal(classifyHand(points),"fist");
});

test("one extended index classifies as cursor movement", async () => {
  const { classifyHand } = await apiPromise;
  const points=hand();
  setFinger(points,8,6,true); setFinger(points,12,10,false);
  setFinger(points,16,14,false); setFinger(points,20,18,false);
  points[4]={x:0.1,y:0.1};
  assert.equal(classifyHand(points),"move");
});

test("invalid landmark arrays safely return none", async () => {
  const { classifyHand } = await apiPromise;
  assert.equal(classifyHand([]),"none");
  assert.equal(classifyHand(undefined),"none");
});

test("viewport mapping mirrors the selfie camera and clamps coordinates", async () => {
  const { mapHandToViewport } = await apiPromise;
  assert.deepEqual(mapHandToViewport({x:0.2,y:0.3},200,100),{x:160,y:30});
  assert.deepEqual(mapHandToViewport({x:2,y:-1},200,100),{x:0,y:0});
});

test("pinch emits start and end events for draggable spatial objects", async () => {
  const { AuraController } = await apiPromise;
  const events = [];
  const controller = new AuraController({
    video: {},
    cursor: { style: {} },
    windowRef: { innerWidth: 200, innerHeight: 100, scrollBy() {} },
    documentRef: { elementFromPoint: () => null, dispatchEvent() {} },
    navigatorRef: {},
    onGesture: (name, detail) => events.push({ name, detail })
  });
  controller.active = true;
  const pinched = hand();
  pinched[8] = { x: 0.52, y: 0.25 };
  pinched[4] = { x: 0.51, y: 0.25 };
  setFinger(pinched, 8, 6, true);
  controller._consume({ landmarks: [pinched] });
  controller._consume({ landmarks: [pinched] });

  const pointing = hand();
  setFinger(pointing, 8, 6, true);
  setFinger(pointing, 12, 10, false);
  setFinger(pointing, 16, 14, false);
  setFinger(pointing, 20, 18, false);
  pointing[4] = { x: 0.1, y: 0.1 };
  controller._consume({ landmarks: [pointing] });
  controller._consume({ landmarks: [pointing] });

  assert.ok(events.some(event => event.name === "pinch-start"));
  assert.ok(events.some(event => event.name === "pinch-end"));
});

test("losing the hand releases an active pinch", async () => {
  const { AuraController } = await apiPromise;
  const events = [];
  const controller = new AuraController({
    video: {},
    cursor: { style: {} },
    windowRef: { innerWidth: 200, innerHeight: 100, scrollBy() {} },
    documentRef: { elementFromPoint: () => null, dispatchEvent() {} },
    navigatorRef: {},
    onGesture: name => events.push(name)
  });
  controller.active = true;
  const pinched = hand();
  pinched[8] = { x: 0.52, y: 0.25 };
  pinched[4] = { x: 0.51, y: 0.25 };
  setFinger(pinched, 8, 6, true);
  controller._consume({ landmarks: [pinched] });
  controller._consume({ landmarks: [pinched] });
  controller._consume({ landmarks: [] });
  assert.ok(events.includes("pinch-cancel"));
  assert.ok(events.includes("hand-lost"));
  assert.equal(controller.lastGesture, "none");
  assert.equal(controller.cursor.style.visibility, "hidden");
});


test("pinch recognition scales with hand size and uses a wider release threshold", async () => {
  const { classifyHand } = await apiPromise;
  const points = hand();
  points[0] = {x:0.5,y:0.9};
  points[9] = {x:0.5,y:0.5};
  points[4] = {x:0.5,y:0.34};
  points[8] = {x:0.5,y:0.38};
  assert.equal(classifyHand(points), "pinch");
  points[4] = {x:0.5,y:0.24};
  points[8] = {x:0.5,y:0.38};
  assert.equal(classifyHand(points, undefined, "pinch"), "pinch");
  points[4] = {x:0.5,y:0.18};
  assert.equal(classifyHand(points), "move");
});

test("pinch must be stable for two frames before a click begins", async () => {
  const { AuraController } = await apiPromise;
  const events = [];
  const controller = new AuraController({
    video: {}, cursor: {style:{}},
    windowRef: {innerWidth:200,innerHeight:100,scrollBy(){}},
    documentRef: {elementFromPoint:()=>null,dispatchEvent(){}},
    navigatorRef: {}, onGesture:name=>events.push(name)
  });
  controller.active = true;
  const pinched = hand();
  pinched[8]={x:0.52,y:0.25}; pinched[4]={x:0.51,y:0.25};
  controller._consume({landmarks:[pinched]});
  assert.equal(events.includes("pinch-start"),false);
  controller._consume({landmarks:[pinched]});
  assert.equal(events.includes("pinch-start"),true);
});


test("malformed or non-finite landmarks cannot produce a gesture or emergency pause", async () => {
  const { classifyHand, AuraController } = await apiPromise;
  const malformed = Array.from({ length: 21 }, () => ({}));
  const nonFinite = hand();
  nonFinite[8] = { x: 0.5, y: Number.NaN };
  assert.equal(classifyHand(malformed), "none");
  assert.equal(classifyHand(nonFinite), "none");

  const cursor = { style: {} };
  const controller = new AuraController({
    video: {},
    cursor,
    windowRef: { innerWidth: 200, innerHeight: 100, scrollBy() {} },
    documentRef: { dispatchEvent() {} },
    navigatorRef: {}
  });
  let activations = 0;
  controller.active = true;
  controller._activateAt = () => { activations += 1; };
  controller._consume({ landmarks: [nonFinite] });
  assert.equal(activations, 0);
  assert.equal(controller.paused, false);
  assert.equal(cursor.style.visibility, "hidden");
  assert.equal(controller.lastGesture, "none");
});

test("pinch stability requires consecutive frames and resets after hand loss", async () => {
  const { AuraController } = await apiPromise;
  const events = [];
  const controller = new AuraController({
    video: {},
    cursor: { style: {} },
    windowRef: { innerWidth: 200, innerHeight: 100, scrollBy() {} },
    documentRef: { dispatchEvent() {} },
    navigatorRef: {},
    onGesture: (name) => events.push(name)
  });
  let activations = 0;
  controller._activateAt = () => { activations += 1; };
  controller.active = true;
  const pinched = hand();
  pinched[8] = { x: 0.52, y: 0.25 };
  pinched[4] = { x: 0.51, y: 0.25 };

  controller._consume({ landmarks: [pinched] });
  assert.equal(controller.gestureCandidateFrames, 1);
  controller._consume({ landmarks: [] });
  assert.equal(controller.gestureCandidate, "none");
  assert.equal(controller.gestureCandidateFrames, 0);

  controller._consume({ landmarks: [pinched] });
  assert.equal(activations, 0);
  assert.equal(events.includes("pinch-start"), false);
  controller._consume({ landmarks: [pinched] });
  assert.equal(activations, 1);
  assert.equal(events.includes("pinch-start"), true);
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function createAuraLifecycleHarness(getUserMedia) {
  const createEventTarget = () => {
    const listeners = new Map();
    return {
      listeners,
      addEventListener(name, callback) {
        const callbacks = listeners.get(name) ?? new Set();
        callbacks.add(callback);
        listeners.set(name, callbacks);
      },
      removeEventListener(name, callback) {
        listeners.get(name)?.delete(callback);
      },
      dispatch(name) {
        for (const callback of [...(listeners.get(name) ?? [])]) callback();
      }
    };
  };
  const documentRef = Object.assign(createEventTarget(), { hidden: false });
  const windowRef = Object.assign(createEventTarget(), {
    isSecureContext: true,
    location: { hostname: "veyrost.is-a.dev" },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {}
  });
  const track = Object.assign(createEventTarget(), {
    stopped: false,
    readyState: "live",
    stop() {
      this.stopped = true;
      this.readyState = "ended";
    }
  });
  const stream = { getTracks: () => [track] };
  const video = {
    muted: false,
    playsInline: false,
    srcObject: null,
    async play() {},
    pause() {}
  };
  const cursor = { style: {} };
  const navigatorRef = {
    mediaDevices: {
      getUserMedia: getUserMedia ?? (async () => stream)
    }
  };
  return { documentRef, windowRef, navigatorRef, video, cursor, stream, track };
}

test("AURA releases a late camera stream when the page becomes hidden during permission", async () => {
  const permission = deferred();
  const harness = createAuraLifecycleHarness(() => permission.promise);
  const controller = new (await apiPromise).AuraController({
    video: harness.video,
    cursor: harness.cursor,
    windowRef: harness.windowRef,
    documentRef: harness.documentRef,
    navigatorRef: harness.navigatorRef
  });

  const starting = controller.start();
  assert.equal(controller.starting, true);
  assert.equal(harness.documentRef.listeners.get("visibilitychange").size, 1);
  harness.documentRef.hidden = true;
  harness.documentRef.dispatch("visibilitychange");
  permission.resolve(harness.stream);

  assert.equal(await starting, false);
  assert.equal(harness.track.stopped, true);
  assert.equal(controller.stream, null);
  assert.equal(controller.active, false);
  assert.equal(controller.starting, false);
  assert.equal(harness.windowRef.listeners.get("pagehide").size, 0);
});

test("AURA closes a late hand tracker when pagehide occurs during model loading", async () => {
  const model = deferred();
  const loading = deferred();
  const harness = createAuraLifecycleHarness();
  const { AuraController } = await apiPromise;
  const controller = new AuraController({
    video: harness.video,
    cursor: harness.cursor,
    windowRef: harness.windowRef,
    documentRef: harness.documentRef,
    navigatorRef: harness.navigatorRef
  });
  controller._createLandmarker = () => {
    loading.resolve();
    return model.promise;
  };

  const starting = controller.start();
  await loading.promise;
  assert.equal(controller.stream, harness.stream);
  harness.windowRef.dispatch("pagehide");
  const landmarker = { closed: false, close() { this.closed = true; } };
  model.resolve(landmarker);

  assert.equal(await starting, false);
  assert.equal(harness.track.stopped, true);
  assert.equal(landmarker.closed, true);
  assert.equal(controller.landmarker, null);
  assert.equal(controller.active, false);
});

test("AURA prevents concurrent camera startup and still stops a successful session cleanly", async () => {
  const permission = deferred();
  let requests = 0;
  const harness = createAuraLifecycleHarness(() => {
    requests += 1;
    return permission.promise;
  });
  const { AuraController } = await apiPromise;
  const controller = new AuraController({
    video: harness.video,
    cursor: harness.cursor,
    windowRef: harness.windowRef,
    documentRef: harness.documentRef,
    navigatorRef: harness.navigatorRef
  });
  const landmarker = { closed: false, close() { this.closed = true; } };
  controller._createLandmarker = async () => landmarker;

  const first = controller.start();
  assert.equal(await controller.start(), false);
  assert.equal(requests, 1);
  permission.resolve(harness.stream);
  assert.equal(await first, true);
  assert.equal(controller.active, true);
  await controller.stop();

  assert.equal(harness.track.stopped, true);
  assert.equal(landmarker.closed, true);
  assert.equal(controller.active, false);
  assert.equal(harness.documentRef.listeners.get("visibilitychange").size, 0);
  assert.equal(harness.windowRef.listeners.get("pagehide").size, 0);
});

test("stopping AURA during an active pinch cancels the drag exactly once", async () => {
  const { AuraController } = await apiPromise;
  const events = [];
  const controller = new AuraController({
    video: { pause() {}, srcObject: null },
    cursor: { style: {} },
    windowRef: { removeEventListener() {}, cancelAnimationFrame() {} },
    documentRef: null,
    navigatorRef: {},
    onGesture: (name, detail) => events.push({ name, detail })
  });
  controller.active = true;
  controller.lastGesture = "pinch";
  controller.lastPosition = { x: 37, y: 52 };

  await controller.stop({ notify: false });
  await controller.stop({ notify: false });

  assert.deepEqual(events, [{ name: "pinch-cancel", detail: { x: 37, y: 52 } }]);
  assert.equal(controller.lastGesture, "none");
});

test("emergency pause blocks pinch starts and drag callbacks until open-palm resume", async () => {
  const { AuraController } = await apiPromise;
  const events = [];
  let cursorMoves = 0;
  let activations = 0;
  const controller = new AuraController({
    video: {},
    cursor: { style: {} },
    windowRef: { innerWidth: 200, innerHeight: 100, scrollBy() {} },
    documentRef: null,
    navigatorRef: {},
    onGesture: name => events.push(name),
    onCursorMove: () => { cursorMoves += 1; }
  });
  controller.active = true;
  controller.paused = true;
  controller._activateAt = () => { activations += 1; };

  const pinched = hand();
  pinched[4] = { x: 0.51, y: 0.25 };
  setFinger(pinched, 8, 6, true);
  controller._consume({ landmarks: [pinched] });
  controller._consume({ landmarks: [pinched] });

  assert.equal(events.includes("pinch-start"), false);
  assert.equal(cursorMoves, 0);
  assert.equal(activations, 0);
  assert.equal(controller.paused, true);

  const openPalm = hand();
  setFinger(openPalm, 8, 6, true);
  setFinger(openPalm, 12, 10, true);
  setFinger(openPalm, 16, 14, true);
  setFinger(openPalm, 20, 18, true);
  openPalm[4] = { x: 0.1, y: 0.1 };
  controller._consume({ landmarks: [openPalm] });

  assert.equal(controller.paused, false);
  assert.ok(events.includes("resume"));
  assert.equal(events.includes("pinch-start"), false);
  assert.equal(cursorMoves, 0);

  controller._consume({ landmarks: [openPalm] });
  assert.equal(cursorMoves, 1);
});

test("AURA releases its camera and tracker when the media track ends", async () => {
  const harness = createAuraLifecycleHarness();
  const { AuraController } = await apiPromise;
  const controller = new AuraController({
    video: harness.video,
    cursor: harness.cursor,
    windowRef: harness.windowRef,
    documentRef: harness.documentRef,
    navigatorRef: harness.navigatorRef
  });
  const landmarker = { closed: false, close() { this.closed = true; } };
  controller._createLandmarker = async () => landmarker;

  assert.equal(await controller.start(), true);
  assert.equal(harness.track.listeners.get("ended").size, 1);
  harness.track.readyState = "ended";
  harness.track.dispatch("ended");

  assert.equal(controller.active, false);
  assert.equal(controller.stream, null);
  assert.equal(controller.landmarker, null);
  assert.equal(landmarker.closed, true);
  assert.equal(harness.track.stopped, true);
  assert.equal(harness.track.listeners.get("ended").size, 0);
  assert.equal(harness.video.srcObject, null);
});

test("AURA closes a late tracker when its media track ends during initialization", async () => {
  const model = deferred();
  const loading = deferred();
  const harness = createAuraLifecycleHarness();
  const { AuraController } = await apiPromise;
  const controller = new AuraController({
    video: harness.video,
    cursor: harness.cursor,
    windowRef: harness.windowRef,
    documentRef: harness.documentRef,
    navigatorRef: harness.navigatorRef
  });
  controller._createLandmarker = () => {
    loading.resolve();
    return model.promise;
  };

  const starting = controller.start();
  await loading.promise;
  harness.track.readyState = "ended";
  harness.track.dispatch("ended");
  const landmarker = { closed: false, close() { this.closed = true; } };
  model.resolve(landmarker);

  assert.equal(await starting, false);
  assert.equal(harness.track.stopped, true);
  assert.equal(harness.track.listeners.get("ended").size, 0);
  assert.equal(landmarker.closed, true);
  assert.equal(controller.active, false);
  assert.equal(controller.stream, null);
});

test("AURA engine workflow validates direct pushes to main", () => {
  const workflow = fs.readFileSync(".github/workflows/aura-engine-tests.yml", "utf8");
  const pushStart = workflow.indexOf("  push:");
  const pullStart = workflow.indexOf("  pull_request:", pushStart);
  const pushBlock = pushStart >= 0 && pullStart > pushStart
    ? workflow.slice(pushStart, pullStart)
    : "";
  const pushEntries = pushBlock.split("\n").map(line => line.trim());

  assert.ok(pushEntries.includes("- main"));
  assert.ok(pushEntries.includes("- 'feat/*'"));
  assert.ok(workflow.slice(pullStart).split("\n").map(line => line.trim()).includes("- main"));
});
