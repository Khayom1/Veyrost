import test from "node:test";
import assert from "node:assert/strict";
import { bootstrapSpatialPage } from "../spatial-bootstrap.mjs";
import { showSpatialFallback } from "../spatial-fallback.mjs";

function createHarness() {
  const nodes = new Map();
  const status = {
    textContent: "INITIALIZING SPATIAL ENGINE…",
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); }
  };
  const auraButton = {
    disabled: false,
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); }
  };
  const actions = {
    children: [],
    append(node) {
      this.children.push(node);
      nodes.set("#spatial-retry", node);
    }
  };
  let reloads = 0;
  const documentRef = {
    querySelector(selector) { return nodes.get(selector) ?? null; },
    createElement(tagName) {
      return {
        tagName,
        attributes: new Map(),
        listeners: new Map(),
        setAttribute(name, value) { this.attributes.set(name, value); },
        addEventListener(name, callback) { this.listeners.set(name, callback); }
      };
    }
  };
  nodes.set("#spatial-status", status);
  nodes.set("#aura-toggle", auraButton);
  nodes.set(".actions", actions);
  const windowRef = { location: { reload() { reloads += 1; } } };
  return {
    documentRef,
    windowRef,
    status,
    auraButton,
    actions,
    reloadCount: () => reloads
  };
}

test("successful spatial module loading leaves the normal startup UI untouched", async () => {
  const harness = createHarness();
  const loaded = await bootstrapSpatialPage({
    ...harness,
    loadPage: async () => {},
    logger: { error() {} }
  });

  assert.equal(loaded, true);
  assert.equal(harness.status.textContent, "INITIALIZING SPATIAL ENGINE…");
  assert.equal(harness.auraButton.disabled, false);
  assert.equal(harness.actions.children.length, 0);
});

test("module loading failure exposes an accessible retry and disables camera activation", async () => {
  const harness = createHarness();
  const loaded = await bootstrapSpatialPage({
    ...harness,
    loadPage: async () => { throw new Error("simulated CDN failure"); },
    logger: { error() {} }
  });

  assert.equal(loaded, false);
  assert.match(harness.status.textContent, /3D ENGINE UNAVAILABLE/);
  assert.equal(harness.status.attributes.get("role"), "alert");
  assert.equal(harness.status.attributes.get("aria-live"), "assertive");
  assert.equal(harness.status.attributes.get("data-state"), "error");
  assert.equal(harness.auraButton.disabled, true);
  assert.equal(harness.auraButton.attributes.get("aria-describedby"), "spatial-status");

  const retry = harness.actions.children[0];
  assert.equal(retry.id, "spatial-retry");
  assert.equal(retry.type, "button");
  assert.equal(retry.textContent, "RETRY 3D");
  assert.equal(retry.attributes.get("aria-label"), "Retry loading the 3D spatial engine");
  retry.listeners.get("click")();
  assert.equal(harness.reloadCount(), 1);
});

test("repeated startup failures do not add duplicate retry controls", () => {
  const harness = createHarness();
  showSpatialFallback(harness);
  showSpatialFallback({ ...harness, message: "WEBGL IS UNAVAILABLE." });

  assert.equal(harness.actions.children.length, 1);
  assert.equal(harness.status.textContent, "WEBGL IS UNAVAILABLE.");
});

test("the spatial route uses the guarded bootstrap and cleans partial startup resources", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../spatial.html", import.meta.url), "utf8");
  const page = await readFile(new URL("../spatial-page.mjs", import.meta.url), "utf8");

  assert.match(html, /spatial-bootstrap\.mjs/);
  assert.match(html, /\.status\[data-state=error\]/);
  assert.match(page, /showSpatialFallback/);
  assert.match(page, /controller\.destroy\(\)/);
});
