// Text-only local export: no network, persistence, HTML parsing, or executable output.
export function formatPortableBrief({title, service, details, fields}, labels) {
  if (![title, ...fields].some(value => typeof value === "string" && value.trim())) return null;
  return [title.trim() && labels.title + ": " + title.trim(), service.trim() && labels.service + ": " + service.trim(), details.trim()].filter(Boolean).join("\n\n");
}
