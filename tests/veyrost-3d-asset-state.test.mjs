import test from "node:test";
import assert from "node:assert/strict";
import { REQUIRED_ASSETS, summarizeAssetStates, areAssetsSettled } from "../3d/src/asset-state.mjs";

test("all required service assets must resolve before sequence playback is enabled", () => {
  const state = Object.fromEntries(REQUIRED_ASSETS.map(name => [name, "loading"]));
  assert.equal(areAssetsSettled(state), false);
  assert.deepEqual(summarizeAssetStates(state), { loaded: 0, fallback: 0, pending: 3, settled: false });
});

test("loaded assets and procedural fallbacks both count as settled", () => {
  const state = { vehicle: "loaded", technician: "fallback", assistant: "loaded" };
  assert.equal(areAssetsSettled(state), true);
  assert.deepEqual(summarizeAssetStates(state), { loaded: 2, fallback: 1, pending: 0, settled: true });
});

test("missing or unknown asset states remain pending", () => {
  assert.equal(areAssetsSettled({ vehicle: "loaded", technician: "loaded" }), false);
  assert.equal(summarizeAssetStates({ vehicle: "loaded", technician: "unknown", assistant: "fallback" }).pending, 1);
});

test("asset summaries are immutable and expose the complete required asset set", () => {
  const summary = summarizeAssetStates({ vehicle: "loaded", technician: "loaded", assistant: "loaded" });
  assert.ok(Object.isFrozen(summary));
  assert.deepEqual(REQUIRED_ASSETS, ["vehicle", "technician", "assistant"]);
});
