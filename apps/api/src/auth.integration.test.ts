import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MongoClient } from "mongodb";
import type { FastifyInstance } from "fastify";

const mongoUri = process.env.MVP_TEST_MONGODB_URI;
if (
  mongoUri &&
  !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:27017)?\/?$/.test(mongoUri)
) {
  throw new Error("MVP integration tests require the local MongoDB instance.");
}

describe.skipIf(!mongoUri)("account sessions", () => {
  const databaseName = `mvp_${randomUUID().replaceAll("-", "")}_test`;
  let client: MongoClient;
  let app: FastifyInstance;
  let recoveryUrl = "";
  const media = new Map<string, Buffer>();

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET =
      "local-test-only-secret-12345678901234567890";
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    process.env.WEB_ORIGIN = "http://localhost:5173";
    client = new MongoClient(mongoUri!);
    await client.connect();
    const { createAuth } = await import("./auth.js");
    const { createApp } = await import("./app.js");
    const { setupProductCollections } = await import("./db/schema.js");
    const db = client.db(databaseName);
    await setupProductCollections(db);
    app = await createApp({
      auth: createAuth(db, async ({ url }) => {
        recoveryUrl = url;
      }),
      db,
      mediaStore: {
        async put(data) {
          const key = randomUUID();
          media.set(key, data);
          return key;
        },
        async get(key) {
          const data = media.get(key);
          if (!data) throw new Error("Missing audio");
          return data;
        },
        async delete(key) {
          media.delete(key);
        },
      },
      logger: false,
    });
  });

  afterAll(async () => {
    await app?.close();
    if (client) {
      await client.db(databaseName).dropDatabase();
      await client.close();
    }
  });

  it("registers, retrieves a session, and signs out", async () => {
    const headers = { origin: "http://localhost:5173" };
    const signup = await app.inject({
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
    const session = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { ...headers, cookie },
    });
    expect(session.json().user.email).toBe("learner@example.test");
    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { ...headers, cookie },
    });
    expect(logout.statusCode).toBe(200);
    const after = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { ...headers, cookie },
    });
    expect(after.json()).toBeNull();
    const signin = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: {
        email: "learner@example.test",
        password: "testing-password-123",
      },
    });
    expect(signin.statusCode).toBe(200);
    const invalid = await app.inject({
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
        await app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          headers,
          payload,
        })
      ).statusCode,
    ).toBe(200);
    const duplicate = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload,
    });
    expect(duplicate.statusCode).toBe(422);
    expect(duplicate.json().code).toBe("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
  });

  it("restricts decks and cards to their owner", async () => {
    const origin = "http://localhost:5173";
    const register = async (email: string) => {
      const result = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin },
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(result.statusCode).toBe(200);
      return result.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("owner@example.test");
    const other = await register("other@example.test");
    const createDeck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "N5" },
    });
    expect(createDeck.statusCode).toBe(201);
    const deckId = createDeck.json().id as string;
    const createCard = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    expect(createCard.statusCode).toBe(201);
    const cardId = createCard.json().id as string;
    await client
      .db(databaseName)
      .collection<{ _id: string }>("cards")
      .updateOne(
        { _id: cardId },
        { $set: { "content.legacyField": "preserved" } },
      );
    const updated = await app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
      payload: {
        japanese: "水",
        meaning: "nước",
        example: "水を飲む",
        translation: "uống nước",
        notes: "danh từ",
      },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({
      example: "水を飲む",
      translation: "uống nước",
      notes: "danh từ",
      legacyField: "preserved",
    });
    for (const method of ["GET", "POST", "DELETE"] as const) {
      const result = await app.inject({
        method,
        url:
          method === "GET" || method === "POST"
            ? `/api/decks/${deckId}/cards`
            : `/api/decks/${deckId}`,
        headers: { cookie: other },
        ...(method === "POST"
          ? { payload: { japanese: "猫", meaning: "mèo" } }
          : {}),
      });
      expect(result.statusCode).toBe(404);
    }
    const denied = await app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: other },
      payload: { japanese: "猫", meaning: "mèo" },
    });
    expect(denied.statusCode).toBe(404);
    const ownerCards = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
    });
    expect(ownerCards.json()).toMatchObject([
      { id: cardId, japanese: "水", meaning: "nước" },
    ]);
  });

  it("rejects an expired session", async () => {
    const origin = "http://localhost:5173";
    const signup = await app.inject({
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
    await client
      .db(databaseName)
      .collection("session")
      .updateMany({}, { $set: { expiresAt: new Date(0) } });
    const result = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { origin, cookie },
    });
    expect(result.json()).toBeNull();
  });

  it("copies a base deck into the signed-in learner's private library", async () => {
    const signup = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: "http://localhost:5173" },
      payload: {
        name: "Learner",
        email: "copy@example.test",
        password: "testing-password-123",
      },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const anonymous = await app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
    });
    expect(anonymous.statusCode).toBe(401);
    const copied = await app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
      headers: { cookie },
    });
    expect(copied.statusCode).toBe(201);
    const deckId = copied.json().id as string;
    const result = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie },
    });
    expect(result.statusCode).toBe(200);
    const { localizedBaseDecks } = await import("@nihongo/shared");
    expect(result.json()).toHaveLength(
      localizedBaseDecks("vi").find((item) => item.id === "n5")!.cards.length,
    );
    expect(result.json()[0]).toMatchObject({
      japanese: "学校",
      meaning: "trường học",
    });
    const english = await app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
      headers: { cookie },
      payload: { locale: "en" },
    });
    expect(english.statusCode).toBe(201);
    expect(english.json().title).toBe("Basic N5 vocabulary");
    const englishCards = await app.inject({
      method: "GET",
      url: `/api/decks/${english.json().id}/cards`,
      headers: { cookie },
    });
    expect(englishCards.json()[0]).toMatchObject({
      japanese: "学校",
      meaning: "school",
    });
  });

  it("requires the current password to change credentials", async () => {
    const headers = { origin: "http://localhost:5173" };
    const email = "security@example.test";
    const signup = await app.inject({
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
      app.inject({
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
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: { email, password: "new-testing-password-456" },
    });
    expect(login.statusCode).toBe(200);
  });

  it("builds a capped plan from enabled owned decks and prioritizes due units", async () => {
    const origin = { origin: "http://localhost:5173" };
    const signup = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: origin,
      payload: {
        name: "Planner",
        email: "planner@example.test",
        password: "testing-password-123",
      },
    });
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const deckIds: string[] = [];
    const cardIds: string[] = [];
    for (const title of ["Một", "Hai"]) {
      const deck = await app.inject({
        method: "POST",
        url: "/api/decks",
        headers: { cookie },
        payload: { title },
      });
      const deckId = deck.json().id as string;
      deckIds.push(deckId);
      for (const japanese of ["水", "猫"]) {
        const card = await app.inject({
          method: "POST",
          url: `/api/decks/${deckId}/cards`,
          headers: { cookie },
          payload: { japanese, meaning: "nghĩa" },
        });
        cardIds.push(card.json().id as string);
      }
    }
    const preferences = {
      goal: 2,
      newLimit: 1,
      days: [0, 1, 2, 3, 4, 5, 6],
      timezone: "Asia/Ho_Chi_Minh",
      inAppReminder: false,
      deckPreferences: [
        { deckId: deckIds[0], enabled: true, priority: 2 },
        { deckId: deckIds[1], enabled: false, priority: 1 },
      ],
    };
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: "/api/study-settings",
          headers: { cookie },
          payload: preferences,
        })
      ).statusCode,
    ).toBe(200);
    const firstPlan = await app.inject({
      method: "GET",
      url: "/api/study-plan",
      headers: { cookie },
    });
    expect(firstPlan.json().decks).toEqual([
      { deckId: deckIds[0], title: "Một", due: 0, fresh: 1 },
    ]);
    const rating = await app.inject({
      method: "POST",
      url: `/api/decks/${deckIds[0]}/cards/${cardIds[0]}/reviews`,
      headers: { cookie },
      payload: { mode: "meaning", rating: "good", eventId: randomUUID() },
    });
    expect(rating.statusCode).toBe(200);
    await client
      .db(databaseName)
      .collection("reviewStates")
      .updateOne(
        { deckId: deckIds[0], cardId: cardIds[0] },
        { $set: { dueAt: new Date("2000-01-01T00:00:00Z") } },
      );
    const nextPlan = await app.inject({
      method: "GET",
      url: "/api/study-plan",
      headers: { cookie },
    });
    expect(nextPlan.json().completed).toBe(1);
    expect(nextPlan.json().decks).toEqual([
      { deckId: deckIds[0], title: "Một", due: 1, fresh: 0 },
    ]);
    const invalid = await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie },
      payload: {
        ...preferences,
        deckPreferences: [{ deckId: "not-owned", enabled: true, priority: 1 }],
      },
    });
    expect(invalid.statusCode).toBe(400);
    await app.inject({
      method: "DELETE",
      url: `/api/decks/${deckIds[0]}`,
      headers: { cookie },
    });
    const saved = await app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie },
    });
    expect(saved.json().deckPreferences).toEqual([
      { deckId: deckIds[1], enabled: false, priority: 1 },
    ]);
  });

  it("archives long review histories without losing or duplicating events", async () => {
    const headers = { origin: "http://localhost:5173" };
    const signup = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload: {
        name: "Archive learner",
        email: "archive@example.test",
        password: "testing-password-123",
      },
    });
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie },
      payload: { title: "History" },
    });
    const deckId = deck.json().id as string;
    const card = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/reviews`;
    const firstId = randomUUID();
    const first = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie },
      payload: { mode: "meaning", rating: "good", eventId: firstId },
    });
    expect(first.statusCode).toBe(200);
    const states = client.db(databaseName).collection("reviewStates");
    const current = await states.findOne({
      deckId,
      cardId,
      direction: "meaning",
    });
    expect(current).not.toBeNull();
    const oldDate = new Date("2000-01-01T00:00:00.000Z");
    const oldEvents = Array.from({ length: 999 }, () => ({
      id: randomUUID(),
      rating: "good",
      reviewedAt: oldDate,
      dueAt: oldDate,
    }));
    await states.updateOne(
      { _id: current!._id },
      { $set: { events: [...oldEvents, ...current!.events] } },
    );
    const later = await Promise.all(
      [1, 2].map(() =>
        app.inject({
          method: "POST",
          url: path,
          headers: { cookie },
          payload: { mode: "meaning", rating: "good", eventId: randomUUID() },
        }),
      ),
    );
    expect(later.map((result) => result.statusCode)).toEqual([200, 200]);
    const list = await app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie },
    });
    expect(list.json()[0].events).toHaveLength(1002);
    const duplicate = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie },
      payload: { mode: "meaning", rating: "good", eventId: oldEvents[0].id },
    });
    expect(duplicate.json().duplicate).toBe(true);
    const conflict = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie },
      payload: { mode: "meaning", rating: "easy", eventId: oldEvents[0].id },
    });
    expect(conflict.statusCode).toBe(409);
    await app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}`,
      headers: { cookie },
    });
    expect(
      await client
        .db(databaseName)
        .collection("reviewArchives")
        .countDocuments({ deckId }),
    ).toBe(0);
  });

  it("restores server-side sessions without repeating completed reviews", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("session-owner@example.test");
    const other = await register("session-other@example.test");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Phiên học" },
    });
    const deckId = deck.json().id as string;
    const ids: string[] = [];
    for (const japanese of ["水", "猫"]) {
      const card = await app.inject({
        method: "POST",
        url: `/api/decks/${deckId}/cards`,
        headers: { cookie: owner },
        payload: { japanese, meaning: "nghĩa" },
      });
      ids.push(card.json().id as string);
    }
    const path = `/api/decks/${deckId}/session`;
    const started = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { mode: "meaning", cards: ids },
    });
    expect(started.statusCode).toBe(200);
    const data = started.json() as {
      sessionId: string;
      remaining: { cardId: string; eventId: string }[];
    };
    expect(
      (
        await app.inject({
          method: "GET",
          url: path,
          headers: { cookie: other },
        })
      ).statusCode,
    ).toBe(404);
    const first = data.remaining[0];
    const pending = {
      sessionId: data.sessionId,
      cardId: first.cardId,
      eventId: first.eventId,
      rating: "good",
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: pending,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: { ...pending, rating: "easy" },
        })
      ).statusCode,
    ).toBe(409);
    const review = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards/${first.cardId}/reviews`,
      headers: { cookie: owner },
      payload: { mode: "meaning", eventId: first.eventId, rating: "good" },
    });
    expect(review.statusCode).toBe(200);
    const resumed = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(resumed.json().remaining).toEqual([data.remaining[1]]);
    expect(resumed.json().pending).toBeUndefined();
    const second = data.remaining[1];
    const secondPending = {
      sessionId: data.sessionId,
      cardId: second.cardId,
      eventId: second.eventId,
      rating: "good",
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: secondPending,
        })
      ).statusCode,
    ).toBe(200);
    const staleRetry = await app.inject({
      method: "POST",
      url: `${path}/pending`,
      headers: { cookie: owner },
      payload: pending,
    });
    expect(staleRetry.statusCode).toBe(200);
    const stillPending = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(stillPending.json().pending.eventId).toBe(second.eventId);
    await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards/${second.cardId}/reviews`,
      headers: { cookie: owner },
      payload: { mode: "meaning", eventId: second.eventId, rating: "good" },
    });
    expect(
      (
        await app.inject({
          method: "GET",
          url: path,
          headers: { cookie: owner },
        })
      ).json(),
    ).toBeNull();
    expect(
      (
        await app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: secondPending,
        })
      ).statusCode,
    ).toBe(200);
  });

  it("saves scoped FSRS reviews idempotently and protects ownership", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("review-owner@example.test");
    const other = await register("review-other@example.test");
    const preference = {
      goal: 35,
      newLimit: 12,
      days: [1, 3, 5],
      timezone: "Asia/Tokyo",
      inAppReminder: true,
      emailReminder: false,
      reminderTime: "20:00",
      deckPreferences: [],
    };
    const updatedPreference = await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: preference,
    });
    expect(updatedPreference.statusCode).toBe(200);
    const savedPreference = await app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie: owner },
    });
    expect(savedPreference.json()).toEqual(preference);
    const invalidPreference = await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, timezone: "invalid/timezone" },
    });
    expect(invalidPreference.statusCode).toBe(400);
    const invalidDays = await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, days: [1, 1] },
    });
    expect(invalidDays.statusCode).toBe(400);
    const noSession = await app.inject({
      method: "GET",
      url: "/api/study-settings",
    });
    expect(noSession.statusCode).toBe(401);
    const afterInvalid = await app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie: owner },
    });
    expect(afterInvalid.json()).toEqual(preference);
    const otherPreference = await app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie: other },
    });
    expect(otherPreference.json().goal).toBe(20);
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Review" },
    });
    const deckId = deck.json().id as string;
    const card = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/reviews`;
    const eventId = randomUUID();
    const progressPath = `/api/decks/${deckId}/progress`;
    expect(
      (
        await app.inject({
          method: "GET",
          url: progressPath,
          headers: { cookie: owner },
        })
      ).json(),
    ).toEqual({ total: 1, reviewed: 0 });
    expect(
      (
        await app.inject({
          method: "GET",
          url: progressPath,
          headers: { cookie: other },
        })
      ).statusCode,
    ).toBe(404);
    const payload = {
      mode: "meaning",
      rating: "good",
      eventId,
      durationMs: 61000,
    };
    const denied = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: other },
      payload,
    });
    expect(denied.statusCode).toBe(404);
    const [a, b] = await Promise.all(
      [1, 2].map(() =>
        app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload,
        }),
      ),
    );
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(
      (
        await app.inject({
          method: "GET",
          url: progressPath,
          headers: { cookie: owner },
        })
      ).json(),
    ).toEqual({ total: 1, reviewed: 1 });
    expect([a.json().duplicate, b.json().duplicate].sort()).toEqual([
      false,
      true,
    ]);
    const queue = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=meaning`,
      headers: { cookie: owner },
    });
    expect(queue.statusCode).toBe(200);
    expect(queue.json()).toEqual([]);
    const newDirection = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=word`,
      headers: { cookie: owner },
    });
    expect(newDirection.json()).toEqual([cardId]);
    await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, goal: 1 },
    });
    const reachedGoal = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=typing`,
      headers: { cookie: owner },
    });
    expect(reachedGoal.json()).toEqual([]);
    const extraStudy = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=meaning&extra=true`,
      headers: { cookie: owner },
    });
    expect(extraStudy.json()).toEqual([cardId]);
    await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, newLimit: 0 },
    });
    const limitedNew = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=typing`,
      headers: { cookie: owner },
    });
    expect(limitedNew.json()).toEqual([]);
    await app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: preference,
    });
    const deniedQueue = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=meaning`,
      headers: { cookie: other },
    });
    expect(deniedQueue.statusCode).toBe(404);
    const conflict = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...payload, rating: "easy" },
    });
    expect(conflict.statusCode).toBe(409);
    const differentMode = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...payload, mode: "word", eventId: randomUUID() },
    });
    expect(differentMode.statusCode).toBe(200);
    const list = await app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie: owner },
    });
    expect(list.json()).toHaveLength(2);
    expect(
      list
        .json()
        .find((entry: { direction: string }) => entry.direction === "meaning")
        .events[0].durationMs,
    ).toBe(61000);
    expect(
      list
        .json()
        .every((entry: { events: unknown[] }) => entry.events.length === 1),
    ).toBe(true);
    const second = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...payload, eventId: randomUUID() },
    });
    expect(second.statusCode).toBe(200);
    const updatedList = await app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie: owner },
    });
    expect(
      updatedList
        .json()
        .find((entry: { direction: string }) => entry.direction === "meaning")
        .events,
    ).toHaveLength(2);
    const otherList = await app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie: other },
    });
    expect(otherList.json()).toEqual([]);
    await app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
    });
    const afterDelete = await app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie: owner },
    });
    expect(afterDelete.json()).toEqual([]);
  });

  it("accepts authenticated community reports and lets operators resolve them", async () => {
    const register = async (email: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin: "http://localhost:5173" },
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("report-owner@example.test");
    const reporter = await register("report-user@example.test");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Reportable" },
    });
    const id = deck.json().id as string;
    await app.inject({
      method: "POST",
      url: `/api/decks/${id}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const path = `/api/public-decks/${id}/reports`;
    expect(
      (
        await app.inject({
          method: "POST",
          url: path,
          payload: { category: "spam" },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: "POST",
          url: path,
          headers: { cookie: reporter },
          payload: { category: "spam" },
        })
      ).statusCode,
    ).toBe(404);
    await app.inject({
      method: "PATCH",
      url: `/api/decks/${id}/visibility`,
      headers: { cookie: owner },
      payload: { visibility: "public" },
    });
    expect(
      (
        await app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload: { category: "spam" },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: path,
          headers: { cookie: reporter },
          payload: { category: "spam", details: "x".repeat(501) },
        })
      ).statusCode,
    ).toBe(400);
    const created = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: reporter },
      payload: { category: "spam", details: "Review this" },
    });
    expect(created.json()).toEqual({ submitted: true, alreadyReported: false });
    const duplicate = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: reporter },
      payload: { category: "spam" },
    });
    expect(duplicate.json()).toEqual({
      submitted: true,
      alreadyReported: true,
    });
    const db = client.db(databaseName);
    const report = await db
      .collection<{ _id: string; deckId: string; status: string }>(
        "deckReports",
      )
      .findOne({ deckId: id });
    const { resolveDeckReport } = await import("./moderation.js");
    expect(await resolveDeckReport(db, report!._id, "unpublish")).toBe(true);
    expect(await resolveDeckReport(db, report!._id, "unpublish")).toBe(true);
    expect(await resolveDeckReport(db, report!._id, "dismiss")).toBe(false);
    expect(
      (await app.inject({ method: "GET", url: `/api/public-decks/${id}` }))
        .statusCode,
    ).toBe(404);
  });

  it("publishes explicitly and copies a public deck independently", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const result = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: {
          name: "Community learner",
          email,
          password: "testing-password-123",
        },
      });
      expect(result.statusCode).toBe(200);
      return result.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("share-owner@example.test");
    const other = await register("share-other@example.test");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Động vật", jlptLevel: "N5" },
    });
    const deckId = deck.json().id as string;
    const card = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "猫", meaning: "mèo" },
    });
    expect(
      (await app.inject({ method: "GET", url: `/api/public-decks/${deckId}` }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/decks/${deckId}/visibility`,
          headers: { cookie: other },
          payload: { visibility: "public" },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/decks/${deckId}/visibility`,
          headers: { cookie: owner },
          payload: { visibility: "public" },
        })
      ).statusCode,
    ).toBe(200);
    const publicDeck = await app.inject({
      method: "GET",
      url: `/api/public-decks/${deckId}`,
    });
    expect(publicDeck.json().cards[0].meaning).toBe("mèo");
    expect(publicDeck.json().author).toBeNull();
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `/api/decks/${deckId}/visibility`,
          headers: { cookie: owner },
          payload: { visibility: "public", showAuthor: true },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({ method: "GET", url: `/api/public-decks/${deckId}` })
      ).json().author,
    ).toBe("Community learner");
    const matching = await app.inject({
      method: "GET",
      url: `/api/public-decks?q=${encodeURIComponent("Động vật")}&level=N5&type=vocabulary`,
    });
    expect(matching.statusCode).toBe(200);
    expect(matching.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: deckId,
          jlptLevel: "N5",
          cardTypes: ["vocabulary"],
          count: 1,
          author: "Community learner",
        }),
      ]),
    );
    const mismatch = await app.inject({
      method: "GET",
      url: "/api/public-decks?level=N4&type=kanji",
    });
    expect(
      mismatch.json().some((item: { id: string }) => item.id === deckId),
    ).toBe(false);
    expect(
      (await app.inject({ method: "GET", url: "/api/public-decks?level=N6" }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/public-decks/${deckId}/copy`,
        })
      ).statusCode,
    ).toBe(401);
    const copied = await app.inject({
      method: "POST",
      url: `/api/public-decks/${deckId}/copy`,
      headers: { cookie: other },
    });
    expect(copied.statusCode).toBe(201);
    expect(copied.json().visibility).toBe("private");
    expect(copied.json().jlptLevel).toBe("N5");
    const copyId = copied.json().id as string;
    await app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/cards/${card.json().id}`,
      headers: { cookie: owner },
      payload: { japanese: "猫", meaning: "con mèo mới" },
    });
    await app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/visibility`,
      headers: { cookie: owner },
      payload: { visibility: "private" },
    });
    expect(
      (await app.inject({ method: "GET", url: `/api/public-decks/${deckId}` }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/public-decks/${deckId}/copy`,
          headers: { cookie: other },
        })
      ).statusCode,
    ).toBe(404);
    const copiedCards = await app.inject({
      method: "GET",
      url: `/api/decks/${copyId}/cards`,
      headers: { cookie: other },
    });
    expect(copiedCards.json()[0].meaning).toBe("mèo");
    expect(
      (await app.inject({ method: "GET", url: `/api/public-decks/${copyId}` }))
        .statusCode,
    ).toBe(404);
  });

  it("filters public decks before paging and never returns private decks", async () => {
    const db = client.db(databaseName);
    const prefix = `paging-${randomUUID()}`;
    const ownerId = randomUUID();
    const now = new Date();
    const entries = Array.from({ length: 53 }, (_, index) => ({
      _id: randomUUID(),
      ownerId,
      title: `${prefix}-${index}`,
      visibility: index === 52 ? "private" : "public",
      jlptLevel: "N5",
      createdAt: now,
      updatedAt: new Date(now.getTime() - index),
    }));
    await db.collection<{ _id: string }>("decks").insertMany(entries);
    await db.collection<{ _id: string }>("cards").insertMany(
      entries.map((deck) => ({
        _id: randomUUID(),
        ownerId,
        deckId: deck._id,
        cardType: "vocabulary",
        position: 0,
        content: { japanese: "水", meaning: "nước", reading: "みず" },
        createdAt: now,
        updatedAt: now,
      })),
    );
    const query = `q=${encodeURIComponent(prefix)}&level=N5&type=vocabulary`;
    const first = await app.inject({
      method: "GET",
      url: `/api/public-decks?${query}&offset=0`,
    });
    const second = await app.inject({
      method: "GET",
      url: `/api/public-decks?${query}&offset=50`,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toHaveLength(51);
    expect(second.json()).toHaveLength(2);
    expect(second.json().map((item: { id: string }) => item.id)).not.toContain(
      entries[52]._id,
    );
    const later = await app.inject({
      method: "GET",
      url: `/api/public-decks?q=${encodeURIComponent(`${prefix}-51`)}`,
    });
    expect(later.json()).toHaveLength(1);
    expect(later.json()[0].id).toBe(entries[51]._id);
  });

  it("imports validated cards idempotently and keeps decks private", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const result = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: {
          name: "Import learner",
          email,
          password: "testing-password-123",
        },
      });
      expect(result.statusCode).toBe(200);
      return result.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("import-owner@example.test");
    const other = await register("import-other@example.test");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Import" },
    });
    const deckId = deck.json().id as string;
    const path = `/api/decks/${deckId}/import`;
    const body = {
      requestId: randomUUID(),
      cards: [
        { japanese: "水", meaning: "nước", reading: "みず" },
        { japanese: "猫", meaning: "mèo" },
      ],
    };
    expect(
      (
        await app.inject({
          method: "POST",
          url: path,
          headers: { cookie: other },
          payload: body,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload: { ...body, cards: [{ japanese: "", meaning: "x" }] },
        })
      ).statusCode,
    ).toBe(400);
    const first = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: body,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ imported: 2, duplicate: false });
    const second = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: body,
    });
    expect(second.json()).toEqual({ imported: 2, duplicate: true });
    const conflict = await app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...body, cards: [{ japanese: "犬", meaning: "chó" }] },
    });
    expect(conflict.statusCode).toBe(409);
    const list = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
    });
    expect(list.json()).toHaveLength(2);
    const concurrentBody = {
      requestId: randomUUID(),
      cards: [
        { japanese: "犬", meaning: "chó" },
        { japanese: "本", meaning: "sách" },
      ],
    };
    const concurrent = await Promise.all(
      [1, 2].map(() =>
        app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload: concurrentBody,
        }),
      ),
    );
    expect(concurrent.map((result) => result.statusCode)).toEqual([200, 200]);
    const afterConcurrent = await app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
    });
    expect(afterConcurrent.json()).toHaveLength(4);
  });

  it("stores audio only for the card owner and cleans it up on deletion", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("audio-owner@example.test");
    const other = await register("audio-other@example.test");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Audio" },
    });
    const deckId = deck.json().id as string;
    const card = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/audio`;
    const boundary = "kotoba-test-boundary";
    const audio = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`,
      ),
      audio,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const uploaded = await app.inject({
      method: "POST",
      url: path,
      headers: {
        cookie: owner,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const denied = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: other },
    });
    expect(denied.statusCode).toBe(404);
    const loaded = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.rawPayload).toEqual(audio);
    expect(loaded.headers["cache-control"]).toBe("private, no-store");
    const deniedDelete = await app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: other },
    });
    expect(deniedDelete.statusCode).toBe(404);
    const deletedAudio = await app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: owner },
    });
    expect(deletedAudio.statusCode).toBe(204);
    expect(media.size).toBe(0);
    const missing = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(missing.statusCode).toBe(404);
    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
    });
    expect(deleted.statusCode).toBe(204);
    expect(media.size).toBe(0);
  });

  it("stores image only for the card owner and cleans it up on deletion", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("image-owner@example.test");
    const other = await register("image-other@example.test");
    const deck = await app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Image" },
    });
    const deckId = deck.json().id as string;
    const card = await app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/image`;
    const boundary = "kotoba-test-boundary";
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      image,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const uploaded = await app.inject({
      method: "POST",
      url: path,
      headers: {
        cookie: owner,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const invalid = await app.inject({
      method: "POST",
      url: path,
      headers: {
        cookie: owner,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="fake.png"\r\nContent-Type: image/png\r\n\r\nnot-a-png\r\n--${boundary}--\r\n`,
      ),
    });
    expect(invalid.statusCode).toBe(400);
    const denied = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: other },
    });
    expect(denied.statusCode).toBe(404);
    const loaded = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.rawPayload).toEqual(image);
    expect(loaded.headers["cache-control"]).toBe("private, no-store");
    const deniedDelete = await app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: other },
    });
    expect(deniedDelete.statusCode).toBe(404);
    const deletedImage = await app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: owner },
    });
    expect(deletedImage.statusCode).toBe(204);
    expect(media.size).toBe(0);
    const missing = await app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(missing.statusCode).toBe(404);
    const deleted = await app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
    });
    expect(deleted.statusCode).toBe(204);
    expect(media.size).toBe(0);
  });

  it("verifies an email through the provider link", async () => {
    const { createAuth } = await import("./auth.js");
    const { createApp } = await import("./app.js");
    let verificationUrl = "";
    const db = client.db(databaseName);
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
        await app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          headers,
          payload: { name: "Learner", email, password: "testing-password-123" },
        })
      ).statusCode,
    ).toBe(200);
    const tokens: string[] = [];
    for (let i = 0; i < 2; i++) {
      recoveryUrl = "";
      expect(
        (
          await app.inject({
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
      await vi.waitFor(() => expect(recoveryUrl).not.toBe(""));
      tokens.push(new URL(recoveryUrl).pathname.split("/").at(-1)!);
    }
    const responses = await Promise.all(
      tokens.map((token, index) =>
        app.inject({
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
    const retry = await app.inject({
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
    const signup = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers,
      payload: { name: "Learner", email, password: "testing-password-123" },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    recoveryUrl = "";
    const recovery = await app.inject({
      method: "POST",
      url: "/api/auth/request-password-reset",
      headers,
      payload: { email, redirectTo: "http://localhost:5173/reset-password" },
    });
    expect(recovery.statusCode).toBe(200);
    await vi.waitFor(() => expect(recoveryUrl).not.toBe(""));
    const token = new URL(recoveryUrl).pathname.split("/").at(-1);
    expect(token).toBeTruthy();
    recoveryUrl = "";
    expect(
      (
        await app.inject({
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
    await vi.waitFor(() => expect(recoveryUrl).not.toBe(""));
    const otherToken = new URL(recoveryUrl).pathname.split("/").at(-1);
    const reset = () =>
      app.inject({
        method: "POST",
        url: "/api/auth/reset-password",
        headers,
        payload: { token, newPassword: "new-recovery-password-456" },
      });
    expect((await reset()).statusCode).toBe(200);
    expect((await reset()).statusCode).not.toBe(200);
    const otherLink = await app.inject({
      method: "POST",
      url: "/api/auth/reset-password",
      headers,
      payload: { token: otherToken, newPassword: "another-password-456" },
    });
    expect(otherLink.statusCode).not.toBe(200);
    const session = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { ...headers, cookie },
    });
    expect(session.json()).toBeNull();
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/email",
      headers,
      payload: { email, password: "new-recovery-password-456" },
    });
    expect(login.statusCode).toBe(200);
  });
});
