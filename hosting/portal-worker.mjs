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
    // Temporary migration guard: keep live transactions on the proven legacy origin.
    const legacyRoute = url.pathname.match(/^\/(account|orders|moderator|dashboard)(?:\.html)?\/?$/i);
    if (!preview && legacyRoute) {
      const legacy = new URL("/" + legacyRoute[1].toLowerCase() + ".html", "https://veyrost.is-a.dev");
      legacy.search = url.search;
      return new Response(null, {
        status: 302,
        headers: { Location: legacy.href, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
      });
    }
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
