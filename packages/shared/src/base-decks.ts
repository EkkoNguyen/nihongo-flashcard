import {
  beginnerKanji,
  beginnerWords,
  expandedKana,
  kana,
  kanaReadings,
  katakana,
} from "./starter-content.js";

export type BaseCard = {
  id?: string;
  cardType?: "vocabulary" | "kanji" | "grammar";
  cloze?: string;
  tags?: string[];
  distractors?: string[];
  japanese: string;
  reading: string;
  meaning: string;
  audioUrl?: string;
  imageUrl?: string;
  example?: string;
  translation?: string;
  notes?: string;
};

export type BaseDeck = {
  id: string;
  title: string;
  description: string;
  icon: string;
  cards: BaseCard[];
  jlptLevel?: "N5" | "N4" | "N3" | "N2" | "N1" | null;
  author?: string | null;
};

// Starter decks have one entry per Japanese spelling. A changed spelling
// represents a different card, while translations and ordering may change.
export function starterCardId(deckId: string, card: BaseCard): string {
  return `${deckId}:${card.japanese}`;
}

export const baseDecks: BaseDeck[] = [
  {
    id: "n5",
    jlptLevel: "N5",
    title: "Từ vựng cơ bản N5",
    description: "Những từ vựng quen thuộc để bắt đầu học tiếng Nhật.",
    icon: "📖",
    cards: [
      { japanese: "学校", reading: "がっこう", meaning: "trường học" },
      { japanese: "水", reading: "みず", meaning: "nước" },
      { japanese: "猫", reading: "ねこ", meaning: "con mèo" },
      { japanese: "友達", reading: "ともだち", meaning: "bạn bè" },
      { japanese: "本", reading: "ほん", meaning: "quyển sách" },
      { japanese: "食べる", reading: "たべる", meaning: "ăn" },
      ...beginnerWords.map(([japanese, reading, meaning]) => ({
        japanese,
        reading,
        meaning,
      })),
    ],
  },
  {
    id: "hiragana",
    title: "Hiragana cơ bản",
    description: "Học 46 chữ hiragana cơ bản, âm đục và âm ghép.",
    icon: "あ",
    cards: [
      ...kana.map((japanese, index) => ({
        japanese,
        reading: japanese,
        meaning: kanaReadings[index],
      })),
      ...expandedKana.map(([japanese, , meaning]) => ({
        japanese,
        reading: japanese,
        meaning,
      })),
    ],
  },
  {
    id: "katakana",
    title: "Katakana cơ bản",
    description: "Học 46 chữ katakana cơ bản, âm đục và âm ghép.",
    icon: "ア",
    cards: [
      ...katakana.map((japanese, index) => ({
        japanese,
        reading: japanese,
        meaning: kanaReadings[index],
      })),
      ...expandedKana.map(([, japanese, meaning]) => ({
        japanese,
        reading: japanese,
        meaning,
      })),
    ],
  },
  {
    id: "kanji",
    title: "Kanji cơ bản",
    description: "Một số chữ Hán thường gặp cho người mới bắt đầu.",
    icon: "漢",
    cards: [
      { cardType: "kanji", japanese: "山", reading: "やま", meaning: "núi" },
      { cardType: "kanji", japanese: "川", reading: "かわ", meaning: "sông" },
      { cardType: "kanji", japanese: "日", reading: "ひ", meaning: "ngày" },
      {
        cardType: "kanji",
        japanese: "月",
        reading: "つき",
        meaning: "mặt trăng",
      },
      { cardType: "kanji", japanese: "木", reading: "き", meaning: "cây" },
      ...beginnerKanji.map(([japanese, reading, meaning]) => ({
        cardType: "kanji" as const,
        japanese,
        reading,
        meaning,
      })),
    ],
  },
];
