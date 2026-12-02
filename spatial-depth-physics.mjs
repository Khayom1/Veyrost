/**
 * VEYROST depth-axis collision solver.
 * Hybrid 2.5D: Matter owns screen-plane X/Y; this solver owns Z impulses.
 * It is intentionally not marketed as a general 6-DoF rigid-body engine.
 */
const finiteOr = (value, fallback) => Number.isFinite(value) ? value : fallback;
const normalizeBodyId = value => {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
};

export class DepthPhysicsWorld {
  constructor(options = {}) {
    this.restitution = clamp(finiteOr(options.restitution, 0.42), 0, 1);
    this.friction = clamp(finiteOr(options.friction, 0.08), 0, 1);
    this.maxSpeed = Math.max(0.1, finiteOr(options.maxSpeed, 4));
    this.maxSubstep = 1 / 120;
    this.solverIterations = 6;
    this.bodies = new Map();
    this.collisions = 0;
  }

  add({ id, x, y, z = 0, width, height, depth = 0.18, mass = 1, velocityZ = 0, anchored = false }) {
    const key = normalizeBodyId(id);
    if (!key || this.bodies.has(key)) throw new Error("Depth body IDs must be unique and non-empty.");
    for (const [key, value] of Object.entries({ x, y, z, width, height, depth, mass, velocityZ })) {
      if (!Number.isFinite(value)) throw new TypeError(`Depth body ${key} must be finite.`);
    }
    if (width <= 0 || height <= 0 || depth <= 0 || mass <= 0) throw new RangeError("Depth body dimensions and mass must be positive.");
    const isAnchored = Boolean(anchored);
    const body = {
      id: key, x, y, z, initialZ: z, width, height, depth, mass,
      velocityZ: isAnchored ? 0 : clamp(velocityZ, -this.maxSpeed, this.maxSpeed),
      anchored: isAnchored,
      collisions: 0
    };
    this.bodies.set(key, body);
    return body;
  }

  get(id) {
    const key = normalizeBodyId(id);
    return key ? this.bodies.get(key) ?? null : null;
  }

  remove(id) {
    const key = normalizeBodyId(id);
    return key ? this.bodies.delete(key) : false;
  }

  reset() {
    for (const body of this.bodies.values()) {
      body.z = body.initialZ;
      body.velocityZ = 0;
      body.collisions = 0;
    }
    this.collisions = 0;
  }

  step(delta) {
    const frameDelta = clamp(finiteOr(delta, 0), 0, 1 / 20);
    this.collisions = 0;
    const bodies = [...this.bodies.values()];
    for (const body of bodies) body.collisions = 0;
    if (!frameDelta) return 0;

    const substeps = Math.max(1, Math.ceil(frameDelta / this.maxSubstep));
    const dt = frameDelta / substeps;
    const contacts = new Set();
    // Contact chains need more passes as the number of overlapping panels grows.
    // Keep the work bounded; the six-panel Spatial Lab remains inexpensive.
    const solverIterations = Math.min(64, Math.max(this.solverIterations, bodies.length * 6));

    // Integrate at a bounded rate so fast bodies cannot cross a thin panel
    // between two collision checks.
    for (let step = 0; step < substeps; step++) {
      for (const body of bodies) {
        if (body.anchored) {
          body.velocityZ = 0;
          continue;
        }
        body.velocityZ = clamp(body.velocityZ, -this.maxSpeed, this.maxSpeed);
        body.z += body.velocityZ * dt;
        body.velocityZ *= Math.max(0, 1 - this.friction * dt);
      }

      // Revisit contacts because resolving one pair can create or expose
      // overlap with another body in the same projected X/Y region.
      for (let pass = 0; pass < solverIterations; pass++) {
        let needsMoreResolution = false;
        for (let i = 0; i < bodies.length; i++) {
          for (let j = i + 1; j < bodies.length; j++) {
            const a = bodies[i], b = bodies[j];
            if (!overlap2D(a, b)) continue;
            const penetration = (a.depth + b.depth) / 2 - Math.abs(a.z - b.z);
            if (penetration <= 0) continue;
            const resolved = this._resolve(a, b, penetration);
            if (resolved) contacts.add(i + ":" + j);
            if (resolved && penetration > 0.0005) needsMoreResolution = true;
          }
        }
        if (!needsMoreResolution) break;
      }
    }

    // Count each contacting pair once per frame, regardless of the number
    // of solver iterations or substeps required to separate it.
    for (const pair of contacts) {
      const [i, j] = pair.split(":").map(Number);
      bodies[i].collisions += 1;
      bodies[j].collisions += 1;
    }
    this.collisions = contacts.size;
    return this.collisions;
  }

  _resolve(a, b, penetration) {
    const movableA = !a.anchored;
    const movableB = !b.anchored;
    if (!movableA && !movableB) return false;

    // Normalize inverse-mass weights by the smallest movable mass. Directly
    // summing 1 / mass can overflow for valid finite positive masses, while
    // multiplying a zero correction by an infinite inverse mass can poison
    // body positions and velocities with NaN.
    const referenceMass = Math.min(
      movableA ? a.mass : Infinity,
      movableB ? b.mass : Infinity
    );
    const weightA = movableA ? referenceMass / a.mass : 0;
    const weightB = movableB ? referenceMass / b.mass : 0;
    const weightTotal = weightA + weightB;
    if (!Number.isFinite(weightTotal) || weightTotal <= 0) return false;

    const shareA = weightA / weightTotal;
    const shareB = weightB / weightTotal;
    const direction = a.z <= b.z ? 1 : -1;
    const correction = Math.max(0, penetration - 0.0005);
    if (shareA) a.z -= direction * correction * shareA;
    if (shareB) b.z += direction * correction * shareB;

    const relative = (b.velocityZ - a.velocityZ) * direction;
    if (relative < 0) {
      const impulseScale = -(1 + this.restitution) * relative;
      if (shareA) a.velocityZ -= impulseScale * shareA * direction;
      if (shareB) b.velocityZ += impulseScale * shareB * direction;
    }
    return true;
  }
}

function overlap2D(a, b) {
  return Math.abs(a.x - b.x) * 2 < a.width + b.width &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height;
}
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
