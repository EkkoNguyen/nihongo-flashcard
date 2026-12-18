import { describe, expect, it } from "vitest";
import { baseDecks } from "./base-decks.js";
import { localizedBaseDecks } from "./localizedBaseDecks.js";
import { kana, katakana, kanaReadings } from "./starter-content.js";
import { parseVocabularyInput } from "./mvp.js";

describe("starter decks", () => {
  it("covers the 46 basic hiragana and katakana with readings", () => {
    expect(kana).toHaveLength(46);
    expect(katakana).toHaveLength(46);
    expect(kanaReadings).toHaveLength(46);
    for (const id of ["hiragana", "katakana"]) {
      const deck = baseDecks.find((item) => item.id === id)!;
      expect(deck.cards.length).toBeGreaterThan(46);
      expect(new Set(deck.cards.map((card) => card.japanese)).size).toBe(
        deck.cards.length,
      );
      expect(deck.cards.every((card) => card.meaning && card.reading)).toBe(
        true,
      );
    }
  });
  it("contains valid unique cards and localized meanings", () => {
    const english = localizedBaseDecks("en");
    for (const deck of baseDecks) {
      expect(new Set(deck.cards.map((card) => card.japanese)).size).toBe(
        deck.cards.length,
      );
      expect(deck.cards.every((card) => parseVocabularyInput(card))).toBe(true);
      const translated = english.find((item) => item.id === deck.id)!;
      expect(translated.cards).toHaveLength(deck.cards.length);
      expect(translated.cards.every((card) => card.meaning.trim())).toBe(true);
      if (deck.id === "n5" || deck.id === "kanji") {
        expect(
          translated.cards.every(
            (card, index) => card.meaning !== deck.cards[index].meaning,
          ),
        ).toBe(true);
      }
    }
  });
});
