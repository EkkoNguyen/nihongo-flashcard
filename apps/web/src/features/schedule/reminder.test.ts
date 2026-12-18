import { describe, expect, it } from "vitest";
import { dueReminder } from "./reminder.js";

describe("in-app study reminders", () => {
  const now = new Date("2026-01-05T04:00:00.000Z");
  const settings = {
    goal: 2,
    newLimit: 10,
    days: [1],
    timezone: "Asia/Ho_Chi_Minh",
    inAppReminder: true,
    emailReminder: false,
    reminderTime: "20:00",
    deckPreferences: [],
  };
  const due = { dueAt: "2026-01-05T03:59:00.000Z", events: [] };
  const future = { dueAt: "2026-01-05T04:01:00.000Z", events: [] };
  it("counts only reviews due by the current instant", () =>
    expect(dueReminder(settings, [due, future], now)).toBe(1));
  it("stays silent when disabled or outside a preferred day", () => {
    expect(dueReminder({ ...settings, inAppReminder: false }, [due], now)).toBe(
      0,
    );
    expect(dueReminder({ ...settings, days: [2] }, [due], now)).toBe(0);
  });
  it("stays silent when the daily goal is met in the selected timezone", () => {
    const reviews = [
      {
        ...due,
        events: [
          { reviewedAt: "2026-01-04T17:00:00.000Z" },
          { reviewedAt: "2026-01-05T03:00:00.000Z" },
        ],
      },
    ];
    expect(dueReminder(settings, reviews, now)).toBe(0);
  });
});
