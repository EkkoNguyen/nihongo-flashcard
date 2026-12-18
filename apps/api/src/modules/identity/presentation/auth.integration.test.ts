import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
describeApi("auth API", () => {
  const fixture = useTestApp();
  it("registers, retrieves a session, and signs out", async () => {
    const headers = { origin: "http://localhost:5173" };
    const signup = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload: {
        name: "Learner",
        email: "learner@example.test",
        password: "testing-password-123",
      },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const session = await fixture.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { ...headers, cookie },
    });
    expect(session.json().user.email).toBe("learner@example.test");
    const logout = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { ...headers, cookie },
    });
    expect(logout.statusCode).toBe(200);
    const after = await fixture.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { ...headers, cookie },
    });
    expect(after.json()).toBeNull();
    const signin = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: {
        email: "learner@example.test",
        password: "testing-password-123",
      },
    });
    expect(signin.statusCode).toBe(200);
    const invalid = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: { email: "learner@example.test", password: "wrong-password" },
    });
    expect(invalid.statusCode).toBe(401);
  });

  it("identifies an existing email when a learner signs up twice", async () => {
    const payload = {
      name: "Learner",
      email: `${randomUUID()}@example.test`,
      password: "testing-password-123",
    };
    const headers = { origin: "http://localhost:5173" };
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          headers,
          payload,
        })
      ).statusCode,
    ).toBe(200);
    const duplicate = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload,
    });
    expect(duplicate.statusCode).toBe(422);
    expect(duplicate.json().code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
  });

  it("rejects an expired session", async () => {
    const origin = "http://localhost:5173";
    const signup = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin },
      payload: {
        name: "Learner",
        email: "expired@example.test",
        password: "testing-password-123",
      },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    await fixture.db
      .collection("session")
      .updateMany({}, { $set: { expiresAt: new Date(0) } });
    const result = await fixture.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { origin, cookie },
    });
    expect(result.json()).toBeNull();
  });

  it("requires the current password to change credentials", async () => {
    const headers = { origin: "http://localhost:5173" };
    const email = "security@example.test";
    const signup = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload: { name: "Learner", email, password: "testing-password-123" },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const change = (currentPassword: string) =>
      fixture.app.inject({
        method: "POST",
        url: "/api/auth/change-password",
        headers: { ...headers, cookie },
        payload: {
          currentPassword,
          newPassword: "new-testing-password-456",
          revokeOtherSessions: true,
        },
      });
    expect((await change("incorrect-password")).statusCode).not.toBe(200);
    expect((await change("testing-password-123")).statusCode).toBe(200);
    const login = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: { email, password: "new-testing-password-456" },
    });
    expect(login.statusCode).toBe(200);
  });

  it("verifies an email through the provider link", async () => {
    const { createAuth } = await import("./auth.js");
    const { createApp } = await import("../../../app.js");
    let verificationUrl = "";
    const db = fixture.db;
    const verificationApp = await createApp({
      auth: createAuth(
        db,
        async () => {},
        async ({ url }) => {
          verificationUrl = url;
        },
      ),
      db,
      logger: false,
    });
    try {
      const signup = await verificationApp.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin: "http://localhost:5173" },
        payload: {
          name: "Verify",
          email: "verify@example.test",
          password: "testing-password-123",
        },
      });
      expect(signup.statusCode).toBe(200);
      await vi.waitFor(() => expect(verificationUrl).not.toBe(""));
      const link = new URL(verificationUrl);
      expect(link.searchParams.get("callbackURL")).toBe(
        "http://localhost:5173",
      );
      const response = await verificationApp.inject({
        method: "GET",
        url: link.pathname + link.search,
      });
      expect([200, 302]).toContain(response.statusCode);
      const user = await db
        .collection("user")
        .findOne({ email: "verify@example.test" });
      expect(user?.emailVerified).toBe(true);
    } finally {
      await verificationApp.close();
    }
  });

  it("serializes concurrent resets using different links for the same account", async () => {
    const headers = { origin: "http://localhost:5173" };
    const email = "parallel-reset@example.test";
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          headers,
          payload: { name: "Learner", email, password: "testing-password-123" },
        })
      ).statusCode,
    ).toBe(200);
    const tokens: string[] = [];
    for (let i = 0; i < 2; i++) {
      fixture.recoveryUrl = "";
      expect(
        (
          await fixture.app.inject({
            method: "POST",
            url: "/api/auth/request-password-reset",
            headers,
            payload: {
              email,
              redirectTo: "http://localhost:5173/reset-password",
            },
          })
        ).statusCode,
      ).toBe(200);
      await vi.waitFor(() => expect(fixture.recoveryUrl).not.toBe(""));
      tokens.push(new URL(fixture.recoveryUrl).pathname.split("/").at(-1)!);
    }
    const responses = await Promise.all(
      tokens.map((token, index) =>
        fixture.app.inject({
          method: "POST",
          url: "/api/auth/reset-password",
          headers,
          payload: { token, newPassword: `new-password-${index}-123` },
        }),
      ),
    );
    expect(
      responses.filter((response) => response.statusCode === 200),
    ).toHaveLength(1);
    const loser = responses.findIndex(
      (response) => response.statusCode !== 200,
    );
    const retry = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/reset-password",
      headers,
      payload: { token: tokens[loser], newPassword: "another-password-123" },
    });
    expect(retry.statusCode).not.toBe(200);
  });

  it("uses a one-time recovery link and revokes sessions", async () => {
    const headers = { origin: "http://localhost:5173" };
    const email = "recovery@example.test";
    const signup = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload: { name: "Learner", email, password: "testing-password-123" },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    fixture.recoveryUrl = "";
    const recovery = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      headers,
      payload: { email, redirectTo: "http://localhost:5173/reset-password" },
    });
    expect(recovery.statusCode).toBe(200);
    await vi.waitFor(() => expect(fixture.recoveryUrl).not.toBe(""));
    const token = new URL(fixture.recoveryUrl).pathname.split("/").at(-1);
    expect(token).toBeTruthy();
    fixture.recoveryUrl = "";
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: "/api/auth/request-password-reset",
          headers,
          payload: {
            email,
            redirectTo: "http://localhost:5173/reset-password",
          },
        })
      ).statusCode,
    ).toBe(200);
    await vi.waitFor(() => expect(fixture.recoveryUrl).not.toBe(""));
    const otherToken = new URL(fixture.recoveryUrl).pathname.split("/").at(-1);
    const reset = () =>
      fixture.app.inject({
        method: "POST",
        url: "/api/auth/reset-password",
        headers,
        payload: { token, newPassword: "new-recovery-password-456" },
      });
    expect((await reset()).statusCode).toBe(200);
    expect((await reset()).statusCode).not.toBe(200);
    const otherLink = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/reset-password",
      headers,
      payload: { token: otherToken, newPassword: "another-password-456" },
    });
    expect(otherLink.statusCode).not.toBe(200);
    const session = await fixture.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { ...headers, cookie },
    });
    expect(session.json()).toBeNull();
    const login = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: { email, password: "new-recovery-password-456" },
    });
    expect(login.statusCode).toBe(200);
  });

  it.each([
    ["GET", "/api/decks"],
    ["GET", "/api/decks/example/cards"],
    ["POST", "/api/decks/example/import"],
    ["GET", "/api/decks/example/cards/c/audio"],
    ["GET", "/api/decks/example/cards/c/image"],
    ["POST", "/api/public-decks/example/copy"],
    ["POST", "/api/public-decks/example/reports"],
    ["GET", "/api/study-settings"],
    ["GET", "/api/study-plan"],
    ["GET", "/api/reviews"],
    ["GET", "/api/decks/example/queue"],
    ["GET", "/api/decks/example/session"],
    ["POST", "/api/decks/example/cards/c/reviews"],
  ] as const)("requires a session for %s %s", async (method, url) => {
    const result = await fixture.app.inject({ method, url });
    expect(result.statusCode).toBe(401);
    expect(result.json()).toEqual({ error: "UNAUTHORIZED" });
  });
});
