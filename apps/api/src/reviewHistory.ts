import type { Db } from "mongodb";
import type { ReviewRating } from "./scheduler.js";

export type ReviewEvent = {
  id: string;
  rating: ReviewRating;
  reviewedAt: Date;
  dueAt: Date;
  durationMs?: number;
};
export type ReviewArchive = {
  _id: string;
  stateId: string;
  userId: string;
  deckId: string;
  cardId: string;
  direction: string;
  events: ReviewEvent[];
  createdAt: Date;
};
export const archiveCollection = (db: Db) =>
  db.collection<ReviewArchive>("reviewArchives");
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
