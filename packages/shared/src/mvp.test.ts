import { describe, expect, it } from "vitest";
import { parseDeckInput, parseVocabularyInput } from "./mvp.js";

describe("MVP input validation", () => {
  it("normalizes deck titles and rejects blank or overly long titles", () => {
    expect(parseDeckInput({ title: "  Tiếng Nhật  " })).toEqual({
      title: "Tiếng Nhật",
    });
    expect(parseDeckInput({ title: "   " })).toBeNull();
    expect(parseDeckInput({ title: "a".repeat(121) })).toBeNull();
    expect(parseDeckInput(null)).toBeNull();
    expect(parseDeckInput({ title: "N5", jlptLevel: "N5" })).toEqual({
      title: "N5",
      jlptLevel: "N5",
    });
    expect(parseDeckInput({ title: "N6", jlptLevel: "N6" })).toBeNull();
    expect(
      parseDeckInput({ title: "N5", jlptLevel: { toString: () => "N5" } }),
    ).toBeNull();
  });

  it("preserves card types and validates one grammar cloze", () => {
    expect(
      parseVocabularyInput({
        japanese: "〜たい",
        meaning: "muốn",
        cardType: "grammar",
        cloze: "水を{{飲みたい}}。",
      }),
    ).toMatchObject({ cardType: "grammar", cloze: "水を{{飲みたい}}。" });
    expect(
      parseVocabularyInput({
        japanese: "〜たい",
        meaning: "muốn",
        cardType: "unknown",
      }),
    ).toBeNull();
    expect(
      parseVocabularyInput({
        japanese: "〜たい",
        meaning: "muốn",
        cardType: "grammar",
        cloze: "{{a}} {{b}}",
      }),
    ).toBeNull();
    expect(
      parseVocabularyInput({
        japanese: "〜たい",
        meaning: "muốn",
        cardType: "grammar",
        cloze: "{{a}",
      }),
    ).toBeNull();
  });

  it("validates grammar choices and keeps them distinct after normalization", () => {
    const card = {
      japanese: "例",
      meaning: "ví dụ",
      cardType: "grammar",
      cloze: "{{A}}",
      distractors: ["B", "C", "D"],
    };
    expect(parseVocabularyInput(card)?.distractors).toEqual(["B", "C", "D"]);
    expect(
      parseVocabularyInput({ ...card, distractors: ["Ａ", "C", "D"] }),
    ).toBeNull();
    expect(
      parseVocabularyInput({ ...card, distractors: ["B", "Ｂ", "D"] }),
    ).toBeNull();
    expect(parseVocabularyInput({ ...card, distractors: ["B"] })).toBeNull();
    expect(parseVocabularyInput({ ...card, cloze: "{{   }}" })).toBeNull();
    expect(parseVocabularyInput({ ...card, cardType: ["grammar"] })).toBeNull();
  });

  it("requires a word and meaning, while allowing an optional reading", () => {
    expect(
      parseVocabularyInput({ japanese: " 水 ", meaning: " nước " }),
    ).toEqual({
      japanese: "水",
      meaning: "nước",
      reading: "",
    });
    expect(parseVocabularyInput({ japanese: "水", meaning: " " })).toBeNull();
    expect(
      parseVocabularyInput({ japanese: "水", meaning: "nước", reading: 1 }),
    ).toBeNull();
    expect(
      parseVocabularyInput({ japanese: "水".repeat(201), meaning: "nước" }),
    ).toBeNull();
  });
});
