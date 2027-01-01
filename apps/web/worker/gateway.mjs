const apiOrigin = "https://oboe-journey-api.onrender.com";
const authRoute =
  /^\/api\/auth\/(?:get-session|sign-in\/email|sign-up\/email|sign-out|update-user|change-password|revoke-other-sessions|send-verification-email|verify-email|request-password-reset|reset-password(?:\/[A-Za-z0-9_-]+)?)$/;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const fail = (status = 503) =>
  Response.json(
    { error: status === 503 ? "SERVICE_UNAVAILABLE" : "FORBIDDEN" },
    { status, headers: privateHeaders },
  );

// The browser never receives the credential that authenticates the Worker to Fastify.
export async function proxy(request, env, upstream = fetch) {
  const { origin, pathname, search } = new URL(request.url);
  if (
    (!pathname.startsWith("/api/") &&
      !["/ready", "/health"].includes(pathname)) ||
    /%2f|%5c|\/\//i.test(pathname) ||
    (pathname.startsWith("/api/auth/") && !authRoute.test(pathname))
  )
    return fail(404);
  const read = ["GET", "HEAD"].includes(request.method);
  const source = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (
    (!read && source !== origin) ||
    (source && source !== origin) ||
    (!read && site && site !== "same-origin")
  )
    return fail(403);
  if (!read && !["POST", "PATCH", "DELETE"].includes(request.method))
    return fail(405);
  if (!env.OBOE_ORIGIN_SECRET) return fail();
  const cookies = request.headers.get("cookie") ?? "";
  if (
    request.method === "GET" &&
    pathname === "/api/auth/get-session" &&
    !/(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(cookies)
  ) {
    return Response.json(null, { headers: privateHeaders });
  }
  const headers = new Headers();
  for (const name of [
    "accept",
    "content-type",
    "cookie",
    "origin",
    "user-agent",
    "range",
    "accept-language",
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) headers.set("x-oboe-ip", ip);
  headers.set("x-oboe-origin", env.OBOE_ORIGIN_SECRET);
  try {
    const result = await upstream(apiOrigin + pathname + search, {
      method: request.method,
      headers,
      body: read ? undefined : request.body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(90000),
    });
    if (result.status >= 300 && result.status < 400) {
      const target = result.headers.get("location");
      if (!target || new URL(target, origin).origin !== origin) return fail();
    }
    const response = new Response(result.body, result);
    for (const [key, value] of Object.entries(privateHeaders))
      response.headers.set(key, value);
    response.headers.delete("x-oboe-origin");
    return response;
  } catch {
    return fail();
  }
}
export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (
      pathname.startsWith("/api/") ||
      pathname === "/health" ||
      pathname === "/ready"
    )
      return proxy(request, env);
    return env.ASSETS.fetch(request);
  },
};
