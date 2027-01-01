import { localizedBaseDecks, starterCardId } from "@nihongo/shared";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
import { ensureActivationStorage } from "../../../db/schema.js";

describeApi("new account activation", () => {
  const f = useTestApp();
  it("ensures expiring and unique activation indexes across restarts", async () => {
    await ensureActivationStorage(f.db);
    await ensureActivationStorage(f.db);
    const indexes = await f.db.collection("activationRequests").indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "activation_expiry",
          expireAfterSeconds: 0,
        }),
        expect.objectContaining({
          name: "activation_request_id",
          unique: true,
          sparse: true,
        }),
      ]),
    );
  });
  const headers = { origin: "http://localhost:5173" };
  const password = "testing-password-123";
  const send = (url: string, payload: object) =>
    f.app.inject({ url, method: "POST", headers, payload });
  const start = async (email: string) => {
    const pending = await send("/api/auth/sign-up/email", {
      email,
      password,
      name: "Learner",
    });
    expect(pending.statusCode).toBe(202);
    expect(pending.cookies).toHaveLength(0);
    expect(pending.json().preview).toBeUndefined();
    const { id } = pending.json();
    const mail = f.mail.get(email)!;
    return {
      id,
      code: mail.code,
      link: new URL(mail.url).hash.slice("#activate=".length),
    };
  };
  it("backs off on failed delivery, preserving the last code without disclosing provider details", async () => {
    const email = randomUUID() + "@example.test";
    const original = await start(email);
    await f.db
      .collection("activationRequests")
      .updateOne({ id: original.id }, { $set: { retryAt: new Date(0) } });
    f.failDelivery.add(email);
    const failure = await send("/api/activation/resend", { id: original.id });
    expect(failure.statusCode).toBe(503);
    expect(failure.json()).toEqual({
      error: "MAIL_UNAVAILABLE",
      retryAt: expect.any(String),
    });
    expect(failure.headers["retry-after"]).toBe("60");
    expect(
      (await send("/api/activation/resend", { id: original.id })).statusCode,
    ).toBe(429);
    expect(
      (
        await send("/api/activation/complete", {
          id: original.id,
          code: original.code,
          password,
        })
      ).statusCode,
    ).toBe(200);
    const second = randomUUID() + "@example.test";
    f.failDelivery.add(second);
    const attempt = () =>
      send("/api/auth/sign-up/email", { name: "Learner", email: second });
    expect((await attempt()).statusCode).toBe(503);
    expect((await attempt()).statusCode).toBe(429);
    expect(await f.db.collection("user").findOne({ email: second })).toBeNull();
  });
  it("creates no member until proof and only accepts one of code and link", async () => {
    const email = randomUUID() + "@example.test";
    const { id, code, link } = await start(email);
    expect(await f.db.collection("user").findOne({ email })).toBeNull();
    expect(
      (await send("/api/auth/sign-in/email", { email, password })).cookies,
    ).toHaveLength(0);
    expect((await f.app.inject({ url: "/api/decks" })).statusCode).toBe(401);
    const results = await Promise.all(
      [{ code }, { link }].map((proof) =>
        send("/api/activation/complete", { id, password, ...proof }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const success = results.find((r) => r.statusCode === 200)!;
    expect(success.cookies.length).toBeGreaterThan(0);
    expect(
      await f.db
        .collection("user")
        .countDocuments({ email, emailVerified: true }),
    ).toBe(1);
    expect(
      (await send("/api/activation/complete", { id, password, code })).cookies,
    ).toHaveLength(0);
  });
  it("limits resends and attempts, expires codes and invalidates both proofs on cancel", async () => {
    const email = randomUUID() + "@example.test";
    const { id, link, code } = await start(email);
    expect((await send("/api/activation/resend", { id })).statusCode).toBe(429);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++)
      expect(
        (await send("/api/activation/complete", { id, password, code: wrong }))
          .statusCode,
      ).toBe(400);
    expect(
      (await send("/api/activation/complete", { id, password, code }))
        .statusCode,
    ).toBe(400);
    expect((await send("/api/activation/cancel", { id })).statusCode).toBe(204);
    expect(
      (await send("/api/activation/complete", { id, password, link }))
        .statusCode,
    ).toBe(409);
    expect(await f.db.collection("user").findOne({ email })).toBeNull();
  });

  it("rotates proofs on resend and rejects expired requests", async () => {
    const email = randomUUID() + "@example.test";
    const { id, code, link } = await start(email);
    const requests = f.db.collection("activationRequests");
    const status = (await send("/api/activation/status", { id })).json();
    expect(status).not.toHaveProperty("preview");
    expect(status).not.toHaveProperty("codeDigest");
    await requests.updateOne(
      { id },
      { $set: { codeUntil: new Date(0), retryAt: new Date(0) } },
    );
    expect(
      (await send("/api/activation/complete", { id, code, password }))
        .statusCode,
    ).toBe(400);
    const resent = await send("/api/activation/resend", { id });
    expect(resent.statusCode).toBe(202);
    const next = resent.json().id;
    expect(next).not.toBe(id);
    for (const proof of [{ code }, { link }])
      expect(
        (await send("/api/activation/complete", { id, password, ...proof }))
          .statusCode,
      ).toBe(409);
    const { url } = f.mail.get(email)!;
    await requests.updateOne(
      { id: next },
      { $set: { expiresAt: new Date(0) } },
    );
    expect(
      (
        await send("/api/activation/complete", {
          id: next,
          password,
          link: new URL(url).hash.split("=")[1],
        })
      ).statusCode,
    ).toBe(409);
    expect(await f.db.collection("user").findOne({ email })).toBeNull();
  });
  it("keeps an existing member private until proof and never changes their credentials", async () => {
    const email = randomUUID() + "@example.test";
    const { id, code } = await start(email);
    expect(
      (await send("/api/activation/complete", { id, code, password }))
        .statusCode,
    ).toBe(200);
    await f.db
      .collection("activationRequests")
      .updateOne({ id }, { $set: { retryAt: new Date(0) } });
    const second = await start(email);
    const conflict = await send("/api/activation/complete", {
      id: second.id,
      link: second.link,
      password: "another-password",
    });
    expect(conflict.statusCode).toBe(422);
    expect(conflict.cookies).toHaveLength(0);
    expect(
      (await send("/api/auth/sign-in/email", { email, password })).statusCode,
    ).toBe(200);
    expect(await f.db.collection("user").countDocuments({ email })).toBe(1);
  });
  it("rejects invalid guest content before activation and imports each starter only once", async () => {
    const email = randomUUID() + "@example.test";
    const { id, code } = await start(email);
    const journeyId = randomUUID();
    const sessions = localizedBaseDecks("vi")
      .slice(0, 2)
      .map((d) => ({
        journeyId,
        sessionId: randomUUID(),
        deckId: d.id,
        orderedCardIds: d.cards.map((c) => starterCardId(d.id, c)),
        cursor: 1,
        mode: "meaning",
      }));
    const complete = (rows: typeof sessions) =>
      send("/api/activation/complete", {
        id,
        code,
        password,
        handoff: { locale: "vi", sessions: rows },
      });
    expect((await complete([sessions[0], sessions[0]])).statusCode).toBe(400);
    expect(await f.db.collection("user").findOne({ email })).toBeNull();
    expect(
      (
        await complete([
          sessions[0],
          { ...sessions[1], sessionId: sessions[0].sessionId },
        ])
      ).statusCode,
    ).toBe(400);
    const response = await complete(sessions);
    expect(response.statusCode).toBe(200);
    const userId = response.json().user.id;
    expect((await complete(sessions)).statusCode).toBe(409);
    expect(
      await f.db.collection("decks").countDocuments({ ownerId: userId }),
    ).toBe(2);
    expect(
      await f.db.collection("studySessions").countDocuments({ userId }),
    ).toBe(2);
    expect(await f.db.collection("reviewLogs").countDocuments({ userId })).toBe(
      0,
    );
  });

  it("binds comparison to the signed-in account and imports only once across retries and tabs", async () => {
    const email = randomUUID() + "@example.test";
    const signup = await f.register({
      url: "/api/auth/sign-up/email",
      method: "POST",
      headers,
      payload: { name: "Learner", email, password },
    });
    const cookie = signup.cookies
      .map(({ name, value }) => name + "=" + value)
      .join("; ");
    const userId = signup.json().user.id;
    const d = localizedBaseDecks("vi")[0];
    const session = {
      journeyId: randomUUID(),
      sessionId: randomUUID(),
      deckId: d.id,
      orderedCardIds: d.cards.map((c) => starterCardId(d.id, c)),
      cursor: 1,
      mode: "meaning",
    };
    const url = "/api/study/guest-transfer";
    const body = {
      action: "merge",
      locale: "vi",
      accountId: userId,
      sessions: [session],
    };
    const transfer = (change: object = {}) =>
      f.app.inject({
        url,
        method: "POST",
        headers: { ...headers, cookie },
        payload: { ...body, ...change },
      });
    expect((await send(url, body)).statusCode).toBe(401);
    expect((await transfer({ accountId: randomUUID() })).statusCode).toBe(409);
    expect(
      (await transfer({ sessions: [{ ...session, cursor: 9999 }] })).statusCode,
    ).toBe(400);
    expect((await transfer({ action: "compare" })).json()).toMatchObject({
      total: 0,
      rows: [{ existing: false, seen: 1 }],
    });
    const results = await Promise.all([transfer(), transfer()]);
    expect(results.some((r) => r.statusCode === 200)).toBe(true);
    expect(results.every((r) => [200, 409].includes(r.statusCode))).toBe(true);
    expect((await transfer()).json().accepted).toEqual([session.sessionId]);
    expect(
      (await transfer({ sessions: [{ ...session, cursor: 2 }] })).json()
        .accepted,
    ).toEqual([]);
    expect(
      (
        await transfer({ sessions: [{ ...session, sessionId: randomUUID() }] })
      ).json().accepted,
    ).toEqual([]);
    expect((await transfer({ action: "compare" })).json()).toMatchObject({
      total: 1,
      rows: [{ existing: true, imported: true }],
    });
    expect(
      await f.db.collection("decks").countDocuments({ ownerId: userId }),
    ).toBe(1);
    expect(
      await f.db.collection("studySessions").countDocuments({ userId }),
    ).toBe(1);
    expect(await f.db.collection("reviewLogs").countDocuments({ userId })).toBe(
      0,
    );
  });
});
