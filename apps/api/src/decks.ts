import { createHash, randomUUID } from "node:crypto";
import { fromNodeHeaders } from "better-auth/node";
import {
  localizedBaseDecks,
  parseDeckInput,
  parseVocabularyInput,
} from "@nihongo/shared";
import type { FastifyInstance } from "fastify";
import { MongoServerError, ObjectId, type Db, type Document } from "mongodb";
import type { Auth } from "./auth.js";
import type { MediaStore } from "./media.js";

type DeckDocument = Document & { _id: string; ownerId: string; title: string };
type CardDocument = Document & {
  _id: string;
  ownerId: string;
  deckId: string;
  content: { japanese: string; meaning: string; reading: string };
  audioKey?: string;
  audioType?: string;
  imageKey?: string;
  imageType?: string;
};

export const registerDeckRoutes = (
  app: FastifyInstance,
  db: Db,
  auth: Auth,
  mediaStore?: MediaStore,
) => {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
  const deckView = (deck: DeckDocument) => ({
    id: deck._id,
    title: deck.title,
    visibility: deck.visibility === "public" ? "public" : "private",
    jlptLevel: typeof deck.jlptLevel === "string" ? deck.jlptLevel : null,
    showAuthor: deck.showAuthor === true,
  });
  const publicAuthor = async (deck: {
    ownerId: string;
    showAuthor?: boolean;
  }) => {
    if (!deck.showAuthor) return null;
    const ids: (string | ObjectId)[] = [deck.ownerId];
    if (ObjectId.isValid(deck.ownerId)) ids.push(new ObjectId(deck.ownerId));
    const user = await db
      .collection<{ _id: string | ObjectId; name?: string }>("user")
      .findOne({ _id: { $in: ids } }, { projection: { name: 1 } });
    return typeof user?.name === "string" && user.name.trim()
      ? user.name.trim().slice(0, 100)
      : null;
  };
  const cardView = (card: CardDocument) => ({
    id: card._id,
    deckId: card.deckId,
    ...card.content,
    hasAudio: Boolean(card.audioKey),
    hasImage: Boolean(card.imageKey),
  });

  app.get<{
    Querystring: { q?: string; level?: string; type?: string; offset?: string };
  }>("/api/public-decks", async (request, reply) => {
    const { q = "", level = "", type = "", offset = "0" } = request.query;
    if (
      typeof q !== "string" ||
      typeof level !== "string" ||
      typeof type !== "string" ||
      typeof offset !== "string" ||
      q.length > 120 ||
      (level && !["N5", "N4", "N3", "N2", "N1"].includes(level)) ||
      (type && !["vocabulary", "kanji", "grammar"].includes(type)) ||
      !/^\d{1,5}$/.test(offset)
    )
      return reply.status(400).send({ error: "INVALID_FILTER" });
    const filter: Document = { visibility: "public" };
    if (q.trim())
      filter.title = {
        $regex: q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    if (level) filter.jlptLevel = level;
    const available = await decks
      .aggregate<{
        _id: string;
        title: string;
        ownerId: string;
        showAuthor?: boolean;
        jlptLevel?: string | null;
        stats: { count: number; types: string[] };
      }>([
        { $match: filter },
        { $sort: { updatedAt: -1, _id: 1 } },
        {
          $lookup: {
            from: "cards",
            let: { deck: "$_id", owner: "$ownerId" },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$deckId", "$$deck"] },
                      { $eq: ["$ownerId", "$$owner"] },
                    ],
                  },
                },
              },
              {
                $group: {
                  _id: null,
                  count: { $sum: 1 },
                  types: { $addToSet: "$cardType" },
                },
              },
            ],
            as: "stats",
          },
        },
        { $unwind: "$stats" },
        {
          $match: {
            "stats.count": { $gte: 1, $lte: 200 },
            ...(type ? { "stats.types": type } : {}),
          },
        },
        { $skip: Number(offset) },
        { $limit: 51 },
      ])
      .toArray();
    return Promise.all(
      available.map(async (deck) => ({
        id: deck._id,
        title: deck.title,
        jlptLevel: typeof deck.jlptLevel === "string" ? deck.jlptLevel : null,
        cardTypes: deck.stats.types,
        count: deck.stats.count,
        author: await publicAuthor(deck),
      })),
    );
  });
  app.get<{ Params: { deckId: string } }>(
    "/api/public-decks/:deckId",
    async (request, reply) => {
      const deck = await decks.findOne({
        _id: request.params.deckId,
        visibility: "public",
      });
      if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
      const count = await cards.countDocuments({
        deckId: deck._id,
        ownerId: deck.ownerId,
      });
      if (!count || count > 200)
        return reply.status(409).send({ error: "PUBLIC_DECK_SIZE" });
      const items = await cards
        .find({
          deckId: deck._id,
          ownerId: deck.ownerId,
        })
        .sort({ position: 1, _id: 1 })
        .limit(200)
        .toArray();
      const publicCards = items.map((item) =>
        parseVocabularyInput(item.content),
      );
      if (publicCards.some((item) => item === null))
        return reply.status(409).send({ error: "INVALID_PUBLIC_CARD" });
      return {
        id: deck._id,
        title: deck.title,
        jlptLevel: typeof deck.jlptLevel === "string" ? deck.jlptLevel : null,
        author: await publicAuthor({
          ownerId: deck.ownerId,
          showAuthor: deck.showAuthor === true,
        }),
        description: "Bộ thẻ cộng đồng",
        icon: "📘",
        cards: publicCards,
      };
    },
  );

  app.register(async (routes) => {
    routes.addHook("preHandler", async (request, reply) => {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });
      if (!session) return reply.status(401).send({ error: "UNAUTHORIZED" });
      request.userId = session.user.id;
    });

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
      return items.map((deck) => ({
        ...deckView(deck),
        cardTypes: byDeck.get(deck._id)?.cardTypes ?? [],
        cardCount: byDeck.get(deck._id)?.cardCount ?? 0,
      }));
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
      const ids = parsed.map((_, index) =>
        hash(JSON.stringify([jobId, index])),
      );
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
        const ownedCards = await cards
          .find({ deckId: request.params.deckId, ownerId: request.userId })
          .toArray();
        await cards.deleteMany({
          deckId: request.params.deckId,
          ownerId: request.userId,
        });
        await db.collection("reviewStates").deleteMany({
          deckId: request.params.deckId,
          userId: request.userId,
        });
        await db.collection("reviewArchives").deleteMany({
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
          db
            .collection("reviewStates")
            .distinct("cardId", { deckId, userId: ownerId }),
        ]);
        const current = new Set(cardIds);
        return {
          total: cardIds.length,
          reviewed: reviewedIds.filter((id) => current.has(id)).length,
        };
      },
    );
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
        if (
          !(await decks.findOne({ _id: deck._id, ownerId: request.userId }))
        ) {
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
        await db.collection("reviewStates").deleteMany({
          deckId: deck._id,
          cardId: request.params.cardId,
          userId: request.userId,
        });
        await db.collection("reviewArchives").deleteMany({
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
    routes.post<{ Params: { deckId: string; cardId: string } }>(
      "/api/decks/:deckId/cards/:cardId/audio",
      async (request, reply) => {
        if (!mediaStore)
          return reply.status(503).send({ error: "MEDIA_NOT_CONFIGURED" });
        const filter = {
          _id: request.params.cardId,
          deckId: request.params.deckId,
          ownerId: request.userId,
        };
        const deck = await decks.findOne({
          _id: request.params.deckId,
          ownerId: request.userId,
        });
        const card = deck && (await cards.findOne(filter));
        if (!card) return reply.status(404).send({ error: "NOT_FOUND" });
        const file = await request.file();
        if (!file) return reply.status(400).send({ error: "AUDIO_REQUIRED" });
        const type = file.mimetype.split(";")[0];
        const data = await file.toBuffer();
        const valid =
          (type === "audio/mpeg" &&
            (data.subarray(0, 3).toString() === "ID3" ||
              (data[0] === 0xff && (data[1] & 0xe0) === 0xe0))) ||
          (type === "audio/wav" &&
            data.subarray(0, 4).toString() === "RIFF" &&
            data.subarray(8, 12).toString() === "WAVE") ||
          (type === "audio/ogg" && data.subarray(0, 4).toString() === "OggS") ||
          (type === "audio/webm" &&
            data
              .subarray(0, 4)
              .equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) ||
          (type === "audio/mp4" && data.subarray(4, 8).toString() === "ftyp");
        if (!valid) return reply.status(400).send({ error: "INVALID_AUDIO" });
        const key = await mediaStore.put(data, type);
        let previous: CardDocument | null;
        try {
          previous = await cards.findOneAndUpdate(
            filter,
            { $set: { audioKey: key, audioType: type, updatedAt: new Date() } },
            { returnDocument: "before" },
          );
          if (!previous) {
            await mediaStore.delete(key);
            return reply.status(404).send({ error: "NOT_FOUND" });
          }
        } catch (error) {
          await mediaStore.delete(key);
          throw error;
        }
        if (previous.audioKey)
          await mediaStore
            .delete(previous.audioKey)
            .catch(() => request.log.warn("Previous audio cleanup failed"));
        return { hasAudio: true };
      },
    );
    routes.get<{ Params: { deckId: string; cardId: string } }>(
      "/api/decks/:deckId/cards/:cardId/audio",
      async (request, reply) => {
        if (!mediaStore)
          return reply.status(503).send({ error: "MEDIA_NOT_CONFIGURED" });
        const deck = await decks.findOne({
          _id: request.params.deckId,
          ownerId: request.userId,
        });
        const card =
          deck &&
          (await cards.findOne({
            _id: request.params.cardId,
            deckId: deck._id,
            ownerId: request.userId,
          }));
        if (!card?.audioKey || !card.audioType)
          return reply.status(404).send({ error: "NOT_FOUND" });
        const data = await mediaStore.get(card.audioKey);
        return reply
          .header("Cache-Control", "private, no-store")
          .header("X-Content-Type-Options", "nosniff")
          .type(card.audioType)
          .send(data);
      },
    );
    routes.delete<{ Params: { deckId: string; cardId: string } }>(
      "/api/decks/:deckId/cards/:cardId/audio",
      async (request, reply) => {
        if (!mediaStore)
          return reply.status(503).send({ error: "MEDIA_NOT_CONFIGURED" });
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
            $unset: { audioKey: "", audioType: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "before" },
        );
        if (!card?.audioKey)
          return reply.status(404).send({ error: "NOT_FOUND" });
        await mediaStore
          .delete(card.audioKey)
          .catch(() => request.log.warn("Audio cleanup failed"));
        return reply.status(204).send();
      },
    );
    routes.post<{ Params: { deckId: string; cardId: string } }>(
      "/api/decks/:deckId/cards/:cardId/image",
      async (request, reply) => {
        if (!mediaStore)
          return reply.status(503).send({ error: "MEDIA_NOT_CONFIGURED" });
        const filter = {
          _id: request.params.cardId,
          deckId: request.params.deckId,
          ownerId: request.userId,
        };
        const deck = await decks.findOne({
          _id: request.params.deckId,
          ownerId: request.userId,
        });
        const card = deck && (await cards.findOne(filter));
        if (!card) return reply.status(404).send({ error: "NOT_FOUND" });
        const file = await request.file();
        if (!file) return reply.status(400).send({ error: "IMAGE_REQUIRED" });
        const type = file.mimetype.split(";")[0];
        const data = await file.toBuffer();
        const valid =
          (type === "image/png" &&
            data
              .subarray(0, 8)
              .equals(
                Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
              )) ||
          (type === "image/jpeg" &&
            data.length >= 4 &&
            data[0] === 0xff &&
            data[1] === 0xd8 &&
            data[2] === 0xff) ||
          (type === "image/webp" &&
            data.subarray(0, 4).toString() === "RIFF" &&
            data.subarray(8, 12).toString() === "WEBP");
        if (!valid) return reply.status(400).send({ error: "INVALID_IMAGE" });
        const key = await mediaStore.put(data, type);
        let previous: CardDocument | null;
        try {
          previous = await cards.findOneAndUpdate(
            filter,
            { $set: { imageKey: key, imageType: type, updatedAt: new Date() } },
            { returnDocument: "before" },
          );
          if (!previous) {
            await mediaStore.delete(key);
            return reply.status(404).send({ error: "NOT_FOUND" });
          }
        } catch (error) {
          await mediaStore.delete(key);
          throw error;
        }
        if (previous.imageKey)
          await mediaStore
            .delete(previous.imageKey)
            .catch(() => request.log.warn("Previous image cleanup failed"));
        return { hasImage: true };
      },
    );
    routes.get<{ Params: { deckId: string; cardId: string } }>(
      "/api/decks/:deckId/cards/:cardId/image",
      async (request, reply) => {
        if (!mediaStore)
          return reply.status(503).send({ error: "MEDIA_NOT_CONFIGURED" });
        const deck = await decks.findOne({
          _id: request.params.deckId,
          ownerId: request.userId,
        });
        const card =
          deck &&
          (await cards.findOne({
            _id: request.params.cardId,
            deckId: deck._id,
            ownerId: request.userId,
          }));
        if (!card?.imageKey || !card.imageType)
          return reply.status(404).send({ error: "NOT_FOUND" });
        const data = await mediaStore.get(card.imageKey);
        return reply
          .header("Cache-Control", "private, no-store")
          .header("X-Content-Type-Options", "nosniff")
          .type(card.imageType)
          .send(data);
      },
    );
    routes.delete<{ Params: { deckId: string; cardId: string } }>(
      "/api/decks/:deckId/cards/:cardId/image",
      async (request, reply) => {
        if (!mediaStore)
          return reply.status(503).send({ error: "MEDIA_NOT_CONFIGURED" });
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
            $unset: { imageKey: "", imageType: "" },
            $set: { updatedAt: new Date() },
          },
          { returnDocument: "before" },
        );
        if (!card?.imageKey)
          return reply.status(404).send({ error: "NOT_FOUND" });
        await mediaStore
          .delete(card.imageKey)
          .catch(() => request.log.warn("Image cleanup failed"));
        return reply.status(204).send();
      },
    );
  });
};

declare module "fastify" {
  interface FastifyRequest {
    userId: string;
  }
}
