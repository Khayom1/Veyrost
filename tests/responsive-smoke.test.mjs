import test from "node:test";
import assert from "node:assert/strict";
import { evaluateResponsiveLayout } from "../scripts/responsive-smoke-helpers.mjs";

test("responsive layout evaluation retries one same-route Chromium context transition", async () => {
  let evaluations = 0;
  let waits = 0;
  const page = {
    url: () => "http://127.0.0.1:4173/spatial.html",
    waitForLoadState: async (state, options) => {
      waits += 1;
      assert.equal(state, "domcontentloaded");
      assert.equal(options.timeout, 5000);
    },
    evaluate: async () => {
      evaluations += 1;
      if (evaluations === 1) throw new Error("page.evaluate: Execution context was destroyed, most likely because of a navigation");
      return { rootWidth: 900 };
    }
  };
  const result = await evaluateResponsiveLayout(page, "/spatial.html", () => ({}));
  assert.deepEqual(result, { rootWidth: 900 });
  assert.equal(evaluations, 2);
  assert.equal(waits, 1);
});

test("responsive layout evaluation does not retry a real route change", async () => {
  let evaluations = 0;
  let waits = 0;
  const page = {
    url: () => "http://127.0.0.1:4173/account.html",
    waitForLoadState: async () => { waits += 1; },
    evaluate: async () => {
      evaluations += 1;
      throw new Error("Execution context was destroyed, most likely because of a navigation");
    }
  };
  await assert.rejects(
    evaluateResponsiveLayout(page, "/spatial.html", () => ({})),
    /Execution context was destroyed/
  );
  assert.equal(evaluations, 1);
  assert.equal(waits, 0);
});

test("responsive layout evaluation preserves unrelated page errors", async () => {
  const page = {
    url: () => "http://127.0.0.1:4173/spatial.html",
    waitForLoadState: async () => { throw new Error("must not wait"); },
    evaluate: async () => { throw new Error("TypeError: layout is undefined"); }
  };
  await assert.rejects(
    evaluateResponsiveLayout(page, "/spatial.html", () => ({})),
    /layout is undefined/
  );
});
