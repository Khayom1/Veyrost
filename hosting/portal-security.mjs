// Browser policy for trusted static account documents. No user data is read or hashed.
export const protectedDocument = /^\/(?:account|orders|dashboard|moderator)(?:\.html)?\/?$/i;
export const basePolicy = "frame-ancestors 'self'; object-src 'none'; base-uri 'self'";
const api = "https://ausqyjwouxfkbnzbyogf.supabase.co";
const socket = "wss://ausqyjwouxfkbnzbyogf.supabase.co";
const captcha = "https://challenges.cloudflare.com";
const cdn = "https://cdn.jsdelivr.net";
export async function documentPolicy(html,path="") {
  const range=/^\/account(?:\.html)?\/?$/i.test(path)?" https://api.pwnedpasswords.com":"";
  const hashes = new Set();
  // The input is a deployment-owned static HTML asset, never customer-generated markup.
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(match[1])) continue;
    const bytes = new TextEncoder().encode(match[2].replace(/\r\n?/g,"\n"));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    hashes.add("'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'");
  }
  return [
    basePolicy,
    "default-src 'none'",
    "script-src 'self' " + cdn + " " + captcha + " " + [...hashes].join(" "),
    "script-src-attr 'none'",
    "connect-src 'self' " + api + " " + socket + " " + captcha + " " + cdn + range,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: " + captcha,
    "frame-src 'self' " + captcha,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "upgrade-insecure-requests"
  ].join("; ");
}
export const sensitivePermissions = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=()";

// The public brief builder is entirely local: no API, telemetry, inline scripts,
// or native form submissions are needed. Navigation to the order portal is explicit.
export const localBriefDocument = /^\/brief(?:-ru|-tg)?(?:\.html)?\/?$/i;
export const localBriefPolicy = [
  basePolicy,
  "default-src 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "form-action 'none'",
  "worker-src 'none'",
  "frame-src 'none'"
].join("; ");

// Help is a public static guide. Local search and template copy need no API or form submission.
export const localHelpDocument = /^\/help(?:-ru|-tg)?(?:\.html)?\/?$/i;
export const localHelpPolicy = localBriefPolicy;

// The status page makes only opt-in same-origin HEAD requests; no third-party APIs.
export const localStatusDocument = /^\/status(?:-ru|-tg)?(?:\.html)?\/?$/i;
export const localStatusPolicy = localBriefPolicy.replace("connect-src 'none'","connect-src 'self'");

// Privacy controls are local browser preferences; no provider requests or form submissions.
export const localPrivacyDocument = /^\/privacy(?:\.html)?\/?$/i;
export const localPrivacyPolicy = localBriefPolicy;
