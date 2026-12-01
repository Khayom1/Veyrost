export const LAYOUT_STORAGE_KEY = "veyrost:corporate-layout:v1";

const MAX_OFFSET = 10000;
const ID_PATTERN = /^[a-z0-9_-]{1,100}$/i;

function emptyLayout() {
  return Object.create(null);
}

function rounded(value) {
  return Math.round(value * 10) / 10;
}

function parseTranslate(value) {
  const parts = String(value || "").trim().split(/\s+/);
  const x = Number.parseFloat(parts[0]);
  const y = Number.parseFloat(parts[1]);
  return {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0
  };
}

export function readLayout(storage) {
  try {
    const raw = storage?.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return emptyLayout();

    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      parsed.version !== 1 ||
      !parsed.positions ||
      typeof parsed.positions !== "object" ||
      Array.isArray(parsed.positions)
    ) {
      return emptyLayout();
    }

    const positions = emptyLayout();
    for (const [id, point] of Object.entries(parsed.positions)) {
      if (!ID_PATTERN.test(id) || !point || typeof point !== "object") continue;
      const { x, y } = point;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (Math.abs(x) > MAX_OFFSET || Math.abs(y) > MAX_OFFSET) continue;
      positions[id] = { x: rounded(x), y: rounded(y) };
    }
    return positions;
  } catch {
    return emptyLayout();
  }
}

export function getLayoutOffset(positions, id) {
  if (!id || !positions || !Object.prototype.hasOwnProperty.call(positions, id)) {
    return { x: 0, y: 0 };
  }
  const point = positions[id];
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return { x: 0, y: 0 };
  }
  return { x: point.x, y: point.y };
}

export function saveLayout(storage, elements) {
  const positions = readLayout(storage);
  for (const element of elements || []) {
    const id = element?.dataset?.layoutId;
    if (typeof id !== "string" || !ID_PATTERN.test(id)) continue;

    const { x, y } = parseTranslate(element?.style?.translate);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (Math.abs(x) > MAX_OFFSET || Math.abs(y) > MAX_OFFSET) continue;

    if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) {
      delete positions[id];
    } else {
      positions[id] = { x: rounded(x), y: rounded(y) };
    }
  }

  try {
    storage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ version: 1, positions }));
    return true;
  } catch {
    return false;
  }
}
