import test from "node:test";
import assert from "node:assert/strict";
import {
  SERVICE_BRIDGE_MESSAGES,
  buildServiceEmbedUrl,
  createServiceBridgeMessage,
  isTrustedServiceBridgeMessage,
  readServiceEmbedConfig,
  sendServiceBridgeMessage
} from "../service-bridge.mjs";

const config = Object.freeze({
  requested: true,
  embedded: true,
  token: "0123456789abcdef0123456789abcdef",
  targetId: "protected-interface",
  language: "tj"
});

test("embedded route accepts a complete, bounded session configuration", () => {
  const parsed = readServiceEmbedConfig(
    "embed=1&token=0123456789abcdef0123456789abcdef&target=protected-interface&lang=tj"
  );
  assert.deepEqual(parsed, config);
  assert.equal(Object.isFrozen(parsed), true);
});

test("standalone and malformed embed URLs cannot activate the parent bridge", () => {
  for (const query of [
    "",
    "embed=1",
    "embed=1&token=short&target=protected-interface&lang=en",
    "embed=1&token=0123456789abcdef0123456789abcdef&target=../spatial.html&lang=en",
    "embed=1&token=0123456789abcdef0123456789abcdef&target=protected-interface&lang=fr"
  ]) {
    assert.equal(readServiceEmbedConfig(query).embedded, false, query);
  }
});

test("embed URL preserves the route and adds only validated session parameters", () => {
  const url = new URL(buildServiceEmbedUrl("https://veyrost.is-a.dev/3d/?source=spatial", config));
  assert.equal(url.pathname, "/3d/");
  assert.equal(url.searchParams.get("source"), "spatial");
  assert.equal(url.searchParams.get("embed"), "1");
  assert.equal(url.searchParams.get("token"), config.token);
  assert.equal(url.searchParams.get("target"), config.targetId);
  assert.equal(url.searchParams.get("lang"), "tj");
});

test("embed URL rejects invalid sessions and unsafe schemes", () => {
  assert.throws(() => buildServiceEmbedUrl("https://example.test/3d/", { ...config, token: "bad" }), /valid service embed session/);
  assert.throws(() => buildServiceEmbedUrl("javascript:alert(1)", config), /HTTP or HTTPS/);
});

test("completion and failure messages are versioned, scoped and immutable", () => {
  const complete = createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.COMPLETE, config);
  const failed = createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.FAILED, config, "runtime");
  assert.deepEqual(complete, {
    type: "VEYROST_SERVICE_COMPLETE",
    version: 1,
    token: config.token,
    targetId: config.targetId
  });
  const ready = createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.READY, config);
  const started = createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.STARTED, config);
  assert.equal(ready.type, "VEYROST_SERVICE_READY");
  assert.equal(started.type, "VEYROST_SERVICE_STARTED");
  assert.equal(failed.reason, "runtime");
  assert.equal(Object.isFrozen(complete), true);
  assert.throws(() => createServiceBridgeMessage("UNKNOWN", config), /Unsupported/);
});

test("completion is trusted only from the expected iframe, origin, token and target", () => {
  const source = {};
  const message = createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.COMPLETE, config);
  const expected = { source, origin: "https://veyrost.is-a.dev", token: config.token, targetId: config.targetId };
  const event = { source, origin: expected.origin, data: message };
  assert.equal(isTrustedServiceBridgeMessage(event, expected), true);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, data: createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.READY, config) }, expected), true);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, data: createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.STARTED, config) }, expected), true);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, origin: "https://attacker.test" }, expected), false);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, source: {} }, expected), false);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, data: { ...message, token: "replayed" } }, expected), false);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, data: { ...message, targetId: "home" } }, expected), false);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, data: { ...message, version: 2 } }, expected), false);
  assert.equal(isTrustedServiceBridgeMessage({ ...event, data: { ...message, type: "VEYROST_SERVICE_FAILED" } }, expected), false);
});

test("failure messages accept only bounded failure reasons", () => {
  const source = {};
  const failed = createServiceBridgeMessage(SERVICE_BRIDGE_MESSAGES.FAILED, config, "runtime");
  const expected = { source, origin: "https://veyrost.is-a.dev", token: config.token, targetId: config.targetId };
  assert.equal(isTrustedServiceBridgeMessage({ source, origin: expected.origin, data: failed }, expected), true);
  assert.equal(isTrustedServiceBridgeMessage({
    source, origin: expected.origin, data: { ...failed, reason: "exfiltrate" }
  }, expected), false);
});

test("sender uses an exact target origin and reports delivery invocation", () => {
  const calls = [];
  const target = { postMessage: (...args) => calls.push(args) };
  assert.equal(sendServiceBridgeMessage(target, "https://veyrost.is-a.dev", config, SERVICE_BRIDGE_MESSAGES.COMPLETE), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1], "https://veyrost.is-a.dev");
  assert.equal(calls[0][0].token, config.token);
  assert.equal(sendServiceBridgeMessage(target, "", config, SERVICE_BRIDGE_MESSAGES.COMPLETE), false);
  assert.equal(sendServiceBridgeMessage({}, "https://veyrost.is-a.dev", config, SERVICE_BRIDGE_MESSAGES.COMPLETE), false);
});
