import { createHash } from "node:crypto";
import { parseVocabularyInput } from "@nihongo/shared";
import type { FastifyInstance } from "fastify";
import { MongoServerError, type Db } from "mongodb";
import { type CardDocument, type DeckDocument } from "./deckViews.js";
export function registerImportRoutes(routes: FastifyInstance, db: Db) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
  routes.post<{
    Params: { deckId: string };
    Body: { requestId?: unknown; cards?: unknown };
  }>("/api/decks/:deckId/import", async (request, reply) => {
    const { requestId, cards: input } = request.body ?? {};
    if (
      typeof requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        requestId,
      ) ||
      !Array.isArray(input) ||
      input.length < 1 ||
      input.length > 200
    )
      return reply.status(400).send({ error: "INVALID_IMPORT" });
    const parsed = input.map(parseVocabularyInput);
    if (parsed.some((card) => card === null))
      return reply.status(400).send({ error: "INVALID_CARD" });
    const ownerId = request.userId;
    const deckId = request.params.deckId;
    const deck = await decks.findOne({ _id: deckId, ownerId });
    if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
    const hash = (value: string) =>
      createHash("sha256").update(value).digest("hex");
    const jobId = hash(JSON.stringify([ownerId, deckId, requestId]));
    const payloadHash = hash(JSON.stringify(parsed));
    const jobs = db.collection<{
      _id: string;
      userId: string;
      deckId: string;
      payloadHash: string;
      completed: boolean;
      count: number;
    }>("cardImports");
    try {
      await jobs.updateOne(
        { _id: jobId },
        {
          $setOnInsert: {
            userId: ownerId,
            deckId,
            payloadHash,
            completed: false,
            count: parsed.length,
          },
        },
        { upsert: true },
      );
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === 11000))
        throw error;
    }
    const job = await jobs.findOne({ _id: jobId });
    if (!job || job.payloadHash !== payloadHash)
      return reply.status(409).send({ error: "IMPORT_CONFLICT" });
    if (job.completed) return { imported: job.count, duplicate: true };
    const now = new Date();
    const last = await cards
      .find({ deckId, ownerId })
      .sort({ position: -1 })
      .limit(1)
      .next();
    const basePosition =
      typeof last?.position === "number" ? last.position + 1 : 0;
    const ids = parsed.map((_, index) => hash(JSON.stringify([jobId, index])));
    const operations = parsed.map((content, index) => ({
      updateOne: {
        filter: { _id: ids[index], deckId, ownerId },
        update: {
          $setOnInsert: {
            cardType: content!.cardType ?? "vocabulary",
            position: basePosition + index,
            content: content!,
            createdAt: now,
            updatedAt: now,
          },
        },
        upsert: true,
      },
    }));
    for (let attempt = 0; ; attempt++) {
      try {
        await cards.bulkWrite(operations);
        break;
      } catch (error) {
        if (
          !(error instanceof MongoServerError && error.code === 11000) ||
          attempt >= 2
        )
          throw error;
      }
    }
    if (!(await decks.findOne({ _id: deckId, ownerId }))) {
      await cards.deleteMany({ _id: { $in: ids }, deckId, ownerId });
      return reply.status(404).send({ error: "NOT_FOUND" });
    }
    await jobs.updateOne({ _id: jobId }, { $set: { completed: true } });
    return { imported: parsed.length, duplicate: false };
  });
}
