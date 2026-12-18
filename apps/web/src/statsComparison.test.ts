import { describe, expect, it } from "vitest";
import { percentChange } from "./statsComparison.js";
describe("statistic comparisons", () => {
  it("reports increases and decreases from actual previous values", () => {
    expect(percentChange(12, 10)).toBe("+20% so với kỳ trước");
    expect(percentChange(5, 10)).toBe("-50% so với kỳ trước");
  });
  it("does not invent percentages when the previous period is empty", () => {
    expect(percentChange(10, 0)).toBe("Chưa có dữ liệu để so sánh");
    expect(percentChange(0, 0)).toBe("Chưa có hoạt động kỳ trước");
  });
});
