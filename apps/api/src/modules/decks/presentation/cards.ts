import { reviewHistory } from "../../review/history.js";
import { randomUUID } from "node:crypto";
import { parseVocabularyInput } from "@nihongo/shared";
import type { FastifyInstance } from "fastify";
import { type Db } from "mongodb";
import { cardView, type CardDocument, type DeckDocument } from "./deckViews.js";
import type { MediaStore } from "../../../media.js";
export function registerCardsRoutes(
  routes: FastifyInstance,
  db: Db,
  mediaStore?: MediaStore,
) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
  routes.get<{ Params: { deckId: string } }>(
    "/api/decks/:deckId/cards",
    async (request, reply) => {
      const deck = await decks.findOne({
        _id: request.params.deckId,
        ownerId: request.userId,
      });
      if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
      return (
        await cards
          .find({
            deckId: deck._id,
            ownerId: request.userId,
          })
          .sort({ position: 1, createdAt: 1, _id: 1 })
          .toArray()
      ).map(cardView);
    },
  );
  routes.post<{ Params: { deckId: string } }>(
    "/api/decks/:deckId/cards",
    async (request, reply) => {
      const input = parseVocabularyInput(request.body);
      if (!input) return reply.status(400).send({ error: "INVALID_CARD" });
      const deck = await decks.findOne({
        _id: request.params.deckId,
        ownerId: request.userId,
      });
      if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
      const now = new Date();
      const lastCard = await cards
        .find({ deckId: deck._id, ownerId: request.userId })
        .sort({ position: -1 })
        .limit(1)
        .next();
      const card = {
        _id: randomUUID(),
        ownerId: request.userId,
        deckId: deck._id,
        cardType: input.cardType ?? "vocabulary",
        position:
          typeof lastCard?.position === "number" ? lastCard.position + 1 : 0,
        content: input,
        createdAt: now,
        updatedAt: now,
      };
      await cards.insertOne(card);
      // A deck may be deleted while this request is inserting its card.
      if (!(await decks.findOne({ _id: deck._id, ownerId: request.userId }))) {
        await cards.deleteOne({ _id: card._id, ownerId: request.userId });
        return reply.status(404).send({ error: "NOT_FOUND" });
      }
      return reply.status(201).send(cardView(card));
    },
  );
  routes.patch<{ Params: { deckId: string; cardId: string } }>(
    "/api/decks/:deckId/cards/:cardId",
    async (request, reply) => {
      const input = parseVocabularyInput(request.body);
      if (!input) return reply.status(400).send({ error: "INVALID_CARD" });
      const deck = await decks.findOne({
        _id: request.params.deckId,
        ownerId: request.userId,
      });
      if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
      const card = await cards.findOneAndUpdate(
        {
          _id: request.params.cardId,
          deckId: deck._id,
          ownerId: request.userId,
        },
        {
          $set: {
            cardType: input.cardType ?? "vocabulary",
            "content.cardType": input.cardType ?? "vocabulary",
            "content.cloze": input.cloze ?? "",
            "content.tags": input.tags ?? [],
            "content.distractors": input.distractors ?? [],
            "content.japanese": input.japanese,
            "content.meaning": input.meaning,
            "content.reading": input.reading,
            ...(input.example !== undefined
              ? { "content.example": input.example }
              : {}),
            ...(input.translation !== undefined
              ? { "content.translation": input.translation }
              : {}),
            ...(input.notes !== undefined
              ? { "content.notes": input.notes }
              : {}),
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      );
      return card
        ? cardView(card)
        : reply.status(404).send({ error: "NOT_FOUND" });
    },
  );
  routes.delete<{ Params: { deckId: string; cardId: string } }>(
    "/api/decks/:deckId/cards/:cardId",
    async (request, reply) => {
      const deck = await decks.findOne({
        _id: request.params.deckId,
        ownerId: request.userId,
      });
      if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
      const result = await cards.findOneAndDelete({
        _id: request.params.cardId,
        deckId: deck._id,
        ownerId: request.userId,
      });
      if (!result) return reply.status(404).send({ error: "NOT_FOUND" });
      await reviewHistory(db).remove({
        deckId: deck._id,
        cardId: request.params.cardId,
        userId: request.userId,
      });
      if (result.imageKey && mediaStore)
        await mediaStore
          .delete(result.imageKey)
          .catch(() => request.log.warn("Image cleanup failed"));
      if (result.audioKey && mediaStore)
        await mediaStore
          .delete(result.audioKey)
          .catch(() => request.log.warn("Audio cleanup failed"));
      return reply.status(204).send();
    },
  );
}
