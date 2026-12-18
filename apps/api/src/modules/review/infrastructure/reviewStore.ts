import type { Db } from "mongodb";
import {
  mergeReviewEvents,
  type ReviewEvent,
  type ReviewState,
} from "../domain/reviewHistory.js";
export type ReviewArchive = {
  _id: string;
  stateId: string;
  userId: string;
  deckId: string;
  cardId: string;
  direction: string;
  events: ReviewEvent[];
  createdAt: Date;
};
export const archiveCollection = (db: Db) =>
  db.collection<ReviewArchive>("reviewArchives");
export function reviewStore(db: Db) {
  const states = db.collection<ReviewState>("reviewStates");
  const archives = archiveCollection(db);
  const includeArchives = async (items: ReviewState[]) => {
    if (!items.length) return items;
    const chunks = await archives
      .find({ stateId: { $in: items.map((item) => item._id) } })
      .toArray();
    const grouped = new Map<string, ReviewEvent[][]>();
    for (const chunk of chunks)
      grouped.set(chunk.stateId, [
        ...(grouped.get(chunk.stateId) ?? []),
        chunk.events,
      ]);
    return items.map((item) => ({
      ...item,
      events: mergeReviewEvents(item.events, ...(grouped.get(item._id) ?? [])),
    }));
  };
  return { states, archives, includeArchives };
}
