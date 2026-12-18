import { describe, expect, it } from "vitest";
import {
  newReviewCard,
  scheduleReview,
  type ReviewRating,
} from "./scheduler.js";

describe("FSRS scheduling", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  it.each<ReviewRating>(["again", "hard", "good", "easy"])(
    "schedules a new card rated %s",
    (rating) => {
      const original = newReviewCard("card-1", now);
      const result = scheduleReview(original, rating, now);
      expect(result.card.cardId).toBe("card-1");
      expect(result.card.dueAt.getTime()).toBeGreaterThan(now.getTime());
      expect(result.card.reps).toBe(1);
      expect(original.reps).toBe(0);
    },
  );
  it("updates the previous card instead of starting again", () => {
    const first = scheduleReview(
      newReviewCard("card-1", now),
      "good",
      now,
    ).card;
    const next = scheduleReview(first, "good", first.dueAt).card;
    expect(next.reps).toBe(2);
    expect(next.dueAt.getTime()).toBeGreaterThan(first.dueAt.getTime());
  });
});
