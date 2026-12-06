import { routes, storagePaths } from "./portal-routes.mjs";
import { allowedPortalAsset } from "./portal-assets.mjs";

const apex = "veyrost.com";
const privatePage = /^\/(?:account|orders|dashboard|moderator|developer-tools|studio)(?:\.html)?\/?$/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const preview = ![apex, "www." + apex].includes(url.hostname);
    const path = url.pathname;
    const headers = new Headers({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'", "Referrer-Policy": privatePage.test(path) ? "no-referrer" : "strict-origin-when-cross-origin" });
    if (preview || privatePage.test(path)) headers.set("X-Robots-Tag", "noindex, nofollow");
    if (privatePage.test(path)) headers.set("Cache-Control", "private, no-store");
    // Older emails and OAuth clients may carry credentials in a fragment, invisible at the edge.
    const callback = path === "/account.html";
    const route = callback ? path : routes.get(path) ??
      (privatePage.test(path) ? path.toLowerCase().replace(/(?:\.html)?\/?$/, "") :
        storagePaths.has(path + "/") ? path + "/" : path);
    if (url.hostname === "www." + apex || route !== path) {
      if (!preview) url.host = apex;
      url.protocol = "https:";
      url.pathname = route;
      headers.set("Location", url.href);
      return new Response(null, { status: 308, headers });
    }
    url.pathname = storagePaths.get(path) ?? path;
    if (!allowedPortalAsset(url.pathname)) {
      url.pathname = "/404.html"; url.search = "";
      const missing = await env.ASSETS.fetch(new Request(url, request));
      const result = new Headers(headers);
      result.set("Content-Type", "text/html; charset=utf-8");
      result.set("Cache-Control", "no-store");
      result.set("X-Robots-Tag", "noindex, nofollow");
      return new Response(request.method === "HEAD" ? null : missing.body, {status:404,headers:result});
    }
    const asset = await env.ASSETS.fetch(new Request(url, request));
    const result = new Headers(asset.headers);
    for (const [name, value] of headers) result.set(name, value);
    result.set("Referrer-Policy", privatePage.test(path) ? "no-referrer" : "strict-origin-when-cross-origin");
    return new Response(asset.body, { status: asset.status, headers: result });
  }
};
