import { it, expect } from "vitest";
import { resumeSession } from "./resumeSession.js";
const entries = ["deleted", "done", "next"].map((cardId) => ({
  cardId,
  eventId: "event-" + cardId,
}));
const owned = [{ _id: "next" }, { _id: "done" }];
it("filters removed and graded entries while preserving an unsent rating", () => {
  const pending = { ...entries[2], rating: "good" };
  expect(
    resumeSession({ entries, pending }, owned, [
      { events: [{ id: "event-done" }] },
    ]),
  ).toEqual({ remaining: [entries[2]], pending });
});
it("discards a pending rating if the event was already persisted", () => {
  const pending = { ...entries[1], rating: "again" };
  expect(
    resumeSession({ entries, pending }, owned, [
      { events: [{ id: "event-done" }, { id: "event-next" }] },
    ]),
  ).toEqual({ remaining: [], pending: undefined });
});
