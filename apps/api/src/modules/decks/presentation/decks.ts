import { reviewHistory } from "../../review/history.js";
import { randomUUID } from "node:crypto";
import { parseDeckInput, isStudyMode } from "@nihongo/shared";
import { z } from "zod";
import { reviewStore } from "../../review/infrastructure/reviewStore.js";
import {
  resumeSession,
  type SessionEntry,
} from "../../study/domain/resumeSession.js";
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
    const sessions = await db
      .collection<{
        userId: string;
        deckId: string;
        status: string;
        mode: string;
        entries: SessionEntry[];
        createdAt: Date;
      }>("studySessions")
      .find({ userId: request.userId, status: "active" })
      .toArray();
    const active = new Map<
      string,
      { mode: string; remaining: number; startedAt: Date }
    >();
    if (sessions.length) {
      const ids = sessions.map((s) => s.deckId);
      const { states, includeArchives } = reviewStore(db);
      const [owned, history] = await Promise.all([
        cards
          .find(
            { ownerId: request.userId, deckId: { $in: ids } },
            { projection: { _id: 1, deckId: 1 } },
          )
          .toArray(),
        states
          .find({ userId: request.userId, deckId: { $in: ids } })
          .toArray()
          .then(includeArchives),
      ]);
      for (const session of sessions) {
        if (!isStudyMode(session.mode)) continue;
        const { remaining } = resumeSession(
          session,
          owned.filter((c) => c.deckId === session.deckId),
          history.filter(
            (r) => r.deckId === session.deckId && r.direction === session.mode,
          ),
        );
        if (remaining.length)
          active.set(session.deckId, {
            mode: session.mode,
            remaining: remaining.length,
            startedAt: session.createdAt,
          });
      }
    }
    return items.map((deck) => ({
      ...deckView(deck),
      createdAt: deck.createdAt,
      active: active.get(deck._id),
      archived: deck.archived === true,
      keepReviews: deck.keepReviews !== false,
      pinned: deck.pinned === true,
      studyTime: deck.studyTime ?? null,
      studyDays: deck.studyDays ?? [],
      copiedFrom: sources.get(deck._id),
      cardTypes: byDeck.get(deck._id)?.cardTypes ?? [],
      cardCount: byDeck.get(deck._id)?.cardCount ?? 0,
    }));
  });
  const preferences = z.union([
    z.object({ archived: z.boolean(), keepReviews: z.boolean() }).strict(),
    z.object({ pinned: z.boolean() }).strict(),
    z
      .object({
        studyTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        studyDays: z
          .array(z.number().int().min(0).max(6))
          .min(1)
          .max(7)
          .refine((days) => new Set(days).size === days.length),
      })
      .strict(),
    z.object({ studyTime: z.null(), studyDays: z.tuple([]) }).strict(),
  ]);
  routes.patch<{ Params: { deckId: string } }>(
    "/api/decks/:deckId/preferences",
    async (request, reply) => {
      const input = preferences.safeParse(request.body);
      if (!input.success)
        return reply.code(400).send({ error: "INVALID_PREFERENCES" });
      const result = await decks.updateOne(
        { _id: request.params.deckId, ownerId: request.userId },
        { $set: input.data },
      );
      if (!result.matchedCount)
        return reply.code(404).send({ error: "NOT_FOUND" });
      return input.data;
    },
  );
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
