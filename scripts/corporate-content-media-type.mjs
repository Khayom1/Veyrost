// The corporate acceptance samples are deployment-owned UTF-8 text. Matching
// bytes alone is not enough when a response declares a different encoding.
export function corporateContentTypeReason(value, file) {
  if (typeof value !== "string" || value.length > 2048) return "MEDIA_TYPE_MISMATCH";
  const separator = value.indexOf(";");
  const essence = (separator < 0 ? value : value.slice(0, separator)).trim().toLowerCase();
  const permitted = file.endsWith(".html") ? ["text/html"] :
    file.endsWith(".txt") ? ["text/plain"] : ["text/javascript", "application/javascript"];
  if (!permitted.includes(essence)) return "MEDIA_TYPE_MISMATCH";
  if (separator < 0) return "CHARSET_MISMATCH";

  // Parse whole parameters, not occurrences of "charset=" inside quoted text.
  // Reject ambiguous duplicate names and malformed or combined header values.
  const parameter = /[ \t]*;[ \t]*([!#$%&'*+\-.^_`|~\da-z]+)[ \t]*=[ \t]*(?:"((?:[^"\\\r\n]|\\[^\r\n])*)"|([!#$%&'*+\-.^_`|~\da-z]+))[ \t]*/iy;
  const seen = new Set();
  let charset;
  let offset = separator;
  while (offset < value.length) {
    parameter.lastIndex = offset;
    const match = parameter.exec(value);
    if (!match) return "MEDIA_TYPE_MISMATCH";
    const name = match[1].toLowerCase();
    if (seen.has(name)) return "MEDIA_TYPE_MISMATCH";
    seen.add(name);
    if (name === "charset") charset = (match[2] === undefined ? match[3] : match[2].replace(/\\(.)/g, "$1")).toLowerCase();
    offset = parameter.lastIndex;
  }
  return charset === "utf-8" ? null : "CHARSET_MISMATCH";
}
