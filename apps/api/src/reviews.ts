import { createHash } from "node:crypto";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyInstance } from "fastify";
import { MongoServerError, type Db, type Document } from "mongodb";
import type { Auth } from "./auth.js";
import { allocateStudyPlan, dayKey } from "./studyPlan.js";
import {
  archiveCollection,
  mergeReviewEvents,
  type ReviewEvent,
} from "./reviewHistory.js";
import {
  newReviewCard,
  scheduleReview,
  type ReviewRating,
  type ScheduledCard,
} from "./scheduler.js";

type ReviewState = Document & {
  _id: string;
  userId: string;
  deckId: string;
  cardId: string;
  direction: string;
  dueAt: Date;
  updatedAt: Date;
  version: number;
  card: ScheduledCard;
  events: ReviewEvent[];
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
type DeckPreference = { deckId: string; enabled: boolean; priority: number };

export function registerReviewRoutes(app: FastifyInstance, db: Db, auth: Auth) {
  const states = db.collection<ReviewState>("reviewStates");
  const archives = archiveCollection(db);
  const includeArchives = async (items: ReviewState[]) => {
    if (!items.length) return items;
    const chunks = await archives
      .find({ stateId: { $in: items.map((item) => item._id) } })
      .toArray();
    const grouped = new Map<string, ReviewEvent[][]>();
    for (const chunk of chunks)
      grouped.set(chunk.stateId, [
        ...(grouped.get(chunk.stateId) ?? []),
        chunk.events,
      ]);
    return items.map((item) => ({
      ...item,
      events: mergeReviewEvents(item.events, ...(grouped.get(item._id) ?? [])),
    }));
  };
  app.register(async (routes) => {
    routes.addHook("preHandler", async (request, reply) => {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });
      if (!session) return reply.status(401).send({ error: "UNAUTHORIZED" });
      request.userId = session.user.id;
    });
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
    const settings = db.collection<{
      _id: string;
      goal: number;
      newLimit: number;
      days: number[];
      timezone: string;
      inAppReminder?: boolean;
      emailReminder?: boolean;
      reminderTime?: string;
      deckPreferences?: DeckPreference[];
    }>("studySettings");
    const defaults = {
      goal: 20,
      newLimit: 10,
      days: [1, 2, 3, 4, 5, 6, 0],
      timezone: "Asia/Ho_Chi_Minh",
      inAppReminder: false,
      emailReminder: false,
      reminderTime: "20:00",
      deckPreferences: [] as DeckPreference[],
    };
    routes.get("/api/study-settings", async (request) => {
      const stored = await settings.findOne({ _id: request.userId });
      return stored
        ? {
            goal: stored.goal,
            newLimit: stored.newLimit,
            days: stored.days,
            timezone: stored.timezone,
            inAppReminder: stored.inAppReminder ?? false,
            emailReminder: stored.emailReminder ?? false,
            reminderTime: stored.reminderTime ?? "20:00",
            deckPreferences: stored.deckPreferences ?? [],
          }
        : defaults;
    });
    routes.patch<{
      Body: {
        goal?: unknown;
        newLimit?: unknown;
        days?: unknown;
        timezone?: unknown;
        inAppReminder?: unknown;
        emailReminder?: unknown;
        reminderTime?: unknown;
        deckPreferences?: unknown;
      };
    }>("/api/study-settings", async (request, reply) => {
      const body = request.body;
      if (
        !body ||
        !Number.isInteger(body.goal) ||
        (body.goal as number) < 1 ||
        (body.goal as number) > 500 ||
        !Number.isInteger(body.newLimit) ||
        (body.newLimit as number) < 0 ||
        (body.newLimit as number) > 500 ||
        !Array.isArray(body.days) ||
        body.days.length > 7 ||
        !body.days.every(
          (day: unknown) =>
            Number.isInteger(day) &&
            (day as number) >= 0 &&
            (day as number) <= 6,
        ) ||
        new Set(body.days).size !== body.days.length ||
        typeof body.timezone !== "string" ||
        body.timezone.length > 100 ||
        (body.inAppReminder !== undefined &&
          typeof body.inAppReminder !== "boolean") ||
        (body.emailReminder !== undefined &&
          typeof body.emailReminder !== "boolean") ||
        (body.reminderTime !== undefined &&
          (typeof body.reminderTime !== "string" ||
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.reminderTime))) ||
        (body.deckPreferences !== undefined &&
          (!Array.isArray(body.deckPreferences) ||
            body.deckPreferences.length > 1000 ||
            !body.deckPreferences.every((item: unknown) => {
              if (!item || typeof item !== "object") return false;
              const value = item as Record<string, unknown>;
              return (
                typeof value.deckId === "string" &&
                value.deckId.length <= 100 &&
                typeof value.enabled === "boolean" &&
                Number.isInteger(value.priority) &&
                (value.priority as number) >= 1 &&
                (value.priority as number) <= 10
              );
            }) ||
            new Set(
              body.deckPreferences.map((item: DeckPreference) => item.deckId),
            ).size !== body.deckPreferences.length))
      )
        return reply.status(400).send({ error: "INVALID_SETTINGS" });
      try {
        new Intl.DateTimeFormat("en", { timeZone: body.timezone }).format(
          new Date(),
        );
      } catch {
        return reply.status(400).send({ error: "INVALID_TIMEZONE" });
      }
      const previousSettings = await settings.findOne({ _id: request.userId });
      const deckPreferences = (body.deckPreferences ??
        previousSettings?.deckPreferences ??
        []) as DeckPreference[];
      if (
        deckPreferences.length &&
        (await db
          .collection<{ _id: string; ownerId: string }>("decks")
          .countDocuments({
            _id: { $in: deckPreferences.map((item) => item.deckId) },
            ownerId: request.userId,
          })) !== deckPreferences.length
      )
        return reply.status(400).send({ error: "INVALID_DECKS" });
      const input = {
        goal: body.goal as number,
        newLimit: body.newLimit as number,
        days: body.days as number[],
        timezone: body.timezone,
        inAppReminder:
          body.inAppReminder === undefined
            ? (previousSettings?.inAppReminder ?? false)
            : body.inAppReminder === true,
        emailReminder:
          body.emailReminder === undefined
            ? (previousSettings?.emailReminder ?? false)
            : body.emailReminder === true,
        reminderTime:
          typeof body.reminderTime === "string"
            ? body.reminderTime
            : (previousSettings?.reminderTime ?? "20:00"),
        deckPreferences,
      };
      await settings.updateOne(
        { _id: request.userId },
        { $set: input },
        { upsert: true },
      );
      return input;
    });
    routes.get("/api/study-plan", async (request) => {
      const ownerId = request.userId;
      const [storedSettings, deckDocs, cardDocs, rawStates] = await Promise.all(
        [
          settings.findOne({ _id: ownerId }),
          db
            .collection<{ _id: string; ownerId: string; title: string }>(
              "decks",
            )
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
        ],
      );
      const allStates = await includeArchives(rawStates);
      const preferences = storedSettings ?? defaults;
      const now = new Date();
      const today = dayKey(now, preferences.timezone);
      const completed = allStates.reduce(
        (sum, state) =>
          sum +
          state.events.filter(
            (event) => dayKey(event.reviewedAt, preferences.timezone) === today,
          ).length,
        0,
      );
      const newToday = allStates.filter(
        (state) =>
          state.events.length > 0 &&
          dayKey(state.events[0].reviewedAt, preferences.timezone) === today,
      ).length;
      const validCards = new Set(cardDocs.map((card) => card._id));
      const byUnit = new Set(
        allStates.map((state) => `${state.cardId}:${state.direction}`),
      );
      const configured = new Map(
        (preferences.deckPreferences ?? []).map((item) => [item.deckId, item]),
      );
      const buckets = deckDocs.flatMap((deck) => {
        const option = configured.get(deck._id);
        if (option?.enabled === false) return [];
        return [
          {
            deckId: deck._id,
            priority: option?.priority ?? 1,
            due: allStates
              .filter(
                (state) =>
                  state.deckId === deck._id &&
                  validCards.has(state.cardId) &&
                  state.dueAt.getTime() <= now.getTime(),
              )
              .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
              .map((state) => `${state.cardId}:${state.direction}`),
            fresh: cardDocs
              .filter(
                (card) =>
                  card.deckId === deck._id &&
                  !byUnit.has(`${card._id}:meaning`),
              )
              .map((card) => `${card._id}:meaning`),
          },
        ];
      });
      const allocation = allocateStudyPlan(
        buckets,
        Math.max(0, preferences.goal - completed),
        Math.max(0, preferences.newLimit - newToday),
      );
      return {
        goal: preferences.goal,
        completed,
        newLimit: preferences.newLimit,
        newToday,
        timezone: preferences.timezone,
        decks: allocation.map((item) => ({
          ...item,
          title: deckDocs.find((deck) => deck._id === item.deckId)?.title ?? "",
        })),
      };
    });
    routes.get<{
      Params: { deckId: string };
      Querystring: { mode?: string; extra?: string };
    }>("/api/decks/:deckId/queue", async (request, reply) => {
      const mode = request.query.mode;
      if (!mode || !modes.includes(mode))
        return reply.status(400).send({ error: "INVALID_MODE" });
      const deckId = request.params.deckId;
      const ownerId = request.userId;
      const deck = await db
        .collection("decks")
        .findOne({ _id: deckId as never, ownerId });
      if (!deck) return reply.status(404).send({ error: "NOT_FOUND" });
      const [allCards, rawStates, storedSettings] = await Promise.all([
        db
          .collection("cards")
          .find({ deckId, ownerId })
          .sort({ position: 1, _id: 1 })
          .toArray(),
        states.find({ userId: ownerId }).toArray(),
        settings.findOne({ _id: ownerId }),
      ]);
      const cards = allCards.filter((card) => {
        if (mode === "kanji")
          return (
            card.cardType === "kanji" &&
            typeof card.content?.reading === "string" &&
            Boolean(card.content.reading)
          );
        if (mode === "grammar")
          return (
            card.cardType === "grammar" &&
            typeof card.content?.cloze === "string" &&
            /\{\{[^{}]+\}\}/.test(card.content.cloze)
          );
        return true;
      });
      const allStates = await includeArchives(rawStates);
      const existing = allStates.filter(
        (state) => state.deckId === deckId && state.direction === mode,
      );
      const byCard = new Map(existing.map((state) => [state.cardId, state]));
      const now = Date.now();
      const due = cards.filter((card) => {
        const state = byCard.get(String(card._id));
        return state && state.dueAt.getTime() <= now;
      });
      const fresh = cards.filter((card) => !byCard.has(String(card._id)));
      due.sort(
        (a, b) =>
          byCard.get(String(a._id))!.dueAt.getTime() -
          byCard.get(String(b._id))!.dueAt.getTime(),
      );
      if (request.query.extra === "true") {
        const future = cards.filter((card) => {
          const state = byCard.get(String(card._id));
          return state && state.dueAt.getTime() > now;
        });
        return [...due, ...fresh, ...future].map((card) => String(card._id));
      }
      const preferences = storedSettings ?? defaults;
      const dateFormatter = new Intl.DateTimeFormat("en-CA", {
        timeZone: preferences.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
      const dateKey = (date: Date) => {
        const parts = dateFormatter.formatToParts(date);
        const part = (name: string) =>
          parts.find((item) => item.type === name)?.value ?? "";
        return `${part("year")}-${part("month")}-${part("day")}`;
      };
      const today = dateKey(new Date(now));
      const completed = allStates.reduce(
        (sum, state) =>
          sum +
          state.events.filter((event) => dateKey(event.reviewedAt) === today)
            .length,
        0,
      );
      const newToday = allStates.filter(
        (state) =>
          state.events.length && dateKey(state.events[0].reviewedAt) === today,
      ).length;
      const remaining = Math.max(0, preferences.goal - completed);
      const dueItems = due.slice(0, remaining);
      const newCount = Math.min(
        Math.max(0, preferences.newLimit - newToday),
        Math.max(0, remaining - dueItems.length),
      );
      return [...dueItems, ...fresh.slice(0, newCount)].map((card) =>
        String(card._id),
      );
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
        (durationMs !== undefined &&
          (!Number.isInteger(durationMs) ||
            (durationMs as number) < 0 ||
            (durationMs as number) > 1800000)) ||
        typeof mode !== "string" ||
        !modes.includes(mode) ||
        typeof rating !== "string" ||
        !ratings.includes(rating) ||
        typeof eventId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          eventId,
        )
      )
        return reply.status(400).send({ error: "INVALID_REVIEW" });
      const { deckId, cardId } = request.params;
      const ownerId = request.userId;
      const deck = await db
        .collection("decks")
        .findOne({ _id: deckId as never, ownerId });
      const ownedCard =
        deck &&
        (await db
          .collection("cards")
          .findOne({ _id: cardId as never, deckId, ownerId }));
      if (!ownedCard) return reply.status(404).send({ error: "NOT_FOUND" });
      const id = createHash("sha256")
        .update(JSON.stringify([ownerId, cardId, mode]))
        .digest("hex");
      const finish = async (dueAt: Date) => {
        const stillExists = await db
          .collection("cards")
          .findOne({ _id: cardId as never, deckId, ownerId });
        if (!stillExists) {
          await states.deleteOne({ _id: id });
          await archives.deleteMany({ stateId: id, userId: ownerId });
          return reply.status(404).send({ error: "NOT_FOUND" });
        }
        return { dueAt, duplicate: false };
      };
      for (let attempt = 0; attempt < 10; attempt++) {
        const current = await states.findOne({ _id: id });
        const previous = current?.events.find((event) => event.id === eventId);
        if (previous) {
          if (previous.rating !== rating)
            return reply.status(409).send({ error: "EVENT_CONFLICT" });
          return { dueAt: previous.dueAt, duplicate: true };
        }
        const archive = await archives.findOne({
          stateId: id,
          userId: ownerId,
          "events.id": eventId,
        });
        const archivedEvent = archive?.events.find(
          (event) => event.id === eventId,
        );
        if (archivedEvent) {
          if (archivedEvent.rating !== rating)
            return reply.status(409).send({ error: "EVENT_CONFLICT" });
          return { dueAt: archivedEvent.dueAt, duplicate: true };
        }
        if (current && current.events.length >= 1000) {
          const archiveId = createHash("sha256")
            .update(JSON.stringify([id, current.version]))
            .digest("hex");
          try {
            await archives.updateOne(
              { _id: archiveId },
              {
                $setOnInsert: {
                  stateId: id,
                  userId: ownerId,
                  deckId,
                  cardId,
                  direction: mode,
                  events: current.events,
                  createdAt: new Date(),
                },
              },
              { upsert: true },
            );
          } catch (error) {
            if (!(error instanceof MongoServerError && error.code === 11000))
              throw error;
          }
          await states.updateOne(
            { _id: id, version: current.version },
            { $set: { events: [] }, $inc: { version: 1 } },
          );
          continue;
        }
        const now = new Date();
        const result = scheduleReview(
          current?.card ?? newReviewCard(cardId, now),
          rating as ReviewRating,
          now,
        );
        const event: ReviewEvent = {
          id: eventId,
          rating: rating as ReviewRating,
          reviewedAt: now,
          dueAt: result.card.dueAt,
          ...(typeof durationMs === "number" ? { durationMs } : {}),
        };
        if (!current) {
          try {
            await states.insertOne({
              _id: id,
              userId: ownerId,
              deckId,
              cardId,
              direction: mode,
              dueAt: result.card.dueAt,
              updatedAt: now,
              version: 1,
              card: result.card,
              events: [event],
            });
            return finish(result.card.dueAt);
          } catch (error) {
            if (error instanceof MongoServerError && error.code === 11000)
              continue;
            throw error;
          }
        }
        const updated = await states.updateOne(
          { _id: id, version: current.version },
          {
            $set: {
              card: result.card,
              dueAt: result.card.dueAt,
              updatedAt: now,
              events: [...current.events, event],
            },
            $inc: { version: 1 },
          },
        );
        if (updated.modifiedCount) return finish(result.card.dueAt);
      }
      return reply.status(409).send({ error: "RETRY_REVIEW" });
    });
  });
}
