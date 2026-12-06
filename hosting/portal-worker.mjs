const productionHost = "veyrost.com";
const indexRoutes = new Map([["/", "/index.html"], ["/3d/", "/3d/index.html"], ["/add-cars/", "/add-cars/index.html"]]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === "www." + productionHost) {
      url.hostname = productionHost;
      url.protocol = "https:";
      return Response.redirect(url, 308);
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const preview = url.hostname !== productionHost;
    const assetPath = indexRoutes.get(url.pathname);
    if (assetPath) url.pathname = assetPath;
    const asset = await env.ASSETS.fetch(new Request(url, request));
    const headers = new Headers(asset.headers);
    if (preview) headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }
};
