import { createHash } from "node:crypto";
import { MongoServerError, type Db } from "mongodb";
import type { ReviewWriter } from "../application/recordReview.js";
import { reviewStore } from "./reviewStore.js";
export function mongoReviewWriter(db: Db): ReviewWriter {
  const { states, archives } = reviewStore(db);
  const decks = db.collection<{ _id: string; ownerId: string }>("decks");
  const cards = db.collection<{ _id: string; deckId: string; ownerId: string }>(
    "cards",
  );
  return {
    async ownsCard(ownerId, deckId, cardId) {
      return Boolean(
        (await decks.findOne({ _id: deckId, ownerId })) &&
        (await cards.findOne({ _id: cardId, deckId, ownerId })),
      );
    },
    load: (id) => states.findOne({ _id: id }),
    async archivedEvent(id, ownerId, eventId) {
      const archive = await archives.findOne({
        stateId: id,
        userId: ownerId,
        "events.id": eventId,
      });
      return archive?.events.find((event) => event.id === eventId);
    },
    async archive(current) {
      const {
        _id: id,
        userId: ownerId,
        deckId,
        cardId,
        direction: mode,
      } = current;
      const archiveId = createHash("sha256")
        .update(JSON.stringify([id, current.version]))
        .digest("hex");
      try {
        await archives.updateOne(
          { _id: archiveId },
          {
            $setOnInsert: {
              stateId: id,
              userId: ownerId,
              deckId,
              cardId,
              direction: mode,
              events: current.events,
              createdAt: new Date(),
            },
          },
          { upsert: true },
        );
      } catch (error) {
        if (!(error instanceof MongoServerError && error.code === 11000))
          throw error;
      }
      await states.updateOne(
        { _id: id, version: current.version },
        { $set: { events: [] }, $inc: { version: 1 } },
      );
    },
    async save(next) {
      if (next.version === 1) {
        try {
          await states.insertOne(next);
          return true;
        } catch (error) {
          if (error instanceof MongoServerError && error.code === 11000)
            return false;
          throw error;
        }
      }
      const { _id, version, card, dueAt, updatedAt, events } = next;
      const result = await states.updateOne(
        { _id, version: version - 1 },
        { $set: { card, dueAt, updatedAt, events }, $inc: { version: 1 } },
      );
      return result.modifiedCount === 1;
    },
    async discardIfDeleted({ _id: id, userId: ownerId, deckId, cardId }) {
      if (await cards.findOne({ _id: cardId, deckId, ownerId })) return false;
      await states.deleteOne({ _id: id });
      await archives.deleteMany({ stateId: id, userId: ownerId });

      return true;
    },
  };
}
