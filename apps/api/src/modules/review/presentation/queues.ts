import type { FastifyInstance } from "fastify";
import { type Db } from "mongodb";

import {
  buildDeckQueue,
  buildStudyPlan,
  type QueueCard,
} from "../domain/queue.js";
import { isStudyMode } from "@nihongo/shared";
import { reviewStore } from "../infrastructure/reviewStore.js";
import {
  defaults,
  settingsCollection,
} from "../../planning/infrastructure/studySettings.js";
export function registerQueueRoutes(routes: FastifyInstance, db: Db) {
  const { states, includeArchives } = reviewStore(db);
  const settings = settingsCollection(db);
  routes.get("/api/study-plan", async (request) => {
    const ownerId = request.userId;
    const [storedSettings, deckDocs, cardDocs, rawStates] = await Promise.all([
      settings.findOne({ _id: ownerId }),
      db
        .collection<{ _id: string; ownerId: string; title: string }>("decks")
        .find({ ownerId })
        .toArray(),
      db
        .collection<{
          _id: string;
          ownerId: string;
          deckId: string;
          cardType: string;
        }>("cards")
        .find({ ownerId })
        .toArray(),
      states.find({ userId: ownerId }).toArray(),
    ]);
    const allStates = await includeArchives(rawStates);
    const preferences = storedSettings ?? defaults;
    return buildStudyPlan(
      deckDocs,
      cardDocs,
      allStates,
      preferences,
      new Date(),
    );
  });
  routes.get<{
    Params: { deckId: string };
    Querystring: { mode?: string; extra?: string; scope?: string };
  }>("/api/decks/:deckId/queue", async (request, reply) => {
    const mode = request.query.mode;
    if (!isStudyMode(mode))
      return reply.status(400).send({ error: "INVALID_MODE" });
    const deckId = request.params.deckId;
    const ownerId = request.userId;
    const deck = await db
      .collection<{
        _id: string;
        ownerId: string;
        archived?: boolean;
        keepReviews?: boolean;
      }>("decks")
      .findOne({ _id: deckId, ownerId });
    if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
    const [allCards, rawStates, storedSettings] = await Promise.all([
      db
        .collection<QueueCard & { ownerId: string }>("cards")
        .find({ deckId, ownerId })
        .sort({ position: 1, _id: 1 })
        .toArray(),
      states.find({ userId: ownerId }).toArray(),
      settings.findOne({ _id: ownerId }),
    ]);

    const scope = request.query.scope;
    if (scope !== undefined && scope !== "due" && scope !== "fresh")
      return reply.code(400).send({ error: "INVALID_SCOPE" });
    if (deck.archived && deck.keepReviews === false) return [];
    return buildDeckQueue({
      scope: deck.archived ? "due" : scope,
      deckId,
      mode,
      allCards,
      allStates: await includeArchives(rawStates),
      preferences: storedSettings ?? defaults,
      now: Date.now(),
      extra: !deck.archived && !scope && request.query.extra === "true",
    });
  });
}
