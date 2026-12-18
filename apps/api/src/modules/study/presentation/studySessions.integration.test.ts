import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
describeApi("studySessions API", () => {
  const fixture = useTestApp();
  it("restores server-side sessions without repeating completed reviews", async () => {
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
    const owner = await register("session-owner@example.test");
    const other = await register("session-other@example.test");
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Phiên học" },
    });
    const deckId = deck.json().id as string;
    const ids: string[] = [];
    for (const japanese of ["水", "猫"]) {
      const card = await fixture.app.inject({
        method: "POST",
        url: `/api/decks/${deckId}/cards`,
        headers: { cookie: owner },
        payload: { japanese, meaning: "nghĩa" },
      });
      ids.push(card.json().id as string);
    }
    const path = `/api/decks/${deckId}/session`;
    const started = await fixture.app.inject({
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
        await fixture.app.inject({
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
        await fixture.app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: pending,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: { ...pending, rating: "easy" },
        })
      ).statusCode,
    ).toBe(409);
    const review = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards/${first.cardId}/reviews`,
      headers: { cookie: owner },
      payload: { mode: "meaning", eventId: first.eventId, rating: "good" },
    });
    expect(review.statusCode).toBe(200);
    const resumed = await fixture.app.inject({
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
        await fixture.app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: secondPending,
        })
      ).statusCode,
    ).toBe(200);
    const staleRetry = await fixture.app.inject({
      method: "POST",
      url: `${path}/pending`,
      headers: { cookie: owner },
      payload: pending,
    });
    expect(staleRetry.statusCode).toBe(200);
    const stillPending = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(stillPending.json().pending.eventId).toBe(second.eventId);
    await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards/${second.cardId}/reviews`,
      headers: { cookie: owner },
      payload: { mode: "meaning", eventId: second.eventId, rating: "good" },
    });
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: path,
          headers: { cookie: owner },
        })
      ).json(),
    ).toBeNull();
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: `${path}/pending`,
          headers: { cookie: owner },
          payload: secondPending,
        })
      ).statusCode,
    ).toBe(200);
  });
});
