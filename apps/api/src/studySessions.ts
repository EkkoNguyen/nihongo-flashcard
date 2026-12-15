import { createHash, randomUUID } from "node:crypto";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import type { Db } from "mongodb";
import type { Auth } from "./auth.js";
import { archiveCollection } from "./reviewHistory.js";

type SessionEntry = { cardId: string; eventId: string };
type Pending = {
  cardId: string;
  eventId: string;
  rating: string;
  durationMs?: number;
};
type StoredSession = {
  _id: string;
  userId: string;
  deckId: string;
  mode: string;
  status: "active" | "completed";
  createdAt: Date;
  sessionId: string;
  entries: SessionEntry[];
  pending?: Pending;
};
const modes = [
  "meaning",
  "word",
  "typing",
  "multiple",
  "listening",
  "kanji",
  "grammar",
];
const ratings = ["again", "hard", "good", "easy"];
const idFor = (userId: string, deckId: string) =>
  createHash("sha256")
    .update(JSON.stringify([userId, deckId]))
    .digest("hex");

export function registerStudySessions(
  app: FastifyInstance,
  db: Db,
  auth: Auth,
) {
  const sessions = db.collection<StoredSession>("studySessions");
  const decks = db.collection<{ _id: string; ownerId: string }>("decks");
  const cards = db.collection<{ _id: string; ownerId: string; deckId: string }>(
    "cards",
  );
  const states = db.collection<{
    userId: string;
    deckId: string;
    direction: string;
    cardId: string;
    events: { id: string; rating: string }[];
  }>("reviewStates");
  app.register(async (routes) => {
    routes.addHook("preHandler", async (request, reply) => {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });
      if (!session) return reply.status(401).send({ error: "UNAUTHORIZED" });
      request.userId = session.user.id;
    });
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
          states.find({ userId, deckId, direction: session.mode }).toArray(),
        ]);
        const archived = await archiveCollection(db)
          .find({ userId, deckId, direction: session.mode })
          .toArray();
        const valid = new Set(owned.map((card) => card._id));
        const reviewed = new Set(
          [...reviews, ...archived].flatMap((state) =>
            state.events.map((event) => event.id),
          ),
        );
        const remaining = session.entries.filter(
          (entry) => valid.has(entry.cardId) && !reviewed.has(entry.eventId),
        );
        if (!remaining.length) {
          await sessions.updateOne(
            { _id: session._id, sessionId: session.sessionId },
            { $set: { status: "completed" } },
          );
          return null;
        }
        const pending =
          session.pending &&
          remaining.some(
            (entry) =>
              entry.cardId === session.pending?.cardId &&
              entry.eventId === session.pending.eventId,
          )
            ? session.pending
            : undefined;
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
        typeof mode !== "string" ||
        !modes.includes(mode) ||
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
        (durationMs !== undefined &&
          (!Number.isInteger(durationMs) ||
            (durationMs as number) < 0 ||
            (durationMs as number) > 1800000)) ||
        typeof sessionId !== "string" ||
        typeof cardId !== "string" ||
        typeof eventId !== "string" ||
        typeof rating !== "string" ||
        !ratings.includes(rating)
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
      const findRecorded = async () => {
        const state = await states.findOne({
          userId: request.userId,
          deckId: request.params.deckId,
          cardId,
          direction: session.mode,
        });
        const inState = state?.events.find((event) => event.id === eventId);
        if (inState) return inState;
        const archived = await archiveCollection(db).findOne({
          userId: request.userId,
          deckId: request.params.deckId,
          cardId,
          direction: session.mode,
          "events.id": eventId,
        });
        return archived?.events.find((event) => event.id === eventId);
      };
      const recorded = await findRecorded();
      if (recorded)
        return recorded.rating === rating
          ? { ok: true }
          : reply.status(409).send({ error: "PENDING_CONFLICT" });
      if (session.status === "completed")
        return reply.status(409).send({ error: "SESSION_CHANGED" });
      if (
        session.pending &&
        (session.pending.eventId !== eventId ||
          session.pending.rating !== rating)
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
  });
}
