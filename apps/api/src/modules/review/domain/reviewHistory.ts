import type { ReviewRating, ScheduledCard } from "./scheduler.js";
export type ReviewEvent = {
  id: string;
  rating: ReviewRating;
  reviewedAt: Date;
  dueAt: Date;
  durationMs?: number;
};
export type ReviewState = {
  _id: string;
  userId: string;
  deckId: string;
  cardId: string;
  direction: string;
  dueAt: Date;
  updatedAt: Date;
  version: number;
  card: ScheduledCard;
  events: ReviewEvent[];
};
export function mergeReviewEvents(...groups: ReviewEvent[][]): ReviewEvent[] {
  const unique = new Map<string, ReviewEvent>();
  for (const events of groups)
    for (const event of events)
      if (!unique.has(event.id)) unique.set(event.id, event);
  return [...unique.values()].sort(
    (a, b) =>
      a.reviewedAt.getTime() - b.reviewedAt.getTime() ||
      a.id.localeCompare(b.id),
  );
}
