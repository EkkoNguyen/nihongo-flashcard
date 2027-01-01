import { describe, it, expect } from "vitest";
import { buildDeckQueue, buildStudyPlan } from "./queue.js";

const now = Date.parse("2026-12-18T17:10:00Z");
const preferences = { goal: 5, newLimit: 2, timezone: "Asia/Ho_Chi_Minh" };
const card = (_id: string) => ({ _id, deckId: "a" });
const state = (cardId: string, delta: number) => ({
  cardId,
  deckId: "a",
  direction: "meaning",
  dueAt: new Date(now + delta),
  events: [{ reviewedAt: new Date(now - 3600000) }],
});
const input = {
  deckId: "a",
  mode: "meaning",
  allCards: ["fresh", "future", "now", "late"].map(card),
  allStates: [state("future", 1), state("now", 0), state("late", -1)],
  preferences,
  now,
  extra: false,
};
describe("deck queue", () => {
  it("separates new and due cards without bringing future reviews forward", () => {
    expect(buildDeckQueue({ ...input, scope: "fresh" })).toEqual(["fresh"]);
    expect(buildDeckQueue({ ...input, scope: "due" })).toEqual(["late", "now"]);
    expect(
      buildDeckQueue({
        ...input,
        scope: "fresh",
        preferences: { ...preferences, newLimit: 0 },
      }),
    ).toEqual([]);
  });
  it("never allocates fresh cards from archives and honors the owner's review choice", () => {
    const plan = (keepReviews: boolean) =>
      buildStudyPlan(
        [{ _id: "a", title: "A", archived: true, keepReviews }],
        input.allCards,
        input.allStates,
        preferences,
        new Date(now),
      );
    expect(plan(true).decks).toMatchObject([{ deckId: "a", due: 2, fresh: 0 }]);
    expect(plan(false).decks).toEqual([]);
  });
  it("orders due cards before new cards, including the exact due instant", () => {
    expect(buildDeckQueue(input)).toEqual(["late", "now", "fresh"]);
    expect(
      buildDeckQueue({
        ...input,
        extra: true,
        preferences: { ...preferences, goal: 0 },
      }),
    ).toEqual(["late", "now", "fresh", "future"]);
  });
  it("isolates the deck and direction while counting daily limits across decks", () => {
    const allStates = [
      ...input.allStates,
      { ...state("fresh", 0), direction: "typing" },
      {
        ...state("other", 0),
        deckId: "b",
        events: [{ reviewedAt: new Date(now) }],
      },
    ];
    const limited = { ...preferences, newLimit: 1 };
    expect(
      buildDeckQueue({
        ...input,
        allStates,
        allCards: [...input.allCards, { _id: "other", deckId: "b" }],
        preferences: limited,
      }),
    ).toEqual(["late", "now"]);
    expect(
      buildStudyPlan(
        [{ _id: "a", title: "A" }],
        input.allCards,
        allStates,
        limited,
        new Date(now),
      ),
    ).toMatchObject({
      completed: 1,
      newToday: 1,
      decks: [{ deckId: "a", due: 3, fresh: 0 }],
    });
    expect(
      buildDeckQueue({
        ...input,
        allStates,
        preferences: { ...limited, goal: 1 },
      }),
    ).toEqual([]);
  });
  it("only includes cards with usable writing and cloze prompts", () => {
    const allCards = [
      { ...card("k"), cardType: "kanji", content: { reading: "みず" } },
      { ...card("g"), cardType: "grammar", content: { cloze: "{{は}}" } },
      { ...card("bad"), cardType: "grammar", content: { cloze: "は" } },
      { ...card("empty"), cardType: "kanji" },
    ];
    expect(buildDeckQueue({ ...input, mode: "grammar", allCards })).toEqual([
      "g",
    ]);
    expect(buildDeckQueue({ ...input, mode: "kanji", allCards })).toEqual([
      "k",
    ]);
  });
});
