import { formatProjectBrief, parseBriefService, saveProjectBrief, validateProjectBrief } from "./project-brief.mjs";
import { formatPortableBrief } from "./project-brief-export.mjs";

const form = document.querySelector("#brief-form");
const service = document.querySelector("#brief-service");
const requestedService = parseBriefService(location.search);
if (requestedService && [...service.options].some(option => option.value === requestedService)) service.value = requestedService;
const title = document.querySelector("#brief-title");
const scope = document.querySelector("#brief-scope");
const scopeHint = document.querySelector("#brief-scope-hint");
const serviceHint = document.querySelector("#brief-service-hint");
const preview = document.querySelector("#brief-preview");
const notice = document.querySelector("#brief-status");
const manualOrder = document.querySelector("#brief-manual-order");
const fields = [...form.querySelectorAll("[data-brief-field]")];
const labels = Object.fromEntries(fields.map(field => [field.id, field.labels[0].textContent.trim()]));
labels.scope = scope.labels[0].textContent.trim();

function updatePreview() {
  scopeHint.textContent = scope.selectedOptions[0].dataset.hint;
  serviceHint.textContent = service.selectedOptions[0].dataset.hint;
  preview.value = formatProjectBrief(
    scope.selectedOptions[0].textContent.trim(),
    Object.fromEntries(fields.map(field => [field.id, field.value])),
    labels
  );
}

function getBrief() {
  updatePreview();
  // Whitespace alone also satisfies HTML's required attribute.
  for (const field of [title, ...fields]) {
    const minimum = Math.max(1, field.minLength);
    field.setCustomValidity(field.required && field.value.trim().length < minimum ? notice.dataset.complete : "");
  }
  if (!form.reportValidity()) return null;
  const draft = validateProjectBrief({ service: service.value, title: title.value, details: preview.value });
  if (!draft) notice.textContent = notice.dataset.complete;
  return draft;
}

form.addEventListener("input", event => {
  event.target.setCustomValidity?.("");
  notice.textContent = "";
  manualOrder.hidden = true;
  updatePreview();
});

function portableBrief() {
  updatePreview();
  const text = formatPortableBrief({
    title: title.value,
    service: service.selectedOptions[0].textContent,
    details: preview.value,
    fields: fields.map(field => field.value)
  }, {title: title.labels[0].textContent.trim(), service: service.labels[0].textContent.trim()});
  if (!text) notice.textContent = notice.dataset.empty;
  return text;
}

function showManualCopy(text) {
  preview.value = text;
  preview.focus();
  preview.select();
  notice.textContent = notice.dataset.manual;
}

document.querySelector("#brief-copy").addEventListener("click", async () => {
  const text = portableBrief();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    notice.textContent = notice.dataset.copied;
  } catch {
    showManualCopy(text);
  }
});

document.querySelector("#brief-download").addEventListener("click", () => {
  const text = portableBrief();
  if (!text) return;
  let url;
  try {
    url = URL.createObjectURL(new Blob([text], {type: "text/plain;charset=utf-8"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "veyrost-project-brief.txt";
    document.body.append(link);
    try { link.click(); } finally { link.remove(); }
    notice.textContent = notice.dataset.download;
  } catch {
    showManualCopy(text);
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
});

form.addEventListener("submit", event => {
  event.preventDefault();
  const draft = getBrief();
  if (!draft) return;
  let saved = false;
  try {
    saved = saveProjectBrief(sessionStorage, draft);
  } catch {
    // Accessing sessionStorage itself may be unavailable.
  }
  if (saved) {
    const locale = document.documentElement.lang;
    try {
      localStorage.setItem("veyrost-language", locale === "tg" ? "tj" : locale);
    } catch {
      // The brief can still transfer if the preference cannot be saved.
    }
    location.assign(manualOrder.href);
  } else {
    manualOrder.hidden = false;
    notice.textContent = notice.dataset.unavailable;
  }
});

updatePreview();
form.hidden = false;
