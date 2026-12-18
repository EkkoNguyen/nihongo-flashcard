import { mongoReviewWriter } from "../infrastructure/mongoReviewWriter.js";
import type { FastifyInstance } from "fastify";
import { type Db } from "mongodb";

import { isStudyMode, isReviewRating, validDuration } from "@nihongo/shared";
import { reviewStore } from "../infrastructure/reviewStore.js";
import { recordReview } from "../application/recordReview.js";
export function registerReviewRoutes(routes: FastifyInstance, db: Db) {
  const writer = mongoReviewWriter(db);
  const { states, includeArchives } = reviewStore(db);
  routes.get("/api/reviews", async (request) => {
    const entries = await includeArchives(
      await states.find({ userId: request.userId }).toArray(),
    );
    return entries.map(({ deckId, cardId, direction, dueAt, events }) => ({
      deckId,
      cardId,
      direction,
      dueAt,
      events,
    }));
  });
  routes.post<{
    Params: { deckId: string; cardId: string };
    Body: {
      mode?: unknown;
      rating?: unknown;
      eventId?: unknown;
      durationMs?: unknown;
    };
  }>("/api/decks/:deckId/cards/:cardId/reviews", async (request, reply) => {
    const { mode, rating, eventId, durationMs } = request.body ?? {};
    if (
      !validDuration(durationMs) ||
      !isStudyMode(mode) ||
      !isReviewRating(rating) ||
      typeof eventId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        eventId,
      )
    )
      return reply.status(400).send({ error: "INVALID_REVIEW" });
    const { deckId, cardId } = request.params;
    const ownerId = request.userId;

    const result = await recordReview(writer, {
      ownerId,
      deckId,
      cardId,
      mode,
      rating,
      eventId,
      durationMs,
    });
    if ("error" in result)
      return reply
        .status(result.error === "NOT_FOUND" ? 404 : 409)
        .send(result);
    return result;
  });
}
