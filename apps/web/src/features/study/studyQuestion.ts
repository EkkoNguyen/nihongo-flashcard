import type { BaseDeck } from "@nihongo/shared";
import type { Mode } from "./studyModes.js";

export function buildStudyQuestion(
  deck: BaseDeck,
  card: BaseDeck["cards"][number] | undefined,
  index: number,
  mode: Mode | null,
  choiceSeed: number,
  answer: string,
  reverse = false,
) {
  const distinctMeanings = [...new Set(deck.cards.map((item) => item.meaning))];
  const choicePosition =
    [...`${card?.id ?? card?.japanese ?? ""}:${index}:${mode}`].reduce(
      (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619),
      choiceSeed,
    ) >>> 0;
  const distractors = reverse
    ? [
        ...new Set(
          deck.cards
            .filter((item) => item.meaning !== card?.meaning)
            .map((item) => item.japanese),
        ),
      ]
    : distinctMeanings;
  const target = reverse ? card?.japanese : card?.meaning;
  const choices = card
    ? distractors.filter((meaning) => meaning !== target).slice(0, 3)
    : [];
  if (target) choices.splice(choicePosition % (choices.length + 1), 0, target);

  const clozeAnswer = card?.cloze?.match(/\{\{([^{}]+)\}\}/)?.[1].trim() ?? "";
  const grammarChoices =
    card?.distractors?.length === 3 ? [...card.distractors] : [];
  if (grammarChoices.length)
    grammarChoices.splice(choicePosition % 4, 0, clozeAnswer);
  const otherReadings = [
    ...new Map(
      deck.cards
        .filter(
          (item) =>
            item.cardType === "kanji" &&
            item.reading &&
            item.reading.normalize("NFKC") !== card?.reading?.normalize("NFKC"),
        )
        .map((item) => [item.reading.normalize("NFKC"), item.reading]),
    ).values(),
  ].slice(0, 3);
  const kanjiChoices =
    card?.reading && otherReadings.length === 3 ? [...otherReadings] : [];
  if (kanjiChoices.length)
    kanjiChoices.splice(choicePosition % 4, 0, card!.reading);
  const correct =
    mode === "grammar"
      ? clozeAnswer.normalize("NFKC") === answer.trim().normalize("NFKC")
      : mode === "kanji"
        ? Boolean(
            card?.reading &&
            card.reading.normalize("NFKC") === answer.trim().normalize("NFKC"),
          )
        : mode === "typing"
          ? [card?.japanese, card?.reading].some(
              (value) =>
                value?.normalize("NFKC") === answer.trim().normalize("NFKC"),
            )
          : target === answer;

  return { choices, grammarChoices, kanjiChoices, correct, distinctMeanings };
}
