import { expect, it, vi } from "vitest";
import { recordReview, type ReviewWriter } from "./recordReview.js";
import type { ReviewState } from "../domain/reviewHistory.js";
const input = {
  ownerId: "user",
  deckId: "deck",
  cardId: "card",
  mode: "meaning",
  eventId: "first",
  rating: "good" as const,
};
function memoryWriter() {
  let state: ReviewState | null = null;
  return {
    ownsCard: async () => true,
    load: async () => state,
    archivedEvent: async () => undefined,
    archive: async () => {
      throw new Error("Unexpected rotation");
    },
    save: vi.fn(async (next: ReviewState) => {
      state = next;
      return true;
    }),
    discardIfDeleted: async () => false,
  } satisfies ReviewWriter;
}
it("rechecks a concurrent winner before grading the same event again", async () => {
  const writer = memoryWriter();
  const insert = writer.save.getMockImplementation()!;
  writer.save.mockImplementationOnce(async (next) => {
    await insert(next);
    return false;
  });
  expect(await recordReview(writer, input)).toMatchObject({ duplicate: true });
  expect(writer.save).toHaveBeenCalledTimes(1);
  expect(await recordReview(writer, { ...input, rating: "again" })).toEqual({
    error: "EVENT_CONFLICT",
  });
  expect(writer.save).toHaveBeenCalledTimes(1);
});
it("retries a different event against the winning version", async () => {
  const writer = memoryWriter();
  const insert = writer.save.getMockImplementation()!;
  writer.save.mockImplementationOnce(async (next) => {
    await insert({ ...next, events: [{ ...next.events[0], id: "other" }] });
    return false;
  });
  expect(await recordReview(writer, input)).toMatchObject({ duplicate: false });
  const state = await writer.load();
  expect(state?.version).toBe(2);
  expect(state?.events.map((event) => event.id)).toEqual(["other", "first"]);
  expect(state?.card.reps).toBe(2);
});
it("returns an archived result without advancing FSRS", async () => {
  const writer = memoryWriter();
  const dueAt = new Date("2026-12-20T00:00:00Z");
  const archivedEvent = async () => ({
    id: input.eventId,
    rating: input.rating,
    reviewedAt: new Date(0),
    dueAt,
  });
  expect(await recordReview({ ...writer, archivedEvent }, input)).toEqual({
    duplicate: true,
    dueAt,
  });
  expect(writer.save).not.toHaveBeenCalled();
});
it("refuses unowned cards before looking up history", async () => {
  const writer = memoryWriter();
  const load = vi.fn(writer.load);
  expect(
    await recordReview({ ...writer, load, ownsCard: async () => false }, input),
  ).toEqual({ error: "NOT_FOUND" });
  expect(load).not.toHaveBeenCalled();
});
