export type CardForm = {
  cardType?: "vocabulary" | "kanji" | "grammar";
  cloze?: string;
  tags?: string[];
  distractors?: string[];
  japanese: string;
  meaning: string;
  reading: string;
  example?: string;
  translation?: string;
  notes?: string;
};
export const emptyCard: CardForm = {
  cardType: "vocabulary",
  cloze: "",
  japanese: "",
  meaning: "",
  reading: "",
  example: "",
  translation: "",
  notes: "",
};
