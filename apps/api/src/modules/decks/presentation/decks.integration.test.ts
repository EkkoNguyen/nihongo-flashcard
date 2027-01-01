import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
describeApi("decks API", () => {
  const fixture = useTestApp();
  it("restricts decks and cards to their owner", async () => {
    const origin = "http://localhost:5173";
    const register = async (email: string) => {
      const result = await fixture.register({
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
    const createDeck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "N5" },
    });
    expect(createDeck.statusCode).toBe(201);
    expect(createDeck.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    const deckId = createDeck.json().id as string;
    const createCard = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    expect(createCard.statusCode).toBe(201);
    const cardId = createCard.json().id as string;
    const prefs = (cookie: string, payload: Record<string, unknown>) =>
      fixture.app.inject({
        method: "PATCH",
        url: `/api/decks/${deckId}/preferences`,
        headers: { cookie },
        payload,
      });
    expect((await prefs(other, { pinned: true })).statusCode).toBe(404);
    for (const payload of [
      { studyTime: "25:90", studyDays: [2] },
      { studyTime: "20:00", studyDays: [] },
      { pinned: true, ownerId: "invalid" },
      { archived: true },
    ]) {
      expect((await prefs(owner, payload)).statusCode).toBe(400);
    }
    for (const payload of [
      { studyTime: "20:00", studyDays: [1, 6] },
      { archived: true, keepReviews: false },
      { archived: false, keepReviews: true },
    ]) {
      expect((await prefs(owner, payload)).statusCode).toBe(200);
      const list = await fixture.app.inject({
        method: "GET",
        url: "/api/decks",
        headers: { cookie: owner },
      });
      expect(list.json()).toContainEqual(
        expect.objectContaining({
          ...payload,
          id: deckId,
          cardCount: 1,
          studyTime: "20:00",
        }),
      );
    }
    await fixture.db
      .collection<{ _id: string }>("cards")
      .updateOne(
        { _id: cardId },
        { $set: { "content.legacyField": "preserved" } },
      );
    const updated = await fixture.app.inject({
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
      const result = await fixture.app.inject({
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
    const denied = await fixture.app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: other },
      payload: { japanese: "猫", meaning: "mèo" },
    });
    expect(denied.statusCode).toBe(404);
    const ownerCards = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
    });
    expect(ownerCards.json()).toMatchObject([
      { id: cardId, japanese: "水", meaning: "nước" },
    ]);
  });

  it("imports validated cards idempotently and keeps decks private", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const result = await fixture.register({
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
    const deck = await fixture.app.inject({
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
        await fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie: other },
          payload: body,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload: { ...body, cards: [{ japanese: "", meaning: "x" }] },
        })
      ).statusCode,
    ).toBe(400);
    const first = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: body,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ imported: 2, duplicate: false });
    const second = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: body,
    });
    expect(second.json()).toEqual({ imported: 2, duplicate: true });
    const conflict = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...body, cards: [{ japanese: "犬", meaning: "chó" }] },
    });
    expect(conflict.statusCode).toBe(409);
    const list = await fixture.app.inject({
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
        fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload: concurrentBody,
        }),
      ),
    );
    expect(concurrent.map((result) => result.statusCode)).toEqual([200, 200]);
    const afterConcurrent = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
    });
    expect(afterConcurrent.json()).toHaveLength(4);
  });
});
