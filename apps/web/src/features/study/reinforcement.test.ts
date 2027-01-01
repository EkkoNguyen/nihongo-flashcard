import { it, expect } from "vitest";
import { afterReview } from "./reinforcement.js";
it("spaces by cards left, confidence and outstanding practice", () => {
  const failed = afterReview([], "a", "again", 16);
  expect(failed[0].wait).toBeLessThan(afterReview([], "a", "hard", 16)[0].wait);
  expect(afterReview([], "a", "again", 2)[0].wait).toBeLessThan(failed[0].wait);
  expect(afterReview(failed, "b", "again", 16)[1].wait).toBeLessThan(
    failed[0].wait,
  );
  expect(afterReview(failed, "b", "good", 15)).toEqual([
    { card: "a", wait: 3 },
  ]);
  expect(afterReview([], "end", "hard", 0)).toEqual([{ card: "end", wait: 0 }]);
  expect(afterReview([], "end", "easy", 0)).toEqual([]);
});
