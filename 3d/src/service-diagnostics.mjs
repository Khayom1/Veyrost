import { SEQUENCE_DURATION, WIRE_CONNECTIONS, stageAt, wireProgress } from "./sequence-contract.mjs";

const MENU_STATES = Object.freeze([
  Object.freeze({ until: 11, state: "secured" }),
  Object.freeze({ until: 31, state: "under-repair" }),
  Object.freeze({ until: 35, state: "reinstalled" }),
  Object.freeze({ until: Infinity, state: "verified" })
]);

export function getServiceDiagnostics(time, { reducedMotion = false } = {}) {
  if (typeof time !== "number" || !Number.isFinite(time)) throw new TypeError("time must be a finite number");
  const currentTime = Math.max(0, Math.min(SEQUENCE_DURATION, time));
  const cables = WIRE_CONNECTIONS.map(wire => {
    const end = wire.start + wire.duration;
    const progress = reducedMotion ? (currentTime >= end ? 1 : 0) : wireProgress(currentTime, wire.index);
    const status = currentTime >= end - 1e-9 ? "connected" : currentTime >= wire.start ? "connecting" : "pending";
    return Object.freeze({ index: wire.index + 1, progress, status, start: wire.start, end });
  });
  const connectedCount = cables.filter(cable => cable.status === "connected").length;
  const activeCable = cables.find(cable => cable.status === "connecting") ?? null;
  const menuState = MENU_STATES.find(item => currentTime < item.until)?.state ?? "verified";
  return Object.freeze({
    time: currentTime, stage: stageAt(currentTime), connectedCount,
    totalCables: WIRE_CONNECTIONS.length, activeCable: activeCable?.index ?? null,
    cables: Object.freeze(cables), menuState
  });
}
