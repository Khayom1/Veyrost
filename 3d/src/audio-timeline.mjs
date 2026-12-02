// Deterministic sound-effect events aligned to the shared service sequence.
import { SEQUENCE_DURATION, WIRE_CONNECTIONS } from "./sequence-contract.mjs";
const event = (time, kind, position, detail = {}) => Object.freeze({
  time,
  kind,
  position: Object.freeze([...position]),
  ...detail
});

export const AUDIO_EVENTS = Object.freeze([
  event(1.2, "engine-approach", [-3.2, 0.5, 2.5]),
  event(3.35, "door-open", [-3.8, 1.0, 2.2], { side: "left" }),
  event(3.65, "door-open", [-2.2, 1.0, 2.2], { side: "right" }),
  event(5.1, "footstep", [-3.2, 0.1, -1.8], { actor: "technician" }),
  event(7.4, "footstep", [-2.0, 0.1, -1.8], { actor: "assistant" }),
  event(11.15, "tool-ready", [-1.2, 1.0, -2.0]),
  ...WIRE_CONNECTIONS.map(wire => event(
    wire.start + wire.duration,
    "wire-connect",
    [-0.48 + wire.index * 0.16, 1.15, -2.0],
    { wire: wire.index + 1 }
  )),
  event(31.7, "menu-lock", [1.0, 1.1, -2.0]),
  event(36.3, "footstep", [-2.2, 0.1, -1.8], { actor: "technician" }),
  event(39.3, "footstep", [-3.2, 0.1, -1.8], { actor: "assistant" }),
  event(41.1, "door-close", [-3.8, 1.0, 2.2], { side: "left" }),
  event(41.35, "door-close", [-2.2, 1.0, 2.2], { side: "right" }),
  event(44.4, "engine-departure", [-3.2, 0.5, 2.5])
].sort((a, b) => a.time - b.time));

export const AUDIO_TIMELINE_DURATION = SEQUENCE_DURATION;

export function createAudioTimeline() {
  let previousTime = 0;

  return Object.freeze({
    advance(time) {
      if (typeof time !== "number" || !Number.isFinite(time) || time < 0) {
        throw new RangeError("Audio timeline time must be a finite, non-negative number");
      }
      const nextTime = Math.min(AUDIO_TIMELINE_DURATION, time);
      if (nextTime < previousTime) {
        previousTime = nextTime;
        return Object.freeze([]);
      }
      const crossed = AUDIO_EVENTS.filter(item => item.time > previousTime && item.time <= nextTime);
      previousTime = nextTime;
      return Object.freeze(crossed);
    },
    reset() {
      previousTime = 0;
    },
    snapshot() {
      return previousTime;
    }
  });
}
