import type { Db } from "mongodb";
import { reviewStore } from "./infrastructure/reviewStore.js";
type Scope = { userId: string; deckId: string; direction: string };
export function reviewHistory(db: Db) {
  const { states, archives } = reviewStore(db);
  return {
    async forSession(scope: Scope) {
      const recent = await states.find(scope).toArray();
      const older = await archives.find(scope).toArray();
      return [...recent, ...older];
    },
    async findEvent(scope: Scope & { cardId: string }, eventId: string) {
      const state = await states.findOne(scope);
      const recent = state?.events.find((event) => event.id === eventId);
      if (recent) return recent;
      const chunk = await archives.findOne({ ...scope, "events.id": eventId });
      return chunk?.events.find((event) => event.id === eventId);
    },
    async remove(scope: { deckId: string; userId: string; cardId?: string }) {
      await states.deleteMany(scope);
      await archives.deleteMany(scope);
    },
    reviewedCardIds: (userId: string, deckId: string) =>
      states.distinct("cardId", { userId, deckId }),
    countDue: (userId: string, now: Date, disabled: string[]) =>
      states.countDocuments({
        userId,
        dueAt: { $lte: now },
        ...(disabled.length ? { deckId: { $nin: disabled } } : {}),
      }),
  };
}
