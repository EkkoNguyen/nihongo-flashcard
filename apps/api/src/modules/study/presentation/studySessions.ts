import { studySessionId as idFor } from "../application/guestHandoff.js";
import { reviewHistory } from "../../review/history.js";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Db } from "mongodb";

import { isStudyMode, isReviewRating, validDuration } from "@nihongo/shared";
import {
  resumeSession,
  type SessionEntry,
  type Pending,
} from "../domain/resumeSession.js";
type StoredSession = {
  _id: string;
  userId: string;
  deckId: string;
  mode: string;
  originalTotal?: number;
  status: "active" | "completed";
  createdAt: Date;
  sessionId: string;
  entries: SessionEntry[];
  pending?: Pending;
};

export function registerStudySessions(routes: FastifyInstance, db: Db) {
  const sessions = db.collection<StoredSession>("studySessions");
  const decks = db.collection<{ _id: string; ownerId: string }>("decks");
  const cards = db.collection<{ _id: string; ownerId: string; deckId: string }>(
    "cards",
  );
  const history = reviewHistory(db);
  routes.get<{ Params: { deckId: string } }>(
    "/api/decks/:deckId/session",
    async (request, reply) => {
      const { deckId } = request.params;
      const userId = request.userId;
      if (!(await decks.findOne({ _id: deckId, ownerId: userId })))
        return reply.status(404).send({ error: "NOT_FOUND" });
      const session = await sessions.findOne({
        _id: idFor(userId, deckId),
        userId,
        status: "active",
      });
      if (!session) return null;
      const [owned, reviews] = await Promise.all([
        cards
          .find({
            _id: { $in: session.entries.map((entry) => entry.cardId) },
            deckId,
            ownerId: userId,
          })
          .toArray(),
        history.forSession({ userId, deckId, direction: session.mode }),
      ]);
      const { remaining, pending } = resumeSession(session, owned, reviews);
      if (!remaining.length) {
        await sessions.updateOne(
          { _id: session._id, sessionId: session.sessionId },
          { $set: { status: "completed" } },
        );
        return null;
      }
      if (!pending && session.pending)
        await sessions.updateOne(
          {
            _id: session._id,
            sessionId: session.sessionId,
            "pending.eventId": session.pending.eventId,
          },
          { $unset: { pending: "" } },
        );
      return {
        sessionId: session.sessionId,
        mode: session.mode,
        ...(session.originalTotal
          ? { originalTotal: session.originalTotal }
          : {}),
        remaining,
        ...(pending ? { pending } : {}),
      };
    },
  );
  routes.post<{
    Params: { deckId: string };
    Body: { mode?: unknown; cards?: unknown };
  }>("/api/decks/:deckId/session", async (request, reply) => {
    const { mode, cards: ids } = request.body ?? {};
    if (
      !isStudyMode(mode) ||
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 10000 ||
      !ids.every((id) => typeof id === "string" && id.length <= 100) ||
      new Set(ids).size !== ids.length
    )
      return reply.status(400).send({ error: "INVALID_SESSION" });
    const { deckId } = request.params;
    const userId = request.userId;
    if (!(await decks.findOne({ _id: deckId, ownerId: userId })))
      return reply.status(404).send({ error: "NOT_FOUND" });
    if (
      (await cards.countDocuments({
        _id: { $in: ids },
        deckId,
        ownerId: userId,
      })) !== ids.length
    )
      return reply.status(404).send({ error: "NOT_FOUND" });
    const value: StoredSession = {
      _id: idFor(userId, deckId),
      userId,
      deckId,
      mode,
      status: "active",
      createdAt: new Date(),
      sessionId: randomUUID(),
      entries: ids.map((cardId) => ({ cardId, eventId: randomUUID() })),
    };
    await sessions.replaceOne({ _id: value._id, userId }, value, {
      upsert: true,
    });
    if (!(await decks.findOne({ _id: deckId, ownerId: userId }))) {
      await sessions.deleteOne({
        _id: value._id,
        sessionId: value.sessionId,
      });
      return reply.status(404).send({ error: "NOT_FOUND" });
    }
    return { sessionId: value.sessionId, mode, remaining: value.entries };
  });
  routes.post<{
    Params: { deckId: string };
    Body: {
      sessionId?: unknown;
      cardId?: unknown;
      eventId?: unknown;
      rating?: unknown;
      durationMs?: unknown;
    };
  }>("/api/decks/:deckId/session/pending", async (request, reply) => {
    const { sessionId, cardId, eventId, rating, durationMs } =
      request.body ?? {};
    if (
      !validDuration(durationMs) ||
      typeof sessionId !== "string" ||
      typeof cardId !== "string" ||
      typeof eventId !== "string" ||
      !isReviewRating(rating)
    )
      return reply.status(400).send({ error: "INVALID_PENDING" });
    const key = idFor(request.userId, request.params.deckId);
    const session = await sessions.findOne({
      _id: key,
      userId: request.userId,
      sessionId,
    });
    if (
      !session ||
      !session.entries.some(
        (item) => item.cardId === cardId && item.eventId === eventId,
      )
    )
      return reply.status(409).send({ error: "SESSION_CHANGED" });
    const findRecorded = () =>
      history.findEvent(
        {
          userId: request.userId,
          deckId: request.params.deckId,
          cardId,
          direction: session.mode,
        },
        eventId,
      );
    const recorded = await findRecorded();
    if (recorded)
      return recorded.rating === rating
        ? { ok: true }
        : reply.status(409).send({ error: "PENDING_CONFLICT" });
    if (session.status === "completed")
      return reply.status(409).send({ error: "SESSION_CHANGED" });
    if (
      session.pending &&
      (session.pending.eventId !== eventId || session.pending.rating !== rating)
    )
      return reply.status(409).send({ error: "PENDING_CONFLICT" });
    const changed = await sessions.updateOne(
      {
        _id: key,
        sessionId,
        $or: [
          { pending: { $exists: false } },
          { "pending.eventId": eventId, "pending.rating": rating },
        ],
      },
      {
        $set: {
          pending: {
            cardId,
            eventId,
            rating,
            ...(typeof durationMs === "number" ? { durationMs } : {}),
          },
        },
      },
    );
    if (!changed.matchedCount)
      return reply.status(409).send({ error: "PENDING_CONFLICT" });
    const recordedAfterUpdate = await findRecorded();
    if (recordedAfterUpdate) {
      await sessions.updateOne(
        { _id: key, sessionId, "pending.eventId": eventId },
        { $unset: { pending: "" } },
      );
      if (recordedAfterUpdate.rating !== rating)
        return reply.status(409).send({ error: "PENDING_CONFLICT" });
    }
    return { ok: true };
  });
}
