import application from "../application/index.mjs";

function plain(status, body) {
  return new Response(body, {
    status,
    headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "content-type": "text/plain; charset=utf-8" }
  });
}

export default {
  async scheduled(event, env, ctx) {
    if (env.APP_ENV === "staging" && env.AUTH_ACCESS_MODE === "owner-pilot")
      return application.scheduled(event, env, ctx);
  },
  async fetch(request, env, ctx) {
    const target = new URL(request.url);
    if (target.origin !== env.APP_ORIGIN || env.APP_ENV !== "staging" || env.AUTH_ACCESS_MODE !== "owner-pilot") {
      return plain(404, "Not found.");
    }
    const path = target.pathname;
    if (path.startsWith("/api/") || path.startsWith("/preview/") || path.startsWith("/share-preview/")) {
      return application.fetch(request, env, ctx);
    }
    if (["GET", "HEAD"].includes(request.method) && (path === "/" || path === "/app")) {
      return Response.redirect(new URL("/app/", target), 302);
    }
    return plain(404, "Not found.");
  }
};
