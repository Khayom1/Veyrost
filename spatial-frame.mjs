export const MAX_SPATIAL_FRAME_DELTA = 1 / 30;

export function clampSpatialDelta(value) {
  const delta = Number(value);
  if (!Number.isFinite(delta)) return 0;
  return Math.max(0, Math.min(MAX_SPATIAL_FRAME_DELTA, delta));
}

export function advanceSpatialTime(current, delta, paused = false) {
  const elapsed = Number(current);
  const safeElapsed = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  return paused ? safeElapsed : safeElapsed + clampSpatialDelta(delta);
}
