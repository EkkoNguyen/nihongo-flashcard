import { describe, expect, it } from "vitest";
import { allocateStudyPlan, dayKey } from "./studyPlan.js";

describe("daily study allocation", () => {
  it("prioritizes due units before new and respects both caps", () => {
    const result = allocateStudyPlan(
      [
        { deckId: "a", priority: 1, due: ["a1", "a2"], fresh: ["a3", "a4"] },
        { deckId: "b", priority: 1, due: ["b1"], fresh: ["b2", "b3"] },
      ],
      4,
      1,
    );
    expect(result.reduce((sum, item) => sum + item.due, 0)).toBe(3);
    expect(result.reduce((sum, item) => sum + item.fresh, 0)).toBe(1);
  });
  it("distributes limited work by priority without exceeding available units", () => {
    const result = allocateStudyPlan(
      [
        { deckId: "a", priority: 2, due: ["1", "2", "3", "4"], fresh: [] },
        { deckId: "b", priority: 1, due: ["5", "6", "7", "8"], fresh: [] },
      ],
      3,
      5,
    );
    expect(result).toEqual([
      { deckId: "a", due: 2, fresh: 0 },
      { deckId: "b", due: 1, fresh: 0 },
    ]);
    expect(
      allocateStudyPlan(
        [{ deckId: "a", priority: 1, due: [], fresh: ["1"] }],
        4,
        3,
      )[0].fresh,
    ).toBe(1);
  });
  it("returns no work when the goal is already met", () =>
    expect(
      allocateStudyPlan(
        [{ deckId: "a", priority: 1, due: ["1"], fresh: ["2"] }],
        0,
        10,
      )[0],
    ).toEqual({ deckId: "a", due: 0, fresh: 0 }));
  it("uses local calendar days across daylight-saving changes", () => {
    expect(dayKey(new Date("2026-03-09T03:59:00Z"), "America/New_York")).toBe(
      "2026-03-08",
    );
    expect(dayKey(new Date("2026-03-09T04:00:00Z"), "America/New_York")).toBe(
      "2026-03-09",
    );
  });
});
