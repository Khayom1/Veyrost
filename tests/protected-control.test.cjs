"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");

const api = import("../protected-control.mjs");

test("protected control resists the first pull and detaches on the second", async () => {
  const { ProtectedControlState } = await api;
  const control = new ProtectedControlState("menu");
  assert.equal(control.pull().reason, "first-pull-resisted");
  assert.equal(control.snapshot().state, "resisting");
  assert.equal(control.pull().reason, "mount-released");
  assert.equal(control.snapshot().state, "detached");
});

test("repair requires a detached control and explicit completion", async () => {
  const { ProtectedControlState } = await api;
  const control = new ProtectedControlState("settings");
  assert.equal(control.beginRepair(), false);
  control.pull();
  control.pull();
  assert.equal(control.beginRepair(), true);
  assert.equal(control.pull().reason, "repair-in-progress");
  assert.equal(control.completeRepair(), true);
  assert.equal(control.snapshot().state, "mounted");
  assert.equal(control.snapshot().pullCount, 0);
});

test("reset returns every lifecycle to mounted and advances revision", async () => {
  const { ProtectedControlState } = await api;
  const control = new ProtectedControlState("menu");
  control.pull();
  const before = control.snapshot().revision;
  const result = control.reset();
  assert.equal(result.state, "mounted");
  assert.equal(result.pullCount, 0);
  assert.ok(result.revision > before);
});

test("registry rejects duplicate protected control IDs", async () => {
  const { createProtectedControlRegistry } = await api;
  assert.throws(() => createProtectedControlRegistry(["menu", "menu"]), /unique/);
});


test("repair rollback returns a failed transaction to detached without losing its history", async () => {
  const { ProtectedControlState, PROTECTED_CONTROL_STATES } = await api;
  const control = new ProtectedControlState("menu");
  control.pull();
  control.pull();
  assert.equal(control.beginRepair(), true);
  const revision = control.snapshot().revision;
  assert.equal(control.cancelRepair(), true);
  assert.equal(control.snapshot().state, PROTECTED_CONTROL_STATES.DETACHED);
  assert.ok(control.snapshot().revision > revision);
  assert.equal(control.beginRepair(), true);
});

test("control identifiers are trimmed and blank identifiers are rejected", async () => {
  const { ProtectedControlState, createProtectedControlRegistry } = await api;
  assert.equal(new ProtectedControlState("  menu  ").snapshot().id, "menu");
  assert.throws(() => new ProtectedControlState("   "), /non-empty/);
  assert.throws(() => new ProtectedControlState(null), /non-empty/);
  assert.throws(() => createProtectedControlRegistry(["menu", " menu "]), /unique/);
  assert.throws(() => createProtectedControlRegistry(null), /iterable/);
});
