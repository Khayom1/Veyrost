import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getDushanbeDate } from "../assets/order-date.mjs";

test("Dushanbe calendar date advances at local midnight, not UTC midnight", () => {
  assert.equal(getDushanbeDate(new Date("2026-12-04T18:59:59.000Z")), "2026-12-04");
  assert.equal(getDushanbeDate(new Date("2026-12-04T19:00:00.000Z")), "2026-12-05");
  assert.equal(getDushanbeDate(new Date("2026-12-05T00:00:00.000Z")), "2026-12-05");
});

test("shared page shell applies the Dushanbe minimum only when the order deadline exists", async () => {
  const shell = await readFile(new URL("../assets/site-shell.mjs", import.meta.url), "utf8");
  assert.match(shell, /import \{ getDushanbeDate \} from "\.\/order-date\.mjs"/);
  assert.match(shell, /const deadlineInput=\$\("#deadline"\);\s*if\(deadlineInput\)deadlineInput\.min=getDushanbeDate\(\)/);
});
