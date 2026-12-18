import { describe, expect, it } from "vitest";
import { dateInZone } from "./dateInZone.js";
describe("study dates in the selected time zone", () => {
  it.each([
    ["2026-01-01T16:59:00Z", "Asia/Ho_Chi_Minh", "2026-01-01"],
    ["2026-01-01T17:00:00Z", "Asia/Ho_Chi_Minh", "2026-01-02"],
    ["2026-03-08T04:59:00Z", "America/New_York", "2026-03-07"],
    ["2026-03-08T05:00:00Z", "America/New_York", "2026-03-08"],
    ["2026-03-09T03:59:00Z", "America/New_York", "2026-03-08"],
    ["2026-03-09T04:00:00Z", "America/New_York", "2026-03-09"],
  ])("maps %s in %s to %s", (instant, timezone, expected) => {
    expect(dateInZone(new Date(instant), timezone)).toBe(expected);
  });
});
