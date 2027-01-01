import type { ReviewRating } from "@nihongo/shared";

export type Repeat<T> = { card: T; wait: number };

// Advance only when a review was accepted. Recalling a card in the
// reinforcement queue never submits another spaced-repetition event.
export function afterReview<T>(
  pending: Repeat<T>[],
  card: T,
  rating: ReviewRating,
  remaining: number,
) {
  const queue = pending.map((item) => ({
    ...item,
    wait: Math.max(0, item.wait - 1),
  }));
  if (rating === "again" || rating === "hard") {
    const interval = Math.sqrt(remaining / (1 + queue.length));
    const gap =
      rating === "again" ? Math.floor(interval) : Math.ceil(1.5 * interval);
    queue.push({ card, wait: Math.min(remaining, Math.max(1, gap)) });
  }
  return queue;
}
