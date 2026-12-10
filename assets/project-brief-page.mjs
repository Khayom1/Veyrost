import { formatProjectBrief, parseBriefService, saveProjectBrief, validateProjectBrief, createBriefRevision } from "./project-brief.mjs";
import { formatPortableBrief } from "./project-brief-export.mjs";

const form = document.querySelector("#brief-form");
const revision=createBriefRevision();let transferring=false;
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
const fieldLabel = field => {
  const label = field.labels[0].cloneNode(true);
  label.querySelectorAll('[aria-hidden="true"]').forEach(node => node.remove());
  return label.textContent.trim();
};
const labels = Object.fromEntries(fields.map(field => [field.id, fieldLabel(field)]));
labels.scope = fieldLabel(scope);
const requiredFields = [title, ...fields].filter(field => field.required);
const validationSummary = document.querySelector("#brief-validation-summary");
const errors = new Map(requiredFields.map(field => {
  const message = document.createElement("p");
  message.id = field.id + "-error";
  message.className = "brief-field-error";
  message.hidden = true;
  field.after(message);
  const describedBy = [field.getAttribute("aria-describedby"), message.id].filter(Boolean).join(" ");
  field.setAttribute("aria-describedby", describedBy);
  return [field, message];
}));
function validateField(field) {
  const minimum = Math.max(1, field.minLength);
  const invalid = field.value.trim().length < minimum;
  const message = errors.get(field);
  const text = invalid ? notice.dataset.short.replace("{min}", String(minimum)) : "";
  field.setCustomValidity(text);
  if (invalid) field.setAttribute("aria-invalid", "true");
  else field.removeAttribute("aria-invalid");
  message.textContent = text;
  message.hidden = !invalid;
  return !invalid;
}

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
  // Validate every required text field, including whitespace-only input.
  const invalid = requiredFields.filter(field => !validateField(field));
  validationSummary.hidden = invalid.length === 0;
  validationSummary.textContent = invalid.length ? notice.dataset.summary : "";
  if (invalid.length) {
    invalid[0].focus();
    return null;
  }
  if (!form.reportValidity()) return null;
  const draft = validateProjectBrief({ service: service.value, title: title.value, details: preview.value });
  if (!draft) notice.textContent = notice.dataset.complete;
  return draft;
}

form.addEventListener("input", event => {
  revision.invalidate();
  if (errors.has(event.target) && event.target.hasAttribute("aria-invalid")) validateField(event.target);
  if (requiredFields.every(field => !field.hasAttribute("aria-invalid"))) {
    validationSummary.hidden = true;
    validationSummary.textContent = "";
  }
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
  }, {title: fieldLabel(title), service: fieldLabel(service)});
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
  const stamp=revision.snapshot();
  const text = portableBrief();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    if(revision.current(stamp))notice.textContent = notice.dataset.copied;
  } catch {
    if(revision.current(stamp))showManualCopy(text);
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
  if(transferring)return;
  const draft = getBrief();
  if (!draft) return;
  let saved = false;
  try {
    saved = saveProjectBrief(sessionStorage, draft);
  } catch {
    // Accessing sessionStorage itself may be unavailable.
  }
  if (saved) {
    transferring=true;
    const locale = document.documentElement.lang;
    try {
      localStorage.setItem("veyrost-language", locale === "tg" ? "tj" : locale);
    } catch {
      // The brief can still transfer if the preference cannot be saved.
    }
    try{location.assign(manualOrder.href)}catch{transferring=false;manualOrder.hidden=false;notice.textContent=notice.dataset.unavailable;}
  } else {
    manualOrder.hidden = false;
    notice.textContent = notice.dataset.unavailable;
  }
});

// Preserve only the allowlisted service choice in localized URLs. Never put customer text in URLs.
for (const link of document.querySelectorAll(".languages a[hreflang]")) {
  link.addEventListener("click", event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.getAttribute("aria-current") === "page") { event.preventDefault(); return; }
    const hasText = [title, ...fields].some(field => field.value.trim());
    if (hasText && !window.confirm(notice.dataset.switch)) { event.preventDefault(); return; }
    const url = new URL(link.href);
    if (parseBriefService("?service=" + encodeURIComponent(service.value))) {
      url.searchParams.set("service", service.value);
    }
    event.preventDefault();
    location.assign(url.href);
  });
}

window.addEventListener("pagehide",()=>revision.invalidate());
window.addEventListener("pageshow",()=>{transferring=false});
updatePreview();
// Reserve the complete form layout before initialization; enable only after handlers are installed.
for (const control of form.querySelectorAll("[data-brief-pending]")) control.disabled = false;
