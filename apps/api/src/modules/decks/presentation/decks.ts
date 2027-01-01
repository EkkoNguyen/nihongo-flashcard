import { reviewHistory } from "../../review/history.js";
import { randomUUID } from "node:crypto";
import { parseDeckInput } from "@nihongo/shared";
import type { FastifyInstance } from "fastify";
import { type Db } from "mongodb";
import { deckView, type CardDocument, type DeckDocument } from "./deckViews.js";
import type { MediaStore } from "../../../media.js";
export function registerDecksRoutes(
  routes: FastifyInstance,
  db: Db,
  mediaStore?: MediaStore,
) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
  const copies = db.collection("deckCopies");
  routes.get("/api/decks", async (request) => {
    const items = await decks
      .find({ ownerId: request.userId })
      .sort({ updatedAt: -1 })
      .toArray();
    const summary = await cards
      .aggregate<{ _id: string; cardTypes: string[]; cardCount: number }>([
        { $match: { ownerId: request.userId } },
        {
          $group: {
            _id: "$deckId",
            cardTypes: { $addToSet: "$cardType" },
            cardCount: { $sum: 1 },
          },
        },
      ])
      .toArray();
    const byDeck = new Map(summary.map((item) => [item._id, item]));
    const origins = await copies
      .find(
        { userId: request.userId },
        {
          projection: { destinationDeckId: 1, sourceDeckId: 1, sourceKind: 1 },
        },
      )
      .toArray();
    const sources = new Map(
      origins.map((copy) => [
        copy.destinationDeckId,
        copy.sourceKind === "system"
          ? copy.sourceDeckId
          : `community:${copy.sourceDeckId}`,
      ]),
    );
    return items.map((deck) => ({
      ...deckView(deck),
      copiedFrom: sources.get(deck._id),
      cardTypes: byDeck.get(deck._id)?.cardTypes ?? [],
      cardCount: byDeck.get(deck._id)?.cardCount ?? 0,
    }));
  });
  routes.post("/api/decks", async (request, reply) => {
    const input = parseDeckInput(request.body);
    if (!input) return reply.status(400).send({ error: "INVALID_DECK" });
    const now = new Date();
    const deck = {
      _id: randomUUID(),
      ownerId: request.userId,
      title: input.title,
      jlptLevel: input.jlptLevel ?? null,
      visibility: "private",
      createdAt: now,
      updatedAt: now,
    };
    await decks.insertOne(deck);
    return reply.status(201).send(deckView(deck));
  });
  routes.patch<{ Params: { deckId: string } }>(
    "/api/decks/:deckId",
    async (request, reply) => {
      const input = parseDeckInput(request.body);
      if (!input) return reply.status(400).send({ error: "INVALID_DECK" });
      const deck = await decks.findOneAndUpdate(
        { _id: request.params.deckId, ownerId: request.userId },
        {
          $set: {
            title: input.title,
            ...(input.jlptLevel !== undefined
              ? { jlptLevel: input.jlptLevel }
              : {}),
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
      return deck
        ? deckView(deck)
        : reply.status(404).send({ error: "NOT_FOUND" });
    },
  );
  routes.delete<{ Params: { deckId: string } }>(
    "/api/decks/:deckId",
    async (request, reply) => {
      const result = await decks.deleteOne({
        _id: request.params.deckId,
        ownerId: request.userId,
      });
      if (!result.deletedCount)
        return reply.status(404).send({ error: "NOT_FOUND" });
      await copies.deleteMany({
        userId: request.userId,
        destinationDeckId: request.params.deckId,
      });
      const ownedCards = await cards
        .find({ deckId: request.params.deckId, ownerId: request.userId })
        .toArray();
      await cards.deleteMany({
        deckId: request.params.deckId,
        ownerId: request.userId,
      });
      await reviewHistory(db).remove({
        deckId: request.params.deckId,
        userId: request.userId,
      });
      await db.collection("studySessions").deleteMany({
        deckId: request.params.deckId,
        userId: request.userId,
      });
      await db
        .collection<{
          _id: string;
          deckPreferences?: {
            deckId: string;
            enabled: boolean;
            priority: number;
          }[];
        }>("studySettings")
        .updateOne(
          { _id: request.userId },
          { $pull: { deckPreferences: { deckId: request.params.deckId } } },
        );
      if (mediaStore) {
        for (const card of ownedCards) {
          if (card.imageKey)
            await mediaStore
              .delete(card.imageKey)
              .catch(() => request.log.warn("Image cleanup failed"));
          if (card.audioKey)
            await mediaStore
              .delete(card.audioKey)
              .catch(() => request.log.warn("Audio cleanup failed"));
        }
      }
      return reply.status(204).send();
    },
  );
  routes.get<{ Params: { deckId: string } }>(
    "/api/decks/:deckId/progress",
    async (request, reply) => {
      const { deckId } = request.params;
      const ownerId = request.userId;
      if (!(await decks.findOne({ _id: deckId, ownerId })))
        return reply.status(404).send({ error: "NOT_FOUND" });
      const [cardIds, reviewedIds] = await Promise.all([
        cards.distinct("_id", { deckId, ownerId }),
        reviewHistory(db).reviewedCardIds(ownerId, deckId),
      ]);
      const current = new Set(cardIds);
      return {
        total: cardIds.length,
        reviewed: reviewedIds.filter((id) => current.has(id)).length,
      };
    },
  );
}
