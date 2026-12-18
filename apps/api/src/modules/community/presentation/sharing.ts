import { createHash, randomUUID } from "node:crypto";
import { localizedBaseDecks, parseVocabularyInput } from "@nihongo/shared";
import type { FastifyInstance } from "fastify";
import { MongoServerError, type Db } from "mongodb";
import {
  deckView,
  type CardDocument,
  type DeckDocument,
} from "../../decks/presentation/deckViews.js";
export function registerSharingRoutes(routes: FastifyInstance, db: Db) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
  routes.post<{
    Params: { deckId: string };
    Body: { category?: unknown; details?: unknown };
  }>("/api/public-decks/:deckId/reports", async (request, reply) => {
    const { category, details } = request.body ?? {};
    if (
      typeof category !== "string" ||
      !["spam", "harmful", "copyright", "other"].includes(category) ||
      (details !== undefined &&
        (typeof details !== "string" || details.trim().length > 500))
    )
      return reply.status(400).send({ error: "INVALID_REPORT" });
    const deck = await decks.findOne({
      _id: request.params.deckId,
      visibility: "public",
    });
    if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
    if (deck.ownerId === request.userId)
      return reply.status(400).send({ error: "OWN_DECK" });
    const id = createHash("sha256")
      .update(JSON.stringify([request.userId, deck._id]))
      .digest("hex");
    const reports = db.collection<{
      _id: string;
      reporterId: string;
      deckId: string;
      category: string;
      details: string;
      status: string;
      createdAt: Date;
    }>("deckReports");
    try {
      const result = await reports.updateOne(
        { _id: id },
        {
          $setOnInsert: {
            reporterId: request.userId,
            deckId: deck._id,
            category,
            details: typeof details === "string" ? details.trim() : "",
            status: "open",
            createdAt: new Date(),
          },
        },
        { upsert: true },
      );
      return { submitted: true, alreadyReported: result.upsertedCount === 0 };
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000)
        return { submitted: true, alreadyReported: true };
      throw error;
    }
  });
  routes.patch<{
    Params: { deckId: string };
    Body: { visibility?: unknown; showAuthor?: unknown };
  }>("/api/decks/:deckId/visibility", async (request, reply) => {
    const visibility = request.body?.visibility;
    if (visibility !== "private" && visibility !== "public")
      return reply.status(400).send({ error: "INVALID_VISIBILITY" });
    if (
      request.body?.showAuthor !== undefined &&
      typeof request.body.showAuthor !== "boolean"
    )
      return reply.status(400).send({ error: "INVALID_AUTHOR_SETTING" });
    const deck = await decks.findOne({
      _id: request.params.deckId,
      ownerId: request.userId,
    });
    if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
    if (visibility === "public") {
      const count = await cards.countDocuments({
        deckId: deck._id,
        ownerId: request.userId,
      });
      if (!count || count > 200)
        return reply.status(400).send({ error: "PUBLIC_DECK_SIZE" });
    }
    const updated = await decks.findOneAndUpdate(
      { _id: deck._id, ownerId: request.userId },
      {
        $set: {
          visibility,
          showAuthor:
            visibility === "public" && request.body?.showAuthor === true,
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );
    return updated
      ? deckView(updated)
      : reply.status(404).send({ error: "NOT_FOUND" });
  });
  routes.post<{ Params: { deckId: string } }>(
    "/api/public-decks/:deckId/copy",
    async (request, reply) => {
      const source = await decks.findOne({
        _id: request.params.deckId,
        visibility: "public",
      });
      if (!source) return reply.status(404).send({ error: "NOT_FOUND" });
      const sourceCards = await cards
        .find({
          deckId: source._id,
          ownerId: source.ownerId,
        })
        .sort({ position: 1, _id: 1 })
        .limit(200)
        .toArray();
      const sourceCount = await cards.countDocuments({
        deckId: source._id,
        ownerId: source.ownerId,
      });
      if (sourceCount > 200)
        return reply.status(409).send({ error: "PUBLIC_DECK_SIZE" });
      if (!sourceCards.length)
        return reply.status(400).send({ error: "EMPTY_DECK" });
      const publicCards = sourceCards.map((item) =>
        parseVocabularyInput(item.content),
      );
      if (publicCards.some((item) => item === null))
        return reply.status(409).send({ error: "INVALID_PUBLIC_CARD" });
      const now = new Date();
      const copy = {
        _id: randomUUID(),
        ownerId: request.userId,
        title: source.title,
        jlptLevel:
          typeof source.jlptLevel === "string" ? source.jlptLevel : null,
        visibility: "private",
        createdAt: now,
        updatedAt: now,
      };
      await decks.insertOne(copy);
      try {
        await cards.insertMany(
          publicCards.map((content, position) => ({
            _id: randomUUID(),
            ownerId: request.userId,
            deckId: copy._id,
            cardType: content!.cardType ?? "vocabulary",
            position,
            content: content!,
            createdAt: now,
            updatedAt: now,
          })),
        );
        if (!(await decks.findOne({ _id: source._id, visibility: "public" })))
          throw new Error("SOURCE_UNAVAILABLE");
      } catch (error) {
        await cards.deleteMany({ ownerId: request.userId, deckId: copy._id });
        await decks.deleteOne({ _id: copy._id, ownerId: request.userId });
        if (error instanceof Error && error.message === "SOURCE_UNAVAILABLE")
          return reply.status(404).send({ error: "NOT_FOUND" });
        throw error;
      }
      return reply.status(201).send(deckView(copy));
    },
  );
  routes.post<{
    Params: { baseDeckId: string };
    Body: { locale?: unknown } | undefined;
  }>("/api/base-decks/:baseDeckId/copy", async (request, reply) => {
    const locale = request.body?.locale ?? "vi";
    if (locale !== "vi" && locale !== "en")
      return reply.status(400).send({ error: "INVALID_LOCALE" });
    const source = localizedBaseDecks(locale).find(
      (deck) => deck.id === request.params.baseDeckId,
    );
    if (!source) return reply.status(404).send({ error: "NOT_FOUND" });
    const now = new Date();
    const deck = {
      _id: randomUUID(),
      ownerId: request.userId,
      title: source.title,
      jlptLevel: source.jlptLevel ?? null,
      visibility: "private",
      createdAt: now,
      updatedAt: now,
    };
    await decks.insertOne(deck);
    try {
      await cards.insertMany(
        source.cards.map((content, position) => ({
          _id: randomUUID(),
          ownerId: request.userId,
          deckId: deck._id,
          cardType: content.cardType ?? "vocabulary",
          position,
          content,
          createdAt: now,
          updatedAt: now,
        })),
      );
    } catch (error) {
      await cards.deleteMany({ ownerId: request.userId, deckId: deck._id });
      await decks.deleteOne({ _id: deck._id, ownerId: request.userId });
      throw error;
    }
    return reply.status(201).send(deckView(deck));
  });
}
