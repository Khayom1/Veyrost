import { routes, storagePaths } from "./portal-routes.mjs";
import { allowedPortalAsset } from "./portal-assets.mjs";
import { protectedDocument, documentPolicy, sensitivePermissions, localBriefDocument, localBriefPolicy } from "./portal-security.mjs";

const apex = "veyrost.com";
const privatePage = /^\/(?:account|orders|dashboard|moderator|studio)(?:\.html)?\/?$/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const preview = ![apex, "www." + apex].includes(url.hostname);
    const path = url.pathname;
    const localBrief = localBriefDocument.test(path);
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
    const assetRequest=()=>{
      const clean=new Headers(request.headers);
      for(const key of ["cookie","authorization","proxy-authorization","referer"])clean.delete(key);
      return new Request(url,{method:request.method,headers:clean});
    };
    if (url.pathname === "/404.html" || !allowedPortalAsset(url.pathname)) {
      url.pathname = "/404.html"; url.search = "";
      const missing = await env.ASSETS.fetch(assetRequest());
      const result = new Headers(headers);
      result.set("Content-Type", "text/html; charset=utf-8");
      result.set("Cache-Control", "no-store");
      result.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(request.method === "HEAD" ? null : missing.body, {status:404,headers:result});
    }
    const asset = await env.ASSETS.fetch(assetRequest());
    let body = asset.body;
    const result = new Headers(asset.headers);
    // Keep multilingual plain-text public media material readable in browsers.
    if (path === "/press-kit.md" && asset.status === 200) {
      result.set("Content-Type", "text/plain; charset=utf-8");
    }
    if (protectedDocument.test(path) && asset.status === 200 && /text\/html/i.test(result.get("content-type") || "")) {
      result.set("Permissions-Policy", sensitivePermissions);
      if (request.method === "GET") {
        const html = await asset.text();
        result.set("Content-Security-Policy", await documentPolicy(html));
        for (const name of ["content-length","content-encoding","etag","last-modified"]) result.delete(name);
        body = html;
      }
    }
    for (const [name, value] of headers) if (name !== "content-security-policy" || !(protectedDocument.test(path) && request.method === "GET" && asset.status === 200 && /text\/html/i.test(result.get("content-type") || ""))) result.set(name, value);
    result.set("Referrer-Policy", privatePage.test(path) || localBrief ? "no-referrer" : "strict-origin-when-cross-origin");
    return new Response(request.method === "HEAD" ? null : body, { status: asset.status, headers: result });
  }
};
