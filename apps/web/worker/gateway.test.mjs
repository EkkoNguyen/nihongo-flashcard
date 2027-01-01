// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { proxy } from "./gateway.mjs";

const origin = "https://example.workers.dev";
const env = { OBOE_ORIGIN_SECRET: "testing-only".repeat(4) };
const request = (path, init) => new Request(origin + path, init);
describe("Cloudflare API gateway", () => {
  it("starts guest study without waiting for a sleeping API", async () => {
    const upstream = vi.fn();
    const res = await proxy(request("/api/auth/get-session"), env, upstream);
    expect(await res.json()).toBeNull();
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(upstream).not.toHaveBeenCalled();
  });
  it("blocks other origins, missing origin on writes and non-API paths", async () => {
    const upstream = vi.fn();
    for (const path of [
      "/internal/mail-check",
      "//attacker.example/api",
      "/api/../private",
      "/api/auth/delete-user",
      "/api/auth/%64elete-user",
    ]) {
      expect((await proxy(request(path), env, upstream)).status).toBe(404);
    }
    for (const headers of [
      {},
      { origin: "https://attacker.example" },
      { origin, "sec-fetch-site": "cross-site" },
    ]) {
      expect(
        (
          await proxy(
            request("/api/decks", { method: "POST", headers }),
            env,
            upstream,
          )
        ).status,
      ).toBe(403);
    }
    expect((await proxy(request("/api/decks"), {}, upstream)).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("uses the fixed HTTPS host, strips forged forwarding headers and preserves two cookies", async () => {
    const upstream = vi.fn(async () => {
      const headers = new Headers();
      headers.append("set-cookie", "a=1; Secure; HttpOnly");
      headers.append("set-cookie", "b=2; Secure; HttpOnly");
      return new Response("{}", { headers });
    });
    const req = request("/api/activation/complete?q=a", {
      method: "POST",
      body: "{}",
      headers: {
        origin,
        "cf-connecting-ip": "203.0.113.9",
        "x-oboe-origin": "forged",
        "x-oboe-ip": "forged",
        "x-forwarded-for": "forged",
        "x-forwarded-host": "evil.test",
        authorization: "untrusted",
        cookie: "__Secure-better-auth.session_token=abc",
        "content-type": "application/json",
      },
    });
    const res = await proxy(req, env, upstream);
    const [url, init] = upstream.mock.calls[0];
    expect(String(url)).toBe(
      "https://oboe-journey-api.onrender.com/api/activation/complete?q=a",
    );
    expect(init.redirect).toBe("manual");
    expect(init.headers.get("cookie")).toContain("session_token=abc");
    expect(init.headers.get("x-oboe-origin")).toBe(env.OBOE_ORIGIN_SECRET);
    expect(init.headers.get("x-oboe-ip")).toBe("203.0.113.9");
    for (const h of ["x-forwarded-for", "x-forwarded-host", "authorization"])
      expect(init.headers.has(h)).toBe(false);
    expect(res.headers.getSetCookie()).toHaveLength(2);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
  it("never retries an uncertain write or follows a foreign redirect", async () => {
    for (const fn of [
      async () => {
        throw new Error("provider details");
      },
      async () => Response.redirect("https://evil.test/"),
    ]) {
      const upstream = vi.fn(fn);
      const res = await proxy(
        request("/api/reviews", { method: "POST", headers: { origin } }),
        env,
        upstream,
      );
      expect(res.status).toBe(503);
      expect(await res.text()).not.toContain("provider");
      expect(upstream).toHaveBeenCalledTimes(1);
    }
  });
});
