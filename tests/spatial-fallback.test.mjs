import test from "node:test";
import assert from "node:assert/strict";
import { bootstrapSpatialPage } from "../spatial-bootstrap.mjs";
import { showSpatialFallback } from "../spatial-fallback.mjs";

function createHarness() {
  const nodes = new Map();
  const status = {
    textContent: "INITIALIZING SPATIAL ENGINE…",
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); }
  };
  const auraButton = {
    disabled: false,
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); }
  };
  const simulationButton = {
    disabled: true,
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); }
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
        addEventListener(name, callback) { this.listeners.set(name, callback); },
        remove() {
          nodes.delete("#spatial-retry");
          const index = actions.children.indexOf(this);
          if (index >= 0) actions.children.splice(index, 1);
        }
      };
    }
  };
  nodes.set("#spatial-status", status);
  nodes.set("#aura-toggle", auraButton);
  nodes.set("#simulation-toggle", simulationButton);
  nodes.set(".actions", actions);
  const windowRef = { location: { reload() { reloads += 1; } } };
  return {
    documentRef,
    windowRef,
    status,
    auraButton,
    simulationButton,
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
  assert.equal(harness.simulationButton.disabled, true);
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

test("a stalled module request exposes an accessible retry after the startup timeout", async () => {
  const harness = createHarness();
  let timeoutCallback;
  let cleared = false;
  const boot = bootstrapSpatialPage({
    ...harness,
    loadPage: () => new Promise(() => {}),
    timeoutMs: 15000,
    setTimeoutRef(callback, delay) {
      assert.equal(delay, 15000);
      timeoutCallback = callback;
      return 42;
    },
    clearTimeoutRef(id) {
      assert.equal(id, 42);
      cleared = true;
    },
    logger: { error() {} }
  });

  assert.equal(typeof timeoutCallback, "function");
  timeoutCallback();
  assert.equal(await boot, false);
  assert.equal(cleared, true);
  assert.match(harness.status.textContent, /TAKING TOO LONG/);
  assert.equal(harness.auraButton.disabled, true);
  assert.equal(harness.actions.children.length, 1);
});

test("a late successful module load removes the temporary timeout fallback", async () => {
  const harness = createHarness();
  let timeoutCallback;
  let resolvePage;
  const boot = bootstrapSpatialPage({
    ...harness,
    loadPage: () => new Promise(resolve => { resolvePage = resolve; }),
    setTimeoutRef(callback) {
      timeoutCallback = callback;
      return 7;
    },
    clearTimeoutRef() {},
    logger: { error() {} }
  });

  timeoutCallback();
  assert.equal(await boot, false);
  assert.equal(harness.actions.children.length, 1);
  resolvePage({ spatialReady: true });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(harness.actions.children.length, 0);
  assert.equal(harness.status.attributes.get("role"), "status");
  assert.equal(harness.status.attributes.get("aria-live"), "polite");
  assert.equal(harness.status.attributes.has("data-state"), false);
  assert.equal(harness.auraButton.disabled, false);
  assert.equal(harness.simulationButton.disabled, false);
  assert.equal(harness.auraButton.attributes.has("aria-describedby"), false);
});

test("a late module that reports failed startup keeps the retry fallback visible", async () => {
  const harness = createHarness();
  let timeoutCallback;
  let resolvePage;
  const boot = bootstrapSpatialPage({
    ...harness,
    loadPage: () => new Promise(resolve => { resolvePage = resolve; }),
    setTimeoutRef(callback) {
      timeoutCallback = callback;
      return 8;
    },
    clearTimeoutRef() {},
    logger: { error() {} }
  });

  timeoutCallback();
  assert.equal(await boot, false);
  resolvePage({ spatialReady: false });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(harness.actions.children.length, 1);
  assert.equal(harness.auraButton.disabled, true);
  assert.equal(harness.simulationButton.disabled, true);
});

test("a module that loads but reports an unsuccessful engine startup is treated as failure", async () => {
  const harness = createHarness();
  const loaded = await bootstrapSpatialPage({
    ...harness,
    loadPage: async () => ({ spatialReady: false }),
    logger: { error() {} }
  });

  assert.equal(loaded, false);
  assert.equal(harness.actions.children.length, 1);
  assert.equal(harness.auraButton.disabled, true);
  assert.equal(harness.simulationButton.disabled, true);
});

