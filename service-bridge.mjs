export const SERVICE_BRIDGE_MESSAGES = Object.freeze({
  READY: "VEYROST_SERVICE_READY",
  STARTED: "VEYROST_SERVICE_STARTED",
  COMPLETE: "VEYROST_SERVICE_COMPLETE",
  FAILED: "VEYROST_SERVICE_FAILED"
});

const VERSION = 1;
const TOKEN_PATTERN = /^[a-f0-9-]{32,36}$/i;
const TARGET_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const LANGUAGES = new Set(["en", "ru", "tj"]);

function validConfig(config) {
  return Boolean(
    config?.embedded === true &&
    typeof config.token === "string" && TOKEN_PATTERN.test(config.token) &&
    typeof config.targetId === "string" && TARGET_PATTERN.test(config.targetId) &&
    LANGUAGES.has(config.language)
  );
}

export function readServiceEmbedConfig(searchParams) {
  const params = searchParams instanceof URLSearchParams
    ? searchParams
    : new URLSearchParams(searchParams ?? "");
  const requested = params.get("embed") === "1";
  const candidate = {
    embedded: requested,
    token: params.get("token") ?? "",
    targetId: params.get("target") ?? "",
    language: params.get("lang") ?? "en"
  };
  const valid = validConfig(candidate);
  return Object.freeze({
    requested,
    embedded: valid,
    token: valid ? candidate.token : "",
    targetId: valid ? candidate.targetId : "",
    language: valid ? candidate.language : "en"
  });
}

export function buildServiceEmbedUrl(baseUrl, config) {
  if (!validConfig(config)) throw new TypeError("A valid service embed session is required.");
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new TypeError("Service embed URL must use HTTP or HTTPS.");
  }
  url.searchParams.set("embed", "1");
  url.searchParams.set("token", config.token);
  url.searchParams.set("target", config.targetId);
  url.searchParams.set("lang", config.language);
  return url.href;
}

export function createServiceBridgeMessage(type, config, reason) {
  if (!validConfig(config)) throw new TypeError("A valid service embed session is required.");
  if (![SERVICE_BRIDGE_MESSAGES.READY, SERVICE_BRIDGE_MESSAGES.STARTED, SERVICE_BRIDGE_MESSAGES.COMPLETE, SERVICE_BRIDGE_MESSAGES.FAILED].includes(type)) {
    throw new RangeError("Unsupported service bridge message type.");
  }
  const message = {
    type,
    version: VERSION,
    token: config.token,
    targetId: config.targetId
  };
  if (type === SERVICE_BRIDGE_MESSAGES.FAILED) {
    message.reason = reason === "runtime" ? "runtime" : "startup";
  }
  return Object.freeze(message);
}

export function isTrustedServiceBridgeMessage(event, expected) {
  if (!expected || typeof expected.origin !== "string" || !expected.source ||
      typeof expected.token !== "string" || typeof expected.targetId !== "string") return false;
  if (event?.origin !== expected.origin || event?.source !== expected.source) return false;
  const data = event.data;
  return Boolean(
    data && typeof data === "object" && !Array.isArray(data) &&
    data.version === VERSION &&
    (data.type === SERVICE_BRIDGE_MESSAGES.READY || data.type === SERVICE_BRIDGE_MESSAGES.STARTED || data.type === SERVICE_BRIDGE_MESSAGES.COMPLETE || data.type === SERVICE_BRIDGE_MESSAGES.FAILED) &&
    data.token === expected.token &&
    data.targetId === expected.targetId &&
    (data.type !== SERVICE_BRIDGE_MESSAGES.FAILED || data.reason === "startup" || data.reason === "runtime")
  );
}

export function sendServiceBridgeMessage(targetWindow, targetOrigin, config, type, reason) {
  if (!targetWindow || typeof targetWindow.postMessage !== "function" ||
      typeof targetOrigin !== "string" || !targetOrigin) return false;
  try {
    targetWindow.postMessage(createServiceBridgeMessage(type, config, reason), targetOrigin);
    return true;
  } catch (_) {
    return false;
  }
}
