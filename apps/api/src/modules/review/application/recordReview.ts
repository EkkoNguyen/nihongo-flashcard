import { createHash } from "node:crypto";
import type { ReviewEvent, ReviewState } from "../domain/reviewHistory.js";
import {
  newReviewCard,
  scheduleReview,
  type ReviewRating,
} from "../domain/scheduler.js";

export type ReviewWriter = {
  ownsCard: (
    ownerId: string,
    deckId: string,
    cardId: string,
  ) => Promise<boolean>;
  load: (id: string) => Promise<ReviewState | null>;
  archivedEvent: (
    id: string,
    ownerId: string,
    eventId: string,
  ) => Promise<ReviewEvent | undefined>;
  archive: (current: ReviewState) => Promise<void>;
  save: (next: ReviewState) => Promise<boolean>;
  discardIfDeleted: (state: ReviewState) => Promise<boolean>;
};
type ReviewInput = {
  ownerId: string;
  deckId: string;
  cardId: string;
  mode: string;
  rating: ReviewRating;
  eventId: string;
  durationMs?: number;
};
export async function recordReview(
  writer: ReviewWriter,
  { ownerId, deckId, cardId, mode, rating, eventId, durationMs }: ReviewInput,
) {
  if (!(await writer.ownsCard(ownerId, deckId, cardId)))
    return { error: "NOT_FOUND" } as const;
  const id = createHash("sha256")
    .update(JSON.stringify([ownerId, cardId, mode]))
    .digest("hex");

  // A failed insert or version check means a concurrent request won. Re-read
  // and check its event before scheduling again.
  for (let attempt = 0; attempt < 10; attempt++) {
    const current = await writer.load(id);
    const previous =
      current?.events.find((event) => event.id === eventId) ??
      (await writer.archivedEvent(id, ownerId, eventId));
    if (previous) {
      if (previous.rating !== rating)
        return { error: "EVENT_CONFLICT" } as const;
      return { dueAt: previous.dueAt, duplicate: true };
    }
    if (current && current.events.length >= 1000) {
      await writer.archive(current);
      continue;
    }
    const now = new Date();
    const result = scheduleReview(
      current?.card ?? newReviewCard(cardId, now),
      rating,
      now,
    );
    const event: ReviewEvent = {
      id: eventId,
      rating,
      reviewedAt: now,
      dueAt: result.card.dueAt,
      ...(typeof durationMs === "number" ? { durationMs } : {}),
    };

    const next: ReviewState = {
      _id: id,
      userId: ownerId,
      deckId,
      cardId,
      direction: mode,
      dueAt: event.dueAt,
      updatedAt: now,
      version: (current?.version ?? 0) + 1,
      card: result.card,
      events: [...(current?.events ?? []), event],
    };
    if (!(await writer.save(next))) continue;
    if (await writer.discardIfDeleted(next))
      return { error: "NOT_FOUND" } as const;
    return { dueAt: event.dueAt, duplicate: false };
  }
  return { error: "RETRY_REVIEW" } as const;
}
