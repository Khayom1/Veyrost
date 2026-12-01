import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectSpatialCapabilities,
  mountSpatialDiagnostics
} from "../spatial-diagnostics.mjs";

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.dataset = {};
    this.hidden = false;
    this.textContent = "";
    this.focused = false;
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(name, callback) {
    const callbacks = this.listeners.get(name) ?? new Set();
    callbacks.add(callback);
    this.listeners.set(name, callbacks);
  }
  removeEventListener(name, callback) {
    this.listeners.get(name)?.delete(callback);
  }
  dispatch(name, event = {}) {
    for (const callback of this.listeners.get(name) ?? []) callback(event);
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  focus() { this.focused = true; }
}

function createHarness(language = "en", options = {}) {
  const selectors = [
    "#spatial-diagnostics-toggle",
    "#spatial-diagnostics",
    "#spatial-diagnostics-title",
    "#spatial-diagnostics-intro",
    "#spatial-diagnostics-summary",
    "#spatial-diagnostics-results",
    "#spatial-diagnostics-refresh"
  ];
  const nodes = new Map(selectors.map(selector => [selector, new FakeElement()]));
  const context = {
    getExtension(name) {
      assert.equal(name, "WEBGL_lose_context");
      return { loseContext() { options.onLoseContext?.(); } };
    }
  };
  const documentRef = {
    documentElement: {
      lang: language === "tj" ? "tg" : language,
      dataset: options.datasetLanguage ? { language: options.datasetLanguage } : {}
    },
    querySelector(selector) { return nodes.get(selector) ?? null; },
    createElement(tagName) {
      const element = new FakeElement(tagName);
      if (tagName === "canvas") {
        element.getContext = type => type === "webgl2" && options.webgl2 !== false ? context : null;
      }
      return element;
    }
  };
  const windowRef = {
    isSecureContext: options.secure ?? true,
    location: { hostname: options.hostname ?? "veyrost.is-a.dev" },
    localStorage: { getItem: () => options.savedLanguage ?? language },
    matchMedia: () => ({ matches: options.reducedMotion === true })
  };
  const navigatorRef = {
    mediaDevices: {
      getUserMedia() {
        options.onCameraRequest?.();
        throw new Error("Diagnostics must never request camera permission.");
      }
    }
  };
  return { nodes, documentRef, windowRef, navigatorRef };
}

test("capability inspection detects WebGL 2 and releases its temporary context", () => {
  let released = 0;
  const harness = createHarness("en", { onLoseContext: () => { released += 1; }, reducedMotion: true });
  const result = inspectSpatialCapabilities(harness);

  assert.equal(result.webgl2, true);
  assert.equal(result.secureContext, true);
  assert.equal(result.cameraApi, true);
  assert.equal(result.storageAccessible, true);
  assert.equal(result.reducedMotion, true);
  assert.equal(released, 1);
});

test("missing WebGL 2 is reported without throwing", () => {
  const result = inspectSpatialCapabilities(createHarness("en", { webgl2: false }));
  assert.equal(result.webgl2, false);
});

test("localhost is treated as a secure camera context", () => {
  const result = inspectSpatialCapabilities(createHarness("en", {
    secure: false,
    hostname: "localhost"
  }));
  assert.equal(result.secureContext, true);
});

test("restricted storage and media APIs are reported safely", () => {
  const harness = createHarness("en");
  Object.defineProperty(harness.windowRef, "localStorage", {
    configurable: true,
    get() { throw new Error("Storage is blocked."); }
  });
  harness.navigatorRef.mediaDevices = {};
  const result = inspectSpatialCapabilities(harness);

  assert.equal(result.storageAccessible, false);
  assert.equal(result.cameraApi, false);
});

test("mount renders five local checks and never requests camera permission", () => {
  let cameraRequests = 0;
  const harness = createHarness("tj", {
    reducedMotion: true,
    onCameraRequest: () => { cameraRequests += 1; }
  });
  const diagnostics = mountSpatialDiagnostics(harness);
  const toggle = harness.nodes.get("#spatial-diagnostics-toggle");
  const panel = harness.nodes.get("#spatial-diagnostics");
  const list = harness.nodes.get("#spatial-diagnostics-results");

  assert.ok(diagnostics);
  assert.equal(list.children.length, 5);
  assert.equal(harness.nodes.get("#spatial-diagnostics-title").textContent, "ОМОДАГИИ ДАСТГОҲ");
  assert.match(harness.nodes.get("#spatial-diagnostics-intro").textContent, /Иҷозати камера дархост намешавад/);
  assert.equal(harness.nodes.get("#spatial-diagnostics-summary").textContent, "5 санҷиши маҳаллӣ анҷом ёфт.");
  assert.equal(toggle.textContent, "САНҶИШ");
  assert.equal(panel.hidden, true);
  assert.equal(cameraRequests, 0);
  assert.equal(list.children[4].children[0].textContent, "Реҷаи камҳаракатӣ");
});

test("diagnostics disclosure supports keyboard dismissal and restores focus", () => {
  const harness = createHarness("ru");
  const diagnostics = mountSpatialDiagnostics(harness);
  const toggle = harness.nodes.get("#spatial-diagnostics-toggle");
  const panel = harness.nodes.get("#spatial-diagnostics");
  const heading = harness.nodes.get("#spatial-diagnostics-title");

  toggle.dispatch("click");
  assert.equal(diagnostics.open, true);
  assert.equal(panel.hidden, false);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(toggle.textContent, "ЗАКРЫТЬ");
  assert.equal(heading.focused, true);

  let prevented = false;
  panel.dispatch("keydown", { key: "Escape", preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(diagnostics.open, false);
  assert.equal(panel.hidden, true);
  assert.equal(toggle.focused, true);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
});

test("refresh reruns checks and retains localized labels", () => {
  const harness = createHarness("en", { webgl2: false });
  const diagnostics = mountSpatialDiagnostics(harness);
  const list = harness.nodes.get("#spatial-diagnostics-results");
  const refresh = harness.nodes.get("#spatial-diagnostics-refresh");

  assert.equal(list.children[0].dataset.state, "attention");
  refresh.dispatch("click");
  assert.equal(list.children.length, 5);
  assert.equal(refresh.textContent, "RUN CHECKS");
  assert.equal(list.children[0].children[1].textContent, "Unavailable");
  assert.equal(diagnostics.refresh().webgl2, false);
});

test("destroy removes diagnostic handlers and hides the panel", () => {
  const harness = createHarness("en");
  const diagnostics = mountSpatialDiagnostics(harness);
  const toggle = harness.nodes.get("#spatial-diagnostics-toggle");
  const panel = harness.nodes.get("#spatial-diagnostics");
  const refresh = harness.nodes.get("#spatial-diagnostics-refresh");

  toggle.dispatch("click");
  diagnostics.destroy();
  toggle.dispatch("click");

  assert.equal(panel.hidden, true);
  assert.equal(toggle.listeners.get("click").size, 0);
  assert.equal(refresh.listeners.get("click").size, 0);
  assert.equal(panel.listeners.get("keydown").size, 0);
  assert.equal(diagnostics.refresh(), null);
});

test("missing markup leaves the page operational without diagnostics", () => {
  const result = mountSpatialDiagnostics({
    documentRef: { querySelector: () => null }
  });
  assert.equal(result, null);
});

test("camera capability is marked as requiring HTTPS on an insecure origin", () => {
  const harness = createHarness("en", { secure: false });
  mountSpatialDiagnostics(harness);
  const cameraRow = harness.nodes.get("#spatial-diagnostics-results").children[2];

  assert.equal(cameraRow.children[1].textContent, "HTTPS required");
  assert.equal(cameraRow.dataset.state, "attention");
});

test("storage reads that throw are reported as restricted", () => {
  const harness = createHarness("en");
  harness.windowRef.localStorage.getItem = () => {
    throw new Error("Storage reads are blocked.");
  };
  const result = inspectSpatialCapabilities(harness);
  assert.equal(result.storageAccessible, false);
});

test("camera reports HTTPS required when insecure browsers hide mediaDevices", () => {
  const harness = createHarness("en", { secure: false });
  harness.navigatorRef.mediaDevices = {};
  mountSpatialDiagnostics(harness);
  const cameraRow = harness.nodes.get("#spatial-diagnostics-results").children[2];

  assert.equal(cameraRow.children[1].textContent, "HTTPS required");
  assert.equal(cameraRow.dataset.state, "attention");
});

test("missing reduced-motion support is reported as unknown, not disabled", () => {
  const harness = createHarness("en");
  harness.windowRef.matchMedia = undefined;
  const capabilities = inspectSpatialCapabilities(harness);
  mountSpatialDiagnostics(harness);
  const row = harness.nodes.get("#spatial-diagnostics-results").children[4];

  assert.equal(capabilities.reducedMotion, null);
  assert.equal(row.children[1].textContent, "Unavailable");
  assert.equal(row.dataset.state, "unknown");
});

test("a failing reduced-motion query remains unknown", () => {
  const harness = createHarness("en");
  harness.windowRef.matchMedia = () => { throw new Error("Media queries are unavailable."); };
  assert.equal(inspectSpatialCapabilities(harness).reducedMotion, null);
});
