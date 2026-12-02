"use strict";
import test from "node:test";
import assert from "node:assert/strict";
async function loadDepthWorld() { return (await import("../spatial-depth-physics.mjs")).DepthPhysicsWorld; }

test("depth solver resolves overlapping panels along Z", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0 });
  const a = world.add({ id: "a", x: 0, y: 0, z: 0, width: 4, height: 3, depth: 0.4, mass: 1 });
  const b = world.add({ id: "b", x: 0, y: 0, z: 0.1, width: 4, height: 3, depth: 0.4, mass: 1 });
  assert.equal(world.step(1 / 60), 1);
  assert.ok(Math.abs(a.z - b.z) >= 0.399);
});

test("depth-only contact requires X/Y projected overlap", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld();
  world.add({ id: "a", x: 0, y: 0, z: 0, width: 2, height: 2, depth: 0.4 });
  world.add({ id: "b", x: 3, y: 0, z: 0.1, width: 2, height: 2, depth: 0.4 });
  assert.equal(world.step(1 / 60), 0);
});

test("anchored body transfers the depth impulse to the movable body", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0 });
  const anchor = world.add({ id: "anchor", x: 0, y: 0, z: 0, width: 2, height: 2, depth: 0.5, anchored: true });
  const moving = world.add({ id: "moving", x: 0, y: 0, z: 0.1, width: 2, height: 2, depth: 0.5, velocityZ: -1 });
  world.step(1 / 60);
  assert.equal(anchor.z, 0);
  assert.ok(moving.z > 0.1);
  assert.ok(moving.velocityZ >= 0);
});

test("mass ratio controls positional correction", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0 });
  const light = world.add({ id: "light", x: 0, y: 0, z: 0, width: 2, height: 2, depth: 0.5, mass: 1 });
  const heavy = world.add({ id: "heavy", x: 0, y: 0, z: 0.1, width: 2, height: 2, depth: 0.5, mass: 10 });
  world.step(1 / 60);
  assert.ok(Math.abs(light.z - 0) > Math.abs(heavy.z - 0.1) * 5);
});

test("invalid dimensions and duplicate IDs are rejected", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld();
  assert.throws(() => world.add({ id: "x", x: 0, y: 0, z: 0, width: 0, height: 1, depth: 1 }), /positive/);
  world.add({ id: "x", x: 0, y: 0, z: 0, width: 1, height: 1, depth: 1 });
  assert.throws(() => world.add({ id: "x", x: 0, y: 0, z: 0, width: 1, height: 1, depth: 1 }), /unique/);
});

test("reset restores initial depth and clears velocity", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld();
  const body = world.add({ id: "reset", x: 0, y: 0, z: 0.35, width: 2, height: 2, depth: 0.2, velocityZ: 1 });
  world.step(1 / 60);
  world.reset();
  assert.equal(body.z, 0.35);
  assert.equal(body.velocityZ, 0);
});


test("non-finite solver options use finite defaults and initial velocity is bounded", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: NaN, friction: Infinity, maxSpeed: NaN });
  assert.equal(world.restitution, 0.42);
  assert.equal(world.friction, 0.08);
  assert.equal(world.maxSpeed, 4);
  const body = world.add({ id: "bounded", x: 0, y: 0, z: 0, width: 1, height: 1, velocityZ: 100 });
  assert.equal(body.velocityZ, 4);
});

test("bounded substeps prevent fast thin panels from tunnelling through each other", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0, friction: 0, maxSpeed: 4 });
  const a = world.add({ id: "fast-a", x: 0, y: 0, z: -0.105, width: 2, height: 2, depth: 0.18, velocityZ: 4 });
  const b = world.add({ id: "fast-b", x: 0, y: 0, z: 0.105, width: 2, height: 2, depth: 0.18, velocityZ: -4 });
  assert.equal(world.step(1 / 20), 1);
  assert.ok(a.z < b.z);
  assert.ok(Math.abs(a.z - b.z) >= 0.179);
  assert.equal(a.velocityZ, 0);
  assert.equal(b.velocityZ, 0);
});

test("iterative contact resolution separates three overlapping panels", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0 });
  const bodies = [0, 0.1, 0.2].map((z, index) => world.add({
    id: "triple-" + index, x: 0, y: 0, z, width: 2, height: 2, depth: 0.5, mass: 1
  }));
  assert.equal(world.step(1 / 60), 3);
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      assert.ok(Math.abs(bodies[i].z - bodies[j].z) >= 0.499);
    }
  }
  assert.deepEqual(bodies.map(body => body.collisions), [2, 2, 2]);
});

test("per-body collision counters reset when contacts disappear", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0 });
  const a = world.add({ id: "counter-a", x: 0, y: 0, z: 0, width: 2, height: 2, depth: 0.5 });
  const b = world.add({ id: "counter-b", x: 0, y: 0, z: 0.1, width: 2, height: 2, depth: 0.5 });
  world.step(1 / 60);
  assert.equal(a.collisions, 1);
  assert.equal(b.collisions, 1);
  b.x = 10;
  assert.equal(world.step(1 / 60), 0);
  assert.equal(a.collisions, 0);
  assert.equal(b.collisions, 0);
});


test("body IDs are trimmed and canonicalized without rejecting numeric zero", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld();
  assert.throws(() => world.add({ id: "   ", x: 0, y: 0, width: 1, height: 1 }), /unique and non-empty/);
  const body = world.add({ id: 0, x: 0, y: 0, width: 1, height: 1 });
  assert.equal(body.id, "0");
  assert.equal(world.get(0), body);
  assert.equal(world.get(" 0 "), body);
  assert.throws(() => world.add({ id: "0", x: 0, y: 0, width: 1, height: 1 }), /unique and non-empty/);
  assert.equal(world.remove(0), true);
  assert.equal(world.get("0"), null);
  assert.equal(world.remove("   "), false);
});


test("dense anchored contact chain resolves all movable panels in one frame", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const world = new DepthPhysicsWorld({ restitution: 0, friction: 0 });
  const bodies = [
    world.add({ id: "protected-home", x: 0, y: 0, z: -0.22, width: 2, height: 2, depth: 0.22, mass: 2.4, anchored: true }),
    world.add({ id: "projects", x: 0, y: 0, z: -0.02, width: 2, height: 2, depth: 0.22, mass: 1.2 }),
    world.add({ id: "matter", x: 0, y: 0, z: -0.03, width: 2, height: 2, depth: 0.22, mass: 1.2 }),
    world.add({ id: "founder", x: 0, y: 0, z: 0.11, width: 2, height: 2, depth: 0.22, mass: 1.2 }),
    world.add({ id: "contact", x: 0, y: 0, z: -0.08, width: 2, height: 2, depth: 0.22, mass: 1.2 })
  ];

  assert.ok(world.step(1 / 60) > 0);
  assert.equal(bodies[0].z, -0.22, "the protected panel must remain anchored");

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      assert.ok(
        Math.abs(bodies[i].z - bodies[j].z) >= 0.219,
        `${bodies[i].id} and ${bodies[j].id} must not retain visible depth overlap`
      );
    }
  }
});

test("extreme finite positive masses keep collision positions and velocities finite", async () => {
  const DepthPhysicsWorld = await loadDepthWorld();
  const cases = [
    { massA: Number.MIN_VALUE, massB: 1 },
    { massA: 1e-308, massB: 1e-308 }
  ];

  for (const [index, pair] of cases.entries()) {
    const world = new DepthPhysicsWorld({ restitution: 0, friction: 0 });
    const a = world.add({
      id: "extreme-mass-a-" + index,
      x: 0, y: 0, z: 0, width: 2, height: 2, depth: 0.4,
      mass: pair.massA, velocityZ: 1
    });
    const b = world.add({
      id: "extreme-mass-b-" + index,
      x: 0, y: 0, z: 0.1, width: 2, height: 2, depth: 0.4,
      mass: pair.massB, velocityZ: -1
    });

    assert.equal(world.step(1 / 60), 1);
    for (const body of [a, b]) {
      assert.ok(Number.isFinite(body.z), body.id + " position must remain finite");
      assert.ok(Number.isFinite(body.velocityZ), body.id + " velocity must remain finite");
    }
    assert.ok(Math.abs(a.z - b.z) >= 0.399, "extreme-mass contact must resolve the overlap");
  }
});
