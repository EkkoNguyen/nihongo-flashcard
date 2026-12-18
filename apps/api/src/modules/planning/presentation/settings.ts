import type { FastifyInstance } from "fastify";
import type { Db } from "mongodb";
import {
  settingsCollection,
  defaults,
  type DeckPreference,
} from "../infrastructure/studySettings.js";
export function registerSettingsRoutes(routes: FastifyInstance, db: Db) {
  const settings = settingsCollection(db);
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
          Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6,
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
}
