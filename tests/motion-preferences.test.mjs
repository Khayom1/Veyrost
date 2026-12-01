import test from "node:test";
import assert from "node:assert/strict";
import { waitForMotion } from "../assets/motion-preferences.mjs";

test("reduced-motion preference skips decorative sequence delays", async () => {
  let scheduled = false;
  const environment = {
    matchMedia(query) {
      assert.equal(query, "(prefers-reduced-motion: reduce)");
      return { matches: true };
    },
    setTimeout() {
      scheduled = true;
      throw new Error("timer must not be scheduled when reduced motion is enabled");
    }
  };

  await waitForMotion(1450, environment);
  assert.equal(scheduled, false);
});

test("normal motion keeps the requested sequence delay", async () => {
  let scheduledDelay = null;
  const environment = {
    matchMedia: () => ({ matches: false }),
    setTimeout(callback, delay) {
      scheduledDelay = delay;
      callback();
      return 1;
    }
  };

  await waitForMotion(720, environment);
  assert.equal(scheduledDelay, 720);
});

test("unavailable motion preference API safely preserves normal timing", async () => {
  let scheduledDelay = null;
  const environment = {
    matchMedia() {
      throw new Error("media query unavailable");
    },
    setTimeout(callback, delay) {
      scheduledDelay = delay;
      callback();
      return 1;
    }
  };

  await waitForMotion(260, environment);
  assert.equal(scheduledDelay, 260);
});

test("invalid or negative delays are clamped to zero", async () => {
  const delays = [];
  const environment = {
    matchMedia: () => ({ matches: false }),
    setTimeout(callback, delay) {
      delays.push(delay);
      callback();
      return 1;
    }
  };

  await waitForMotion(-10, environment);
  await waitForMotion(Number.NaN, environment);
  assert.deepEqual(delays, [0, 0]);
});
