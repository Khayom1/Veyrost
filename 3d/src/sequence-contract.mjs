// Deterministic service timeline and state controller shared by the 3D scene and tests.
export const SEQUENCE = Object.freeze([
  Object.freeze(["VEHICLE_APPROACH", 0, 3]),
  Object.freeze(["SIDE_DOORS_OPEN", 3, 4]),
  Object.freeze(["TECHNICIANS_EXIT", 4, 7]),
  Object.freeze(["WALK_TO_SERVICE_PANEL", 7, 11]),
  Object.freeze(["INDIVIDUAL_WIRE_CONNECTIONS", 11, 31]),
  Object.freeze(["MENU_REINSTALL", 31, 35]),
  Object.freeze(["RETURN_TO_VEHICLE", 35, 40]),
  Object.freeze(["BOARDING_AND_DOORS_CLOSE", 40, 44]),
  Object.freeze(["VEHICLE_DEPARTURE", 44, 46])
]);
export const SEQUENCE_DURATION = SEQUENCE.at(-1)[2];

export const WIRE_CONNECTIONS = Object.freeze(Array.from({ length: 7 }, (_, index) =>
  Object.freeze({ index, start: 14 + index * 1.8, duration: 1.1 })
));

function finiteTime(value, label = "time") {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return value;
}

export function stageAt(time) {
  const t = Math.max(0, Math.min(SEQUENCE_DURATION, finiteTime(time)));
  return SEQUENCE.find(([, start, end], index) =>
    t >= start && (t < end || index === SEQUENCE.length - 1)
  )[0];
}

export function wireProgress(time, index) {
  finiteTime(time);
  if (!Number.isInteger(index) || index < 0 || index >= WIRE_CONNECTIONS.length) {
    throw new RangeError(`wire index must be an integer from 0 through ${WIRE_CONNECTIONS.length - 1}`);
  }
  const { start, duration } = WIRE_CONNECTIONS[index];
  const progress = (time - start) / duration;
  if (progress >= 1 - 1e-9) return 1;
  if (progress <= 1e-9) return 0;
  return Math.max(0, Math.min(1, progress));
}

export function createSequenceController(onChange = () => {}) {
  if (typeof onChange !== "function") throw new TypeError("onChange must be a function");
  let time = 0;
  let running = false;
  let completed = false;

  const snapshot = () => Object.freeze({
    time,
    duration: SEQUENCE_DURATION,
    progress: time / SEQUENCE_DURATION,
    stage: stageAt(time),
    running,
    completed
  });
  const notify = () => {
    const state = snapshot();
    onChange(state);
    return state;
  };

  return Object.freeze({
    snapshot,
    play() {
      time = 0;
      running = true;
      completed = false;
      return notify();
    },
    pause() {
      if (running) running = false;
      return notify();
    },
    resume() {
      if (!completed && time < SEQUENCE_DURATION) running = true;
      return notify();
    },
    toggle() {
      return running ? this.pause() : this.resume();
    },
    reset() {
      time = 0;
      running = false;
      completed = false;
      return notify();
    },
    advance(deltaSeconds) {
      if (typeof deltaSeconds !== "number" || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
        throw new RangeError("deltaSeconds must be a finite, non-negative number");
      }
      if (!running || deltaSeconds === 0) return snapshot();
      time = Math.min(SEQUENCE_DURATION, time + Math.min(deltaSeconds, 0.1));
      if (SEQUENCE_DURATION - time <= 1e-9) {
        time = SEQUENCE_DURATION;
        running = false;
        completed = true;
      }
      return notify();
    }
  });
}
