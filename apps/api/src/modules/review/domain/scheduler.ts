import type { ReviewRating } from "@nihongo/shared";
export type { ReviewRating } from "@nihongo/shared";
import { DefaultScheduler, Rating } from "ts-fsrs";

// Fuzzing is disabled so retries and previews produce the same result.
const scheduler = await DefaultScheduler({
  version: "FSRS-7",
  desiredRetention: 0.9,
  enableShortTerm: true,
  enableFuzz: false,
});

export type ScheduledCard = ReturnType<typeof scheduler.newCard>;
const ratings = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
} as const;

export function newReviewCard(cardId: string, now: Date): ScheduledCard {
  return scheduler.newCard({ cardId, now });
}

export function scheduleReview(
  card: ScheduledCard,
  rating: ReviewRating,
  now: Date,
) {
  return scheduler.review({ card, grade: ratings[rating], now });
}
