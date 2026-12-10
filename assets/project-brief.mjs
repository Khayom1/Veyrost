export const BRIEF_STORAGE_KEY = "veyrost-project-brief:v1";
export const BRIEF_TTL_MS = 60 * 60 * 1000;
const services = new Set(["website", "web_app", "mobile_app", "telegram_bot", "automation_ai", "design", "audit", "other"]);

// Query input can only select an existing service; never populate user text or submit a request.
export function parseBriefService(search) {
  if (typeof search !== "string" || search.length > 2048) return null;
  const values = new URLSearchParams(search).getAll("service");
  return values.length === 1 && services.has(values[0]) ? values[0] : null;
}

export function validateProjectBrief(value) {
  if (!value || !services.has(value.service) || typeof value.title !== "string" || typeof value.details !== "string") return null;
  const title = value.title.trim();
  const details = value.details.trim();
  if (title.length < 3 || title.length > 140 || details.length < 30 || details.length > 5000 || /[\u0000-\u001f\u007f]/u.test(title) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(details)) return null;
  return { service: value.service, title, details };
}

export function formatProjectBrief(scope, fields, labels) {
  const sections = [scope && labels.scope + ": " + scope];
  for (const [key, value] of Object.entries(fields)) {
    if (value.trim()) sections.push(labels[key] + ":\n" + value.trim());
  }
  return sections.filter(Boolean).join("\n\n");
}

export function saveProjectBrief(storage, draft, now = Date.now()) {
  const data = validateProjectBrief(draft);
  if (!data || !Number.isFinite(now)) return false;
  try {
    const serialized=JSON.stringify({ ...data, createdAt: now });
    storage.setItem(BRIEF_STORAGE_KEY, serialized);
    return storage.getItem(BRIEF_STORAGE_KEY)===serialized;
  } catch {
    return false;
  }
}

export function readProjectBrief(storage, now = Date.now()) {
  if (!Number.isFinite(now)) return null;
  try {
    const raw = storage.getItem(BRIEF_STORAGE_KEY);
    if (!raw) return null;
    const draft = raw.length <= 32000 ? JSON.parse(raw) : null;
    const result = validateProjectBrief(draft);
    if (result && Number.isFinite(draft.createdAt) && draft.createdAt <= now && now - draft.createdAt < BRIEF_TTL_MS) return result;
  } catch {
    // Storage can be unavailable or contain stale data.
  }
  clearProjectBrief(storage);
  return null;
}

export function clearProjectBrief(storage) {
  try {
    storage.removeItem(BRIEF_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

// A stale asynchronous copy must not replace a newer preview or report success for edited text.
export function createBriefRevision(){let revision=0;return {invalidate(){revision++},snapshot(){return revision},current(value){return value===revision}}}
