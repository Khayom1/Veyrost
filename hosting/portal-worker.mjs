import { routes, storagePaths } from "./portal-routes.mjs";
import { allowedPortalAsset } from "./portal-assets.mjs";
import { protectedDocument, documentPolicy, sensitivePermissions, localBriefDocument, localBriefPolicy } from "./portal-security.mjs";

const apex = "veyrost.com";
const privatePage = /^\/(?:account|orders|dashboard|moderator|studio)(?:\.html)?\/?$/i;
const representationHeaders = ["range", "if-range", "if-none-match", "if-modified-since", "if-match", "if-unmodified-since"];


const utf8Types = new Set([
  "text/html", "text/plain", "text/css", "text/javascript", "application/javascript",
  "text/xml", "application/xml", "application/xhtml+xml", "image/svg+xml",
  "application/json", "application/ld+json", "application/manifest+json"
]);

function declareUtf8(headers) {
  const type = headers.get("Content-Type");
  if (!type) return;
  const first = type.indexOf(";");
  const essence = (first < 0 ? type : type.slice(0, first)).trim().toLowerCase();
  if (!utf8Types.has(essence)) return;
  // Preserve explicit parameters, including quoted semicolons and escaped quotes.
  // Only the reviewed deployment-owned textual assets receive a default encoding.
  let start = first + 1, quoted = false, escaped = false;
  for (let i = first < 0 ? type.length : start; i <= type.length; i++) {
    const char = type[i];
    if (escaped) { escaped = false; continue; }
    if (quoted && char === "\\") { escaped = true; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if ((!quoted && char === ";") || i === type.length) {
      if (/^\s*charset\s*=/i.test(type.slice(start, i))) return;
      start = i + 1;
    }
  }
  if (!quoted) headers.set("Content-Type", type + "; charset=utf-8");
}

function unavailable(request, headers) {
  const result = new Headers(headers);
  result.set("Cache-Control", "no-store");
  result.set("X-Robots-Tag", "noindex, nofollow");
  result.set("Retry-After", "60");
  result.set("Content-Type", "text/plain; charset=utf-8");
  result.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  result.set("X-Frame-Options", "DENY");
  result.set("Permissions-Policy", sensitivePermissions);
  result.set("Referrer-Policy", "no-referrer");
  return new Response(request.method === "HEAD" ? null : "VEYROST — temporarily unavailable. Please try again later.", { status: 503, headers: result });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const preview = ![apex, "www." + apex].includes(url.hostname);
    const path = url.pathname;
    const localBrief = localBriefDocument.test(path);
    const protectedPage = protectedDocument.test(path);
    const headers = new Headers({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'", "Referrer-Policy": privatePage.test(path) ? "no-referrer" : "strict-origin-when-cross-origin" });
    if (!preview && url.protocol==="https:") headers.set("Strict-Transport-Security","max-age=31536000");
    if (!privatePage.test(path)) headers.set("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=()");
    if (localBrief) {
      headers.set("Content-Security-Policy", localBriefPolicy);
      headers.set("Permissions-Policy", sensitivePermissions);
      headers.set("Referrer-Policy", "no-referrer");
    }
    if (preview || privatePage.test(path)) headers.set("X-Robots-Tag", "noindex, nofollow");
    // Keep old image links working, but retire that exact cached image from Search.
    if (path === "/assets/veyrost-emblem.png" && !preview) headers.set("X-Robots-Tag", "noindex");
    if (privatePage.test(path)) headers.set("Cache-Control", "private, no-store");
    // Older emails and OAuth clients may carry credentials in a fragment, invisible at the edge.
    const callback = path === "/account.html";
    const route = callback ? path : routes.get(path) ??
      (privatePage.test(path) ? path.toLowerCase().replace(/(?:\.html)?\/?$/, "") :
        storagePaths.has(path + "/") ? path + "/" :
        path.endsWith("/") && storagePaths.has(path.slice(0, -1)) ? path.slice(0, -1) : path);
    if (url.hostname === "www." + apex || route !== path) {
      if (!preview) url.host = apex;
      url.protocol = "https:";
      url.pathname = route;
      headers.set("Location", url.href);
      return new Response(null, { status: 308, headers });
    }
    // Browser callbacks are processed at the page URL. Static assets do not
    // need the query, session cookies or authorization headers.
    if (privatePage.test(path)) url.search="";
    url.pathname = storagePaths.get(path) ?? path;
    const assetRequest=(completeDocument=false)=>{
      const clean=new Headers(request.headers);
      for(const key of ["cookie","authorization","proxy-authorization","referer"])clean.delete(key);
      if(completeDocument)for(const key of representationHeaders)clean.delete(key);
      return new Request(url,{method:completeDocument?"GET":request.method,headers:clean});
    };
    if (url.pathname === "/404.html" || !allowedPortalAsset(url.pathname)) {
      url.pathname = "/404.html"; url.search = "";
      let missing;
      try { missing = await env.ASSETS.fetch(assetRequest()); } catch { /* Keep unknown routes 404 even if the error asset fails. */ }
      const result = new Headers(headers);
      result.set("Content-Type", "text/html; charset=utf-8");
      result.set("Cache-Control", "no-store");
      result.set("X-Robots-Tag", "noindex, nofollow");
      const body = missing?.status === 200 ? missing.body : "VEYROST — page not found.";
      if (missing?.status !== 200) try { await missing?.body?.cancel(); } catch { /* Discard provider errors. */ }
      return new Response(request.method === "HEAD" ? null : body, {status:404,headers:result});
    }
    // Hash the complete protected HTML for both GET and HEAD. Conditional or
    // partial representations must never bypass its computed script policy.
    let asset;
    try { asset = await env.ASSETS.fetch(assetRequest(protectedPage)); } catch { return unavailable(request, headers); }
    const htmlType = asset?.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() === "text/html";
    if (!asset || !(asset.ok || asset.status === 304) ||
        (protectedPage && (asset.status !== 200 || !htmlType || asset.headers.has("content-range")))) {
      try { await asset?.body?.cancel(); } catch { /* Never expose provider failure details. */ }
      return unavailable(request, headers);
    }
    let body = asset.body;
    const result = new Headers(asset.headers);
    // Keep multilingual plain-text public media material readable in browsers.
    if (path === "/press-kit.md" && asset.status === 200) {
      result.set("Content-Type", "text/plain; charset=utf-8");
    }
    declareUtf8(result);
    if (protectedPage) {
      result.set("Permissions-Policy", sensitivePermissions);
      try {
        body = await asset.text();
        result.set("Content-Security-Policy", await documentPolicy(body));
      } catch { return unavailable(request, headers); }
      for (const name of ["content-length","content-encoding","etag","last-modified","accept-ranges"]) result.delete(name);
    }
    for (const [name, value] of headers) if (name !== "content-security-policy" || !protectedPage) result.set(name, value);
    result.set("Referrer-Policy", privatePage.test(path) || localBrief ? "no-referrer" : "strict-origin-when-cross-origin");
    return new Response(request.method === "HEAD" ? null : body, { status: asset.status, headers: result });
  }
};
