import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
describeApi("reviews API", () => {
  const fixture = useTestApp();
  it("builds a capped plan from enabled owned decks and prioritizes due units", async () => {
    const origin = { origin: "http://localhost:5173" };
    const signup = await fixture.app.inject({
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
      const deck = await fixture.app.inject({
        method: "POST",
        url: "/api/decks",
        headers: { cookie },
        payload: { title },
      });
      const deckId = deck.json().id as string;
      deckIds.push(deckId);
      for (const japanese of ["水", "猫"]) {
        const card = await fixture.app.inject({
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
        await fixture.app.inject({
          method: "PATCH",
          url: "/api/study-settings",
          headers: { cookie },
          payload: preferences,
        })
      ).statusCode,
    ).toBe(200);
    const firstPlan = await fixture.app.inject({
      method: "GET",
      url: "/api/study-plan",
      headers: { cookie },
    });
    expect(firstPlan.json().decks).toEqual([
      { deckId: deckIds[0], title: "Một", due: 0, fresh: 1 },
    ]);
    const rating = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckIds[0]}/cards/${cardIds[0]}/reviews`,
      headers: { cookie },
      payload: { mode: "meaning", rating: "good", eventId: randomUUID() },
    });
    expect(rating.statusCode).toBe(200);
    await fixture.db
      .collection("reviewStates")
      .updateOne(
        { deckId: deckIds[0], cardId: cardIds[0] },
        { $set: { dueAt: new Date("2000-01-01T00:00:00Z") } },
      );
    const nextPlan = await fixture.app.inject({
      method: "GET",
      url: "/api/study-plan",
      headers: { cookie },
    });
    expect(nextPlan.json().completed).toBe(1);
    expect(nextPlan.json().decks).toEqual([
      { deckId: deckIds[0], title: "Một", due: 1, fresh: 0 },
    ]);
    const invalid = await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie },
      payload: {
        ...preferences,
        deckPreferences: [{ deckId: "not-owned", enabled: true, priority: 1 }],
      },
    });
    expect(invalid.statusCode).toBe(400);
    await fixture.app.inject({
      method: "DELETE",
      url: `/api/decks/${deckIds[0]}`,
      headers: { cookie },
    });
    const saved = await fixture.app.inject({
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
    const signup = await fixture.app.inject({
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
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie },
      payload: { title: "History" },
    });
    const deckId = deck.json().id as string;
    const card = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/reviews`;
    const firstId = randomUUID();
    const first = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie },
      payload: { mode: "meaning", rating: "good", eventId: firstId },
    });
    expect(first.statusCode).toBe(200);
    const states = fixture.db.collection("reviewStates");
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
        fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie },
          payload: { mode: "meaning", rating: "good", eventId: randomUUID() },
        }),
      ),
    );
    expect(later.map((result) => result.statusCode)).toEqual([200, 200]);
    const list = await fixture.app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie },
    });
    expect(list.json()[0].events).toHaveLength(1002);
    const duplicate = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie },
      payload: { mode: "meaning", rating: "good", eventId: oldEvents[0].id },
    });
    expect(duplicate.json().duplicate).toBe(true);
    const conflict = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie },
      payload: { mode: "meaning", rating: "easy", eventId: oldEvents[0].id },
    });
    expect(conflict.statusCode).toBe(409);
    await fixture.app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}`,
      headers: { cookie },
    });
    expect(
      await fixture.db.collection("reviewArchives").countDocuments({ deckId }),
    ).toBe(0);
  });

  it("saves scoped FSRS reviews idempotently and protects ownership", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await fixture.app.inject({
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
    const updatedPreference = await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: preference,
    });
    expect(updatedPreference.statusCode).toBe(200);
    const savedPreference = await fixture.app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie: owner },
    });
    expect(savedPreference.json()).toEqual(preference);
    const invalidPreference = await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, timezone: "invalid/timezone" },
    });
    expect(invalidPreference.statusCode).toBe(400);
    const invalidDays = await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, days: [1, 1] },
    });
    expect(invalidDays.statusCode).toBe(400);
    const noSession = await fixture.app.inject({
      method: "GET",
      url: "/api/study-settings",
    });
    expect(noSession.statusCode).toBe(401);
    const afterInvalid = await fixture.app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie: owner },
    });
    expect(afterInvalid.json()).toEqual(preference);
    const otherPreference = await fixture.app.inject({
      method: "GET",
      url: "/api/study-settings",
      headers: { cookie: other },
    });
    expect(otherPreference.json().goal).toBe(20);
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Review" },
    });
    const deckId = deck.json().id as string;
    const card = await fixture.app.inject({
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
        await fixture.app.inject({
          method: "GET",
          url: progressPath,
          headers: { cookie: owner },
        })
      ).json(),
    ).toEqual({ total: 1, reviewed: 0 });
    expect(
      (
        await fixture.app.inject({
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
    const denied = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: other },
      payload,
    });
    expect(denied.statusCode).toBe(404);
    const [a, b] = await Promise.all(
      [1, 2].map(() =>
        fixture.app.inject({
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
        await fixture.app.inject({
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
    const queue = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=meaning`,
      headers: { cookie: owner },
    });
    expect(queue.statusCode).toBe(200);
    expect(queue.json()).toEqual([]);
    const newDirection = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=word`,
      headers: { cookie: owner },
    });
    expect(newDirection.json()).toEqual([cardId]);
    await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, goal: 1 },
    });
    const reachedGoal = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=typing`,
      headers: { cookie: owner },
    });
    expect(reachedGoal.json()).toEqual([]);
    const extraStudy = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=meaning&extra=true`,
      headers: { cookie: owner },
    });
    expect(extraStudy.json()).toEqual([cardId]);
    await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: { ...preference, newLimit: 0 },
    });
    const limitedNew = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=typing`,
      headers: { cookie: owner },
    });
    expect(limitedNew.json()).toEqual([]);
    await fixture.app.inject({
      method: "PATCH",
      url: "/api/study-settings",
      headers: { cookie: owner },
      payload: preference,
    });
    const deniedQueue = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/queue?mode=meaning`,
      headers: { cookie: other },
    });
    expect(deniedQueue.statusCode).toBe(404);
    const conflict = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...payload, rating: "easy" },
    });
    expect(conflict.statusCode).toBe(409);
    const differentMode = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...payload, mode: "word", eventId: randomUUID() },
    });
    expect(differentMode.statusCode).toBe(200);
    const list = await fixture.app.inject({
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
    const second = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: owner },
      payload: { ...payload, eventId: randomUUID() },
    });
    expect(second.statusCode).toBe(200);
    const updatedList = await fixture.app.inject({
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
    const otherList = await fixture.app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie: other },
    });
    expect(otherList.json()).toEqual([]);
    await fixture.app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
    });
    const afterDelete = await fixture.app.inject({
      method: "GET",
      url: "/api/reviews",
      headers: { cookie: owner },
    });
    expect(afterDelete.json()).toEqual([]);
  });
});
