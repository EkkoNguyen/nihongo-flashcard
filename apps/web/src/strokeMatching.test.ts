import { describe, expect, it } from "vitest";
import { strokeMatches } from "./strokeMatching.js";

describe("stroke matching", () => {
  const stroke = [
    { x: 50, y: 80 },
    { x: 150, y: 80 },
    { x: 250, y: 80 },
  ];
  it("accepts a slightly imprecise stroke in the correct direction", () => {
    expect(
      strokeMatches(
        [
          { x: 54, y: 86 },
          { x: 145, y: 75 },
          { x: 245, y: 84 },
        ],
        stroke,
      ),
    ).toBe(true);
  });
  it("rejects a reversed, misplaced, or incomplete stroke", () => {
    expect(strokeMatches([...stroke].reverse(), stroke)).toBe(false);
    expect(
      strokeMatches(
        stroke.map((p) => ({ ...p, y: p.y + 65 })),
        stroke,
      ),
    ).toBe(false);
    expect(
      strokeMatches(
        [
          { x: 50, y: 80 },
          { x: 90, y: 80 },
        ],
        stroke,
      ),
    ).toBe(false);
    expect(strokeMatches([], stroke)).toBe(false);
  });
});
