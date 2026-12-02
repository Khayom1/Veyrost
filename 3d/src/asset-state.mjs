const REQUIRED_ASSETS = Object.freeze(["vehicle", "technician", "assistant"]);
const SETTLED_STATES = new Set(["loaded", "fallback"]);

export function summarizeAssetStates(states = {}) {
  const loaded = REQUIRED_ASSETS.filter(name => states?.[name] === "loaded").length;
  const fallback = REQUIRED_ASSETS.filter(name => states?.[name] === "fallback").length;
  const pending = REQUIRED_ASSETS.length - loaded - fallback;
  return Object.freeze({ loaded, fallback, pending, settled: pending === 0 });
}

export function areAssetsSettled(states = {}) {
  return summarizeAssetStates(states).settled;
}

export { REQUIRED_ASSETS, SETTLED_STATES };
