import assert from "node:assert/strict";
import test from "node:test";
import {
  BRIEF_STORAGE_KEY, BRIEF_TTL_MS, clearProjectBrief, formatProjectBrief,
  readProjectBrief, saveProjectBrief, validateProjectBrief,
} from "../assets/project-brief.mjs";

const draft = {
  service: "telegram_bot",
  title: "Workshop appointments",
  details: "The bot should collect requests from the workshop's customers.",
};
const memory = () => {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
};

test("formats localized sections, omits empty answers, and keeps user input as text", () => {
  assert.equal(formatProjectBrief("MVP", { problem: "  <example>  ", extra: "   " }, {
    scope: "Scope", problem: "Problem", extra: "Optional",
  }), "Scope: MVP\n\nProblem:\n<example>");
});

test("allows only existing services and values compatible with order input limits", () => {
  assert.deepEqual(validateProjectBrief({...draft, title: "  Workshop appointments "}), draft);
  for (const invalid of [
    null, {...draft, service: "invalid"}, {...draft, title: "  "}, {...draft, details: "short"},
    {...draft, title: "x".repeat(141)}, {...draft, details: "x".repeat(5001)},
  ]) assert.equal(validateProjectBrief(invalid), null);
});

test("a stored draft has a one-hour import window and is removed on clear or expiry", () => {
  const storage = memory();
  assert.equal(saveProjectBrief(storage, draft, 10), true);
  assert.deepEqual(readProjectBrief(storage, 10 + BRIEF_TTL_MS - 1), draft);
  assert.equal(readProjectBrief(storage, 10 + BRIEF_TTL_MS), null);
  assert.equal(storage.getItem(BRIEF_STORAGE_KEY), null);
  assert.equal(saveProjectBrief(storage, draft, 20), true);
  assert.equal(clearProjectBrief(storage), true);
  assert.equal(readProjectBrief(storage, 21), null);
});

test("invalid, future and inaccessible storage cannot cause a draft to be imported", () => {
  const storage = memory();
  storage.setItem(BRIEF_STORAGE_KEY, "{invalid");
  assert.equal(readProjectBrief(storage, 100), null);
  assert.equal(storage.getItem(BRIEF_STORAGE_KEY), null);
  assert.equal(saveProjectBrief(storage, draft, 101), true);
  assert.equal(readProjectBrief(storage, 100), null);
  assert.equal(saveProjectBrief(null, draft), false);
  assert.equal(readProjectBrief(null), null);
});
