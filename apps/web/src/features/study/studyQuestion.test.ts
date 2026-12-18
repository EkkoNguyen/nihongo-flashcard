import { describe, expect, it } from "vitest";
import { baseDecks } from "@nihongo/shared";
import { buildStudyQuestion } from "./studyQuestion.js";

describe("study question", () => {
  it("offers unique choices containing the answer once", () => {
    const deck = baseDecks[0];
    const card = deck.cards[0];
    const question = buildStudyQuestion(
      deck,
      card,
      0,
      "multiple",
      123,
      card.meaning,
    );
    expect(question.choices).toHaveLength(4);
    expect(new Set(question.choices).size).toBe(4);
    expect(
      question.choices.filter((value) => value === card.meaning),
    ).toHaveLength(1);
    expect(question.correct).toBe(true);
  });

  it("checks normalized typed answers without accepting other meanings", () => {
    const deck = baseDecks[0];
    const card = deck.cards[0];
    expect(
      buildStudyQuestion(deck, card, 0, "typing", 123, " がっこう ").correct,
    ).toBe(true);
    expect(
      buildStudyQuestion(deck, card, 0, "typing", 123, "みず").correct,
    ).toBe(false);
  });
});
