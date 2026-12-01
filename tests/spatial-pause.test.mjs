import test from "node:test";
import assert from "node:assert/strict";
import { createSpatialPauseControl } from "../spatial-pause.mjs";

function createHarness(language = "en") {
  const world = {
    paused: false,
    calls: [],
    setPaused(value) {
      this.paused = Boolean(value);
      this.calls.push(this.paused);
    }
  };
  const button = {
    disabled: true,
    textContent: "PAUSE",
    attributes: new Map(),
    listeners: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    addEventListener(name, callback) { this.listeners.set(name, callback); },
    removeEventListener(name, callback) {
      if (this.listeners.get(name) === callback) this.listeners.delete(name);
    },
    click() { this.listeners.get("click")?.(); }
  };
  return { world, button, language };
}

test("manual pause and resume update the world and accessible pressed state", () => {
  const harness = createHarness();
  const control = createSpatialPauseControl(harness);

  assert.equal(harness.button.disabled, false);
  assert.equal(harness.world.paused, false);
  assert.equal(harness.button.textContent, "PAUSE");
  assert.equal(harness.button.attributes.get("aria-pressed"), "false");

  harness.button.click();
  assert.equal(control.paused, true);
  assert.equal(harness.world.paused, true);
  assert.equal(harness.button.textContent, "RESUME");
  assert.equal(harness.button.attributes.get("aria-pressed"), "true");
  assert.equal(harness.button.attributes.get("data-state"), "paused");

  harness.button.click();
  assert.equal(control.paused, false);
  assert.equal(harness.world.paused, false);
  assert.equal(harness.button.textContent, "PAUSE");
});

test("manual pause remains active when AURA returns to its active state", () => {
  const harness = createHarness();
  const control = createSpatialPauseControl(harness);

  harness.button.click();
  control.setAuraPaused(false);

  assert.equal(control.paused, true);
  assert.equal(harness.world.paused, true);
  assert.equal(harness.button.textContent, "RESUME");
});

test("AURA emergency pause is reflected and explicit resume clears both pause sources", () => {
  const harness = createHarness();
  const control = createSpatialPauseControl(harness);

  control.setAuraPaused(true);
  assert.equal(control.paused, true);
  assert.equal(harness.world.paused, true);
  assert.equal(harness.button.attributes.get("aria-pressed"), "true");

  harness.button.click();
  assert.equal(control.paused, false);
  assert.equal(harness.world.paused, false);
  assert.equal(harness.button.attributes.get("aria-pressed"), "false");
});

test("pause labels follow the saved English, Russian and Tajik interface language", () => {
  for (const [language, pause, resume] of [
    ["en", "PAUSE", "RESUME"],
    ["ru", "ПАУЗА", "ПРОДОЛЖИТЬ"],
    ["tj", "ТАВАҚҚУФ", "ИДОМА"]
  ]) {
    const harness = createHarness(language);
    createSpatialPauseControl(harness);
    assert.equal(harness.button.textContent, pause);
    assert.match(harness.button.attributes.get("aria-label"), /3D/);
    harness.button.click();
    assert.equal(harness.button.textContent, resume);
  }
});

test("destroy removes the click handler and disables the control", () => {
  const harness = createHarness();
  const control = createSpatialPauseControl(harness);

  control.destroy();
  harness.button.click();

  assert.equal(harness.button.disabled, true);
  assert.equal(harness.button.listeners.has("click"), false);
  assert.equal(harness.world.paused, false);
});

test("invalid or incomplete dependencies do not create an active control", () => {
  assert.equal(createSpatialPauseControl({}), null);
  assert.equal(createSpatialPauseControl({ world: { setPaused() {} } }), null);
});
