import { parseVocabularyInput } from "@nihongo/shared";
import type { FastifyInstance } from "fastify";
import { ObjectId, type Db, type Document } from "mongodb";
import {
  type CardDocument,
  type DeckDocument,
} from "../../decks/presentation/deckViews.js";
export function registerPublicDecksRoutes(app: FastifyInstance, db: Db) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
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
}
