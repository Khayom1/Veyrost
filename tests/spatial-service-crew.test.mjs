import test from "node:test";
import assert from "node:assert/strict";
import {
  SERVICE_CREW_STATES,
  SpatialServiceCrew,
  areServiceAssetsSettled,
  getServiceSceneScale
} from "../spatial-service-crew.mjs";

function makeParentScene() {
  return {
    children: [],
    add(child) {
      if (!this.children.includes(child)) this.children.push(child);
      child.parent = this;
    },
    remove(child) {
      this.children = this.children.filter(item => item !== child);
      child.parent = null;
    }
  };
}

function makeRuntime(assets = { vehicle: "loading", technician: "loading", assistant: "loading" }) {
  const calls = { play: 0, pause: 0, resume: 0, reset: 0, update: [], reducedMotion: [], quality: [], disposed: 0 };
  const state = {
    assets: { ...assets },
    warnings: [],
    stage: "VEHICLE_APPROACH",
    time: 0,
    duration: 46,
    progress: 0,
    completed: false,
    running: false
  };
  const scene = {
    visible: false,
    scale: { value: 1, setScalar(value) { this.value = value; } },
    position: { values: [0, 0, 0], set(x, y, z) { this.values = [x, y, z]; } }
  };
  const sequence = {
    play() { calls.play += 1; state.running = true; },
    pause() { calls.pause += 1; state.running = false; },
    resume() { calls.resume += 1; state.running = true; },
    reset() {
      calls.reset += 1;
      state.time = 0;
      state.progress = 0;
      state.completed = false;
      state.running = false;
      state.stage = "VEHICLE_APPROACH";
    }
  };
  return {
    calls,
    state,
    scene,
    sequence,
    runtime: {
      scene,
      sequence,
      update(delta) {
        calls.update.push(delta);
        if (!state.running) return;
        state.time = Math.min(state.duration, state.time + delta);
        state.progress = state.time / state.duration;
        if (state.time >= 0.2) {
          state.completed = true;
          state.running = false;
        }
      },
      getSnapshot() {
        return { ...state, assets: { ...state.assets }, warnings: [...state.warnings] };
      },
      setReducedMotion(value) { calls.reducedMotion.push(value); },
      setQuality(value) { calls.quality.push(value); },
      dispose() { calls.disposed += 1; }
    }
  };
}

test("asset readiness requires all three real assets or explicit procedural fallbacks", () => {
  assert.equal(areServiceAssetsSettled({ vehicle: "loaded", technician: "fallback", assistant: "loaded" }), true);
  assert.equal(areServiceAssetsSettled({ vehicle: "loaded", technician: "loading", assistant: "fallback" }), false);
  assert.equal(areServiceAssetsSettled({ vehicle: "loaded", technician: "loaded" }), false);
  assert.equal(areServiceAssetsSettled(null), false);
});

test("scene scale remains bounded for portrait, tablet and desktop viewports", () => {
  assert.equal(getServiceSceneScale(390, 844), 0.3);
  assert.ok(getServiceSceneScale(820, 1180) >= 0.3);
  assert.ok(getServiceSceneScale(1440, 900) <= 0.68);
  assert.equal(getServiceSceneScale(2560, 900), 0.68);
});

test("crew waits for all asset states before starting its deterministic sequence", () => {
  const parent = makeParentScene();
  const fake = makeRuntime();
  const statuses = [];
  const crew = new SpatialServiceCrew({
    parentScene: parent,
    createScene: () => fake.runtime,
    onStatus: state => statuses.push(state)
  });

  assert.equal(crew.start(), true);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.LOADING);
  assert.equal(fake.scene.visible, true);
  assert.equal(parent.children.length, 1);
  crew.update(0.1);
  assert.equal(fake.calls.play, 0);

  fake.state.assets = { vehicle: "loaded", technician: "fallback", assistant: "loaded" };
  crew.update(0.1);
  assert.equal(fake.calls.play, 1);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.RUNNING);
  assert.deepEqual(statuses, [SERVICE_CREW_STATES.LOADING, SERVICE_CREW_STATES.RUNNING]);
});

test("pause requested during asset loading is applied before the sequence can advance", () => {
  const parent = makeParentScene();
  const fake = makeRuntime();
  const crew = new SpatialServiceCrew({ parentScene: parent, createScene: () => fake.runtime });

  crew.start();
  assert.equal(crew.pause(), true);
  fake.state.assets = { vehicle: "loaded", technician: "loaded", assistant: "fallback" };
  crew.update(0.1);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.PAUSED);
  assert.equal(fake.calls.play, 1);
  assert.equal(fake.calls.pause, 1);
  crew.update(0.1);
  assert.equal(fake.calls.update.length, 0);

  assert.equal(crew.resume(), true);
  crew.update(0.1);
  assert.deepEqual(fake.calls.update, [0.1]);
});

test("running sequence pauses and resumes without losing its progress", () => {
  const parent = makeParentScene();
  const fake = makeRuntime({ vehicle: "loaded", technician: "loaded", assistant: "loaded" });
  const crew = new SpatialServiceCrew({ parentScene: parent, createScene: () => fake.runtime });

  crew.start();
  crew.update(0.1);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.RUNNING);
  assert.equal(crew.pause(), true);
  const pausedTime = crew.snapshot().time;
  crew.update(0.1);
  assert.equal(crew.snapshot().time, pausedTime);
  assert.equal(crew.resume(), true);
  crew.update(0.1);
  assert.ok(crew.snapshot().time > pausedTime);
});

test("completion is emitted once and carries the completed 46-second scene snapshot", () => {
  const parent = makeParentScene();
  const fake = makeRuntime({ vehicle: "loaded", technician: "loaded", assistant: "loaded" });
  const completed = [];
  const crew = new SpatialServiceCrew({
    parentScene: parent,
    createScene: () => fake.runtime,
    onComplete: snapshot => completed.push(snapshot)
  });

  crew.start();
  crew.update(0.1);
  crew.update(0.1);
  crew.update(0.1);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.COMPLETE);
  assert.equal(crew.snapshot().completed, true);
  assert.equal(completed.length, 1);
  assert.equal(completed[0].duration, 46);
});

test("cancel resets and hides the crew without repairing any parent control", () => {
  const parent = makeParentScene();
  const fake = makeRuntime({ vehicle: "loaded", technician: "loaded", assistant: "loaded" });
  const crew = new SpatialServiceCrew({ parentScene: parent, createScene: () => fake.runtime });

  crew.start();
  assert.equal(crew.cancel(), true);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.IDLE);
  assert.equal(fake.scene.visible, false);
  assert.equal(fake.calls.reset, 2);
  assert.equal(parent.children.length, 1);
});

test("resize, reduced-motion and quality settings reach the existing scene runtime", () => {
  const parent = makeParentScene();
  const fake = makeRuntime();
  const crew = new SpatialServiceCrew({ parentScene: parent, createScene: () => fake.runtime });
  crew.prepare();

  const scale = crew.resize(1440, 900);
  assert.equal(fake.scene.scale.value, scale);
  assert.deepEqual(fake.scene.position.values, [0, -0.55, -2.2]);
  assert.equal(crew.setReducedMotion(true), true);
  assert.equal(crew.setQuality("low"), true);
  assert.deepEqual(fake.calls.reducedMotion, [false, true]);
  assert.deepEqual(fake.calls.quality, ["low"]);
});

test("factory failures enter a recoverable failed state and notify the owner", () => {
  const parent = makeParentScene();
  const errors = [];
  const crew = new SpatialServiceCrew({
    parentScene: parent,
    createScene: () => ({ scene: {}, sequence: {} }),
    onError: error => errors.push(error)
  });

  assert.equal(crew.start(), false);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.FAILED);
  assert.equal(errors.length, 1);
  assert.match(crew.snapshot().error, /incomplete service runtime/);
});

test("dispose removes the nested scene, releases its runtime and is idempotent", () => {
  const parent = makeParentScene();
  const fake = makeRuntime();
  const crew = new SpatialServiceCrew({ parentScene: parent, createScene: () => fake.runtime });
  crew.prepare();

  assert.equal(crew.dispose(), true);
  assert.equal(crew.snapshot().state, SERVICE_CREW_STATES.DISPOSED);
  assert.equal(parent.children.length, 0);
  assert.equal(fake.calls.disposed, 1);
  assert.equal(crew.dispose(), false);
});
