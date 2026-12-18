import { describe, expect, it } from "vitest";
import { mergeReviewEvents, type ReviewEvent } from "./reviewHistory.js";

describe("review history archive merging", () => {
  const event = (id: string, date: string): ReviewEvent => ({
    id,
    rating: "good",
    reviewedAt: new Date(date),
    dueAt: new Date(date),
  });
  it("deduplicates overlapping archive chunks and orders by review time", () => {
    const first = event("first", "2026-01-01T00:00:00Z");
    const second = event("second", "2026-01-02T00:00:00Z");
    const third = event("third", "2026-01-03T00:00:00Z");
    expect(
      mergeReviewEvents([third], [first, second], [second, third]).map(
        (item) => item.id,
      ),
    ).toEqual(["first", "second", "third"]);
  });
});
