export function waitForMotion(ms, environment = globalThis) {
  let reduceMotion = false;
  try {
    reduceMotion = environment.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  } catch {
    // If the preference API is unavailable, preserve the normal animation timing.
  }

  if (reduceMotion) return Promise.resolve();

  const delay = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return new Promise((resolve) => environment.setTimeout(resolve, delay));
}
