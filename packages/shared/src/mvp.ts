export type DeckInput = {
  title: string;
  jlptLevel?: "N5" | "N4" | "N3" | "N2" | "N1" | null;
};

export type CardType = "vocabulary" | "kanji" | "grammar";

export type VocabularyInput = {
  cardType?: CardType;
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

export type Deck = DeckInput & {
  id: string;
  /** Library source key, using the same namespace as copyPath. */
  copiedFrom?: string;
  archived?: boolean;
  keepReviews?: boolean;
  pinned?: boolean;
  createdAt?: string;
  studyTime?: string | null;
  studyDays?: number[];
  active?: {
    mode: import("./study.js").StudyMode;
    remaining: number;
    startedAt: string;
  };
  visibility?: "private" | "public";
  showAuthor?: boolean;
  cardTypes?: CardType[];
  cardCount?: number;
};

export type VocabularyCard = VocabularyInput & {
  id: string;
  deckId: string;
  hasAudio?: boolean;
  hasImage?: boolean;
};

export const parseDeckInput = (input: unknown): DeckInput | null => {
  if (!input || typeof input !== "object" || !("title" in input)) return null;
  if (typeof input.title !== "string") return null;
  const title = input.title.trim();
  const level = "jlptLevel" in input ? input.jlptLevel : undefined;
  if (
    level !== undefined &&
    level !== null &&
    (typeof level !== "string" ||
      !["N5", "N4", "N3", "N2", "N1"].includes(level))
  )
    return null;
  return title.length > 0 && title.length <= 120
    ? {
        title,
        ...(level !== undefined
          ? { jlptLevel: level as DeckInput["jlptLevel"] }
          : {}),
      }
    : null;
};

export const parseVocabularyInput = (
  input: unknown,
): VocabularyInput | null => {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  if (
    typeof value.japanese !== "string" ||
    typeof value.meaning !== "string" ||
    (value.reading !== undefined && typeof value.reading !== "string")
  )
    return null;

  if (
    value.cardType !== undefined &&
    (typeof value.cardType !== "string" ||
      !["vocabulary", "kanji", "grammar"].includes(value.cardType))
  )
    return null;
  if (
    value.tags !== undefined &&
    (!Array.isArray(value.tags) ||
      value.tags.length > 20 ||
      value.tags.some(
        (tag) =>
          typeof tag !== "string" || !tag.trim() || tag.trim().length > 40,
      ))
  )
    return null;
  const tags = Array.isArray(value.tags)
    ? [...new Set((value.tags as string[]).map((tag) => tag.trim()))]
    : undefined;
  if (
    value.distractors !== undefined &&
    (!Array.isArray(value.distractors) ||
      ![0, 3].includes(value.distractors.length) ||
      value.distractors.some(
        (item) =>
          typeof item !== "string" || !item.trim() || item.trim().length > 200,
      ))
  )
    return null;
  const distractors = Array.isArray(value.distractors)
    ? (value.distractors as string[]).map((item) => item.trim())
    : undefined;
  if (
    distractors &&
    new Set(distractors.map((item) => item.normalize("NFKC"))).size !==
      distractors.length
  )
    return null;
  const japanese = value.japanese.trim();
  const meaning = value.meaning.trim();
  const reading = typeof value.reading === "string" ? value.reading.trim() : "";
  const optionalKeys = ["example", "translation", "notes", "cloze"] as const;
  const optionalFields: Partial<VocabularyInput> = {};
  for (const key of optionalKeys) {
    const field = value[key];
    if (
      field !== undefined &&
      (typeof field !== "string" || field.length > 2000)
    )
      return null;
    if (typeof field === "string") optionalFields[key] = field.trim();
  }
  if (
    !japanese ||
    !meaning ||
    japanese.length > 200 ||
    meaning.length > 1000 ||
    reading.length > 200
  )
    return null;
  if (
    optionalFields.cloze &&
    !/^([^{}]|\{\{[^{}]+\}\})+$/.test(optionalFields.cloze)
  )
    return null;
  if (
    optionalFields.cloze &&
    (optionalFields.cloze.match(/\{\{[^{}]+\}\}/g) ?? []).length !== 1
  )
    return null;
  if (
    optionalFields.cloze &&
    !optionalFields.cloze.match(/\{\{([^{}]+)\}\}/)?.[1].trim()
  )
    return null;
  const answer = optionalFields.cloze?.match(/\{\{([^{}]+)\}\}/)?.[1].trim();
  if (
    distractors?.length &&
    (!answer ||
      distractors.some(
        (item) => item.normalize("NFKC") === answer.normalize("NFKC"),
      ))
  )
    return null;
  return {
    japanese,
    meaning,
    reading,
    ...optionalFields,
    ...(tags ? { tags } : {}),
    ...(distractors ? { distractors } : {}),
    ...(value.cardType ? { cardType: value.cardType as CardType } : {}),
  };
};
