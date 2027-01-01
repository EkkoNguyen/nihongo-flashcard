import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createApp } from "./app.js";

describe("health route", () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it("keeps the hosted origin private and removes the gateway credential", async () => {
    const secret = "z".repeat(48);
    app = await createApp({ logger: false, originSecret: secret });
    app.get("/api/public-decks", async () => []);
    app.post("/api/private", async (req) => ({
      leaked: "x-oboe-origin" in req.headers,
    }));
    expect((await app.inject("/health")).statusCode).toBe(200);
    expect((await app.inject("/api/public-decks")).statusCode).toBe(200);
    for (const value of ["", "w".repeat(48), "á".repeat(48)]) {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/private",
            headers: { "x-oboe-origin": value },
          })
        ).statusCode,
      ).toBe(403);
    }
    const accepted = await app.inject({
      method: "POST",
      url: "/api/private",
      headers: { "x-oboe-origin": secret },
    });
    expect(accepted.json()).toEqual({ leaked: false });
    expect(accepted.headers["cache-control"]).toBe("private, no-store");
  });

  it("keeps liveness independent when the database is absent", async () => {
    app = await createApp({ logger: false });
    const ready = await app.inject("/ready");
    expect(ready.statusCode).toBe(503);
    expect(ready.json()).toEqual({ status: "unavailable" });
    expect(ready.headers["cache-control"]).toBe("no-store");
    expect((await app.inject("/health")).statusCode).toBe(200);
    for (const path of [
      "/api/decks",
      "/api/auth/get-session",
      "/api/public-decks",
    ]) {
      expect((await app.inject(path)).statusCode).toBe(404);
    }
  });

  it("returns service status and a timestamp", async () => {
    app = await createApp({
      logger: false,
      webOrigin: "http://localhost:5173",
    });
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "ok",
      service: "kotoba-loop-api",
    });
    expect(Date.parse(response.json().timestamp)).not.toBeNaN();
  });

  it("allows credentialed CORS only from the configured web origin", async () => {
    app = await createApp({
      logger: false,
      webOrigin: "http://localhost:5173",
    });

    const trusted = await app.inject({
      method: "GET",
      url: "/health",
      headers: { origin: "http://localhost:5173" },
    });
    const untrusted = await app.inject({
      method: "GET",
      url: "/health",
      headers: { origin: "https://untrusted.example" },
    });

    expect(trusted.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(trusted.headers["access-control-allow-credentials"]).toBe("true");
    expect(untrusted.headers["access-control-allow-origin"]).toBeUndefined();
    const preflight = await app.inject({
      method: "OPTIONS",
      url: "/api/decks/example",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "PATCH",
        "access-control-request-headers": "content-type",
      },
    });
    expect(preflight.headers["access-control-allow-methods"]).toContain(
      "PATCH",
    );
    expect(preflight.headers["access-control-allow-methods"]).toContain(
      "DELETE",
    );
    const blocked = await app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
      headers: { origin: "https://untrusted.example" },
    });
    expect(blocked.statusCode).toBe(403);
  });

  it("does not expose unexpected server error details", async () => {
    app = await createApp({ logger: false });
    app.get("/test-error", async () => {
      throw new Error("private implementation detail");
    });

    const response = await app.inject({ method: "GET", url: "/test-error" });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred.",
    });
  });
});
