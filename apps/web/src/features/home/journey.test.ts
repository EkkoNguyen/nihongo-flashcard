import { expect, it } from "vitest";
import { actionFor, journey, type StudyPlan } from "./journey.js";
const now = new Date("2026-12-20T18:00:00Z");
const plan: StudyPlan = {
  goal: 20,
  completed: 1,
  newToday: 1,
  newLimit: 2,
  timezone: "Asia/Ho_Chi_Minh",
  decks: [
    { deckId: "a", due: 1, fresh: 0 },
    { deckId: "b", due: 0, fresh: 1 },
  ],
};
const a = { id: "a", title: "A", cardCount: 1 },
  b = { ...a, id: "b", title: "B" };
const row = {
  deckId: "a",
  cardId: "1",
  direction: "listening",
  dueAt: now.toISOString(),
  events: [{ rating: "hard", durationMs: 3000, reviewedAt: now.toISOString() }],
};
it("prioritizes due reviews over fresh cards and suppresses optional suggestions while scheduled", () => {
  const j = journey([b, a], [row], plan, now);
  expect(j.today).toBe("2026-12-21");
  expect(j.week[0]).toBe(j.today);
  expect(j.duration).toBe(3000);
  expect(actionFor(j.suggestion!)).toMatchObject({
    activity: "due",
    mode: "listening",
  });
  const scheduled = journey(
    [{ ...b, studyTime: "12:30", studyDays: [1] }, a],
    [row],
    plan,
    now,
  );
  expect(scheduled.feature?.deck.id).toBe("b");
  expect(scheduled.suggestion).toBeUndefined();
});
it("keeps an active appointment in both views and never suggests paused or future cards", () => {
  const current = {
    ...a,
    studyTime: "12:30",
    studyDays: [1],
    active: {
      mode: "typing" as const,
      remaining: 1,
      startedAt: now.toISOString(),
    },
  };
  const j = journey([current], [row], plan, now);
  expect(j.appointments[0]).toBe(j.feature);
  expect(j.suggestion).toBeUndefined();
  expect(
    journey([{ ...a, archived: true, keepReviews: false }], [row], plan, now)
      .suggestion,
  ).toBeUndefined();
  expect(
    journey([a], [{ ...row, dueAt: "2027-01-01" }], plan, now).suggestion,
  ).toBeUndefined();
  expect(
    journey([b], [], { ...plan, newToday: 2 }, now).suggestion,
  ).toBeUndefined();
});
it("keeps archived reviews without proposing new sessions or leaving a stale schedule", () => {
  const archived = {
    ...a,
    archived: true,
    keepReviews: true,
    studyDays: [1],
    studyTime: "20:00",
    active: {
      mode: "typing" as const,
      remaining: 1,
      startedAt: now.toISOString(),
    },
  };
  const summary = journey([archived], [row], plan, now);
  expect(summary.appointments).toHaveLength(0);
  expect(summary.feature).toBeUndefined();
  expect(actionFor(summary.suggestion!).activity).toBe("due");
});
