// Pure decisions for the order form; no network, storage, or DOM access.
export function briefImportDecision(draft, fields, allowedServices) {
  if (!draft) return "expired";
  if (!Array.isArray(allowedServices) || !allowedServices.includes(draft.service)) return "unavailable";
  if (fields.title || fields.details || (fields.service && fields.service !== draft.service)) return "existing";
  return "ready";
}

export function canApplyServiceSelection(selected, fields, allowedServices) {
  return Array.isArray(allowedServices) && allowedServices.includes(selected) &&
    !fields.service && !fields.title && !fields.details;
}

// A deliberate click may change an empty form's selection, never a written draft.
export function canChangeServiceSelection(selected, fields, allowedServices) {
  return Array.isArray(allowedServices) && allowedServices.includes(selected) &&
    !fields.title && !fields.details;
}

export function clearStoredBrief(getStorage, clearBrief) {
  try { return clearBrief(getStorage()) === true; }
  catch { return false; }
}
