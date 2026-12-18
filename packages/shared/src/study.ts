export const studyModes = [
  "meaning",
  "word",
  "typing",
  "multiple",
  "listening",
  "kanji",
  "grammar",
] as const;
export type StudyMode = (typeof studyModes)[number];
export const reviewRatings = ["again", "hard", "good", "easy"] as const;
export type ReviewRating = (typeof reviewRatings)[number];

export function isStudyMode(value: unknown): value is StudyMode {
  return studyModes.some((mode) => mode === value);
}
export function isReviewRating(value: unknown): value is ReviewRating {
  return reviewRatings.some((rating) => rating === value);
}
export function validDuration(value: unknown): value is number | undefined {
  return (
    value === undefined ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 1800000)
  );
}
