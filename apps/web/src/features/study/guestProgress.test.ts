import { describe, expect, it } from "vitest";
import { baseDecks, localizedBaseDecks } from "@nihongo/shared";
import {
  advanceGuest,
  createGuestSession,
  guestCards,
  isGuestSession,
  GuestConflict,
  type GuestAdvance,
} from "./guestProgress.js";

const deck = baseDecks.find((d) => d.id === "n5")!;
const session = createGuestSession(
  "journey",
  deck.id,
  "meaning",
  deck.cards.slice(0, 2),
);
const event: GuestAdvance = {
  deckId: deck.id,
  sessionId: session.sessionId,
  eventId: "one",
  revision: 0,
  cardId: "n5:学校",
  occurredAt: Date.now(),
};

describe("guest progress", () => {
  it("advances once, preserves the original order, and completes at the last card", () => {
    const next = advanceGuest(session, event);
    expect(next.cursor).toBe(1);
    expect(next.orderedCardIds[next.cursor]).toBe("n5:水");
    expect(advanceGuest(next, event)).toBe(next);
    expect(session.cursor).toBe(0);
    const last = advanceGuest(next, {
      ...event,
      eventId: "two",
      revision: 1,
      cardId: "n5:水",
    });
    expect(last.cursor).toBe(last.orderedCardIds.length);
    expect(isGuestSession(last, deck.id)).toBe(true);
    expect(() =>
      advanceGuest(last, { ...event, eventId: "three", revision: 2 }),
    ).toThrow(GuestConflict);
  });
  it("rejects a stale tab, a different card, deck or replaced session", () => {
    const next = advanceGuest(session, event);
    for (const change of [
      { eventId: "other" },
      { cardId: "n5:水" },
      { deckId: "kanji" },
      { sessionId: "replacement" },
    ]) {
      expect(() => advanceGuest(next, { ...event, ...change })).toThrow(
        GuestConflict,
      );
    }
    expect(() => advanceGuest(session, { ...event, cardId: "n5:水" })).toThrow(
      GuestConflict,
    );
  });
  it("retains the position after translation and reordering, never substitutes a removed word", () => {
    const translated = localizedBaseDecks("en").find((d) => d.id === deck.id)!;
    const next = advanceGuest(session, event);
    expect(
      guestCards(next, {
        ...translated,
        cards: [...translated.cards].reverse(),
      })?.[next.cursor].meaning,
    ).toBe("water");
    expect(
      guestCards(next, {
        ...deck,
        cards: deck.cards.filter((c) => c.japanese !== "水"),
      }),
    ).toBeNull();
  });
  it("refuses malformed data or a future schema", () => {
    expect(isGuestSession(null, deck.id)).toBe(false);
    expect(isGuestSession(session, "kanji")).toBe(false);
    for (const change of [
      { schemaVersion: 2 },
      { mode: "unknown" },
      { cursor: -1 },
      { cursor: 10, revision: 10 },
      { revision: 1 },
      { orderedCardIds: [] },
      { orderedCardIds: ["a", "a"] },
      { sessionId: "" },
    ]) {
      expect(isGuestSession({ ...session, ...change }, deck.id)).toBe(false);
    }
  });
});
