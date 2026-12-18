import { baseDecks, type BaseDeck } from "./base-decks.js";
import {
  beginnerKanji,
  beginnerWords,
  expandedKana,
  kana,
  katakana,
  kanaReadings,
} from "./starter-content.js";
type Locale = "vi" | "en";

const translations: Record<
  string,
  { title: string; description: string; meanings: Record<string, string> }
> = {
  n5: {
    title: "Basic N5 vocabulary",
    description: "Familiar words to start learning Japanese.",
    meanings: {
      学校: "school",
      水: "water",
      猫: "cat",
      友達: "friend",
      本: "book",
      食べる: "to eat",
      ...Object.fromEntries(
        beginnerWords.map(([japanese, , , meaning]) => [japanese, meaning]),
      ),
    },
  },
  hiragana: {
    title: "Basic hiragana",
    description:
      "Learn 46 basic hiragana characters, voiced sounds and combinations.",
    meanings: Object.fromEntries([
      ...kana.map((character, index) => [character, kanaReadings[index]]),
      ...expandedKana.map(([character, , reading]) => [character, reading]),
    ]),
  },
  katakana: {
    title: "Basic katakana",
    description:
      "Learn 46 basic katakana characters, voiced sounds and combinations.",
    meanings: Object.fromEntries([
      ...katakana.map((character, index) => [character, kanaReadings[index]]),
      ...expandedKana.map(([, character, reading]) => [character, reading]),
    ]),
  },
  kanji: {
    title: "Basic kanji",
    description: "Common kanji for beginners.",
    meanings: {
      山: "mountain",
      川: "river",
      日: "day",
      月: "moon",
      木: "tree",
      ...Object.fromEntries(
        beginnerKanji.map(([japanese, , , meaning]) => [japanese, meaning]),
      ),
    },
  },
};

export function localizedBaseDecks(locale: Locale): BaseDeck[] {
  if (locale === "vi") return baseDecks;
  return baseDecks.map((deck) => {
    const translated = translations[deck.id];
    if (!translated) return deck;
    return {
      ...deck,
      title: translated.title,
      description: translated.description,
      cards: deck.cards.map((card) => ({
        ...card,
        meaning: translated.meanings[card.japanese] ?? card.meaning,
      })),
    };
  });
}
