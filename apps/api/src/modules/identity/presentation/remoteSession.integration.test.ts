import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";

describeApi("remote session sign-out", () => {
  const fixture = useTestApp();
  const origin = "http://localhost:5173";
  async function register() {
    const email = `${randomUUID()}@example.test`;
    const password = randomUUID();
    async function login(create = false) {
      const response = await fixture.register({
        method: "POST",
        url: create ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email",
        headers: { origin },
        payload: create
          ? { name: "Learner", email, password }
          : { email, password },
      });
      expect(response.statusCode).toBe(200);
      const cookie = response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
      return { origin, cookie };
    }
    return { manager: await login(true), login };
  }
  type Headers = Awaited<ReturnType<typeof register>>["manager"];
  function decks(headers: Headers) {
    return fixture.app.inject({ method: "GET", url: "/api/decks", headers });
  }
  async function session(headers: Headers) {
    const response = await fixture.app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers,
    });
    expect(response.statusCode).toBe(200);
    return response.json<{ session: { token: string } } | null>();
  }
  async function revoke(headers: Headers, token?: string) {
    const response = await fixture.app.inject({
      method: "POST",
      url: token
        ? "/api/auth/revoke-session"
        : "/api/auth/revoke-other-sessions",
      headers,
      payload: token ? { token } : {},
    });
    expect(response.statusCode).toBe(200);
  }

  it("rejects private reads and card writes from the ended session and preserves the replacement", async () => {
    const { manager, login } = await register();
    const phone = await login();
    const tablet = await login();
    const token = (await session(phone))?.session.token;
    if (!token) throw new Error("Missing session for the test device");
    const created = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: manager,
      payload: { title: "N5" },
    });
    expect(created.statusCode).toBe(201);
    const deckId = created.json<{ id: string }>().id;
    expect((await decks(phone)).statusCode).toBe(200);
    await revoke(manager, token);
    expect(await session(phone)).toBeNull();
    expect((await decks(phone)).statusCode).toBe(401);
    const write = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: phone,
      payload: { japanese: "学校", meaning: "Trường học" },
    });
    expect(write.statusCode).toBe(401);
    expect(
      await fixture.db.collection("cards").countDocuments({ deckId }),
    ).toBe(0);
    const replacement = await login();
    await revoke(manager, token);
    for (const active of [manager, tablet, replacement])
      expect((await decks(active)).statusCode).toBe(200);
  });

  it("signs out all other sessions of just the managing account", async () => {
    const { manager, login } = await register();
    const phone = await login();
    const tablet = await login();
    const other = await register();
    await revoke(manager);
    for (const ended of [phone, tablet])
      expect((await decks(ended)).statusCode).toBe(401);
    for (const active of [manager, other.manager])
      expect((await decks(active)).statusCode).toBe(200);
  });
});
