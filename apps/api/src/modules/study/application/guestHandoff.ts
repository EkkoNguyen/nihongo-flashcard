import { randomUUID, createHash } from "node:crypto";
import type { Db } from "mongodb";
import {
  localizedBaseDecks,
  starterCardId,
  isStudyMode,
} from "@nihongo/shared";
import { z } from "zod";
import { copyStarter } from "../../decks/application/copyStarter.js";

export const studySessionId = (userId: string, deckId: string) =>
  createHash("sha256")
    .update(JSON.stringify([userId, deckId]))
    .digest("hex");
export const handoffSchema = z.object({
  locale: z.enum(["vi", "en"]),
  sessions: z
    .array(
      z.object({
        deckId: z.string().max(40),
        sessionId: z.string().uuid(),
        journeyId: z.string().uuid(),
        mode: z.string().refine(isStudyMode),
        cursor: z.number().int().nonnegative(),
        orderedCardIds: z.array(z.string().max(120)).min(1).max(500),
      }),
    )
    .min(1)
    .max(4),
});
export function resolveHandoff(input: z.infer<typeof handoffSchema>) {
  const sources = localizedBaseDecks(input.locale);
  const sessionIds = new Set<string>();
  const seen = new Set<string>();
  return input.sessions.map((s) => {
    const source = sources.find((d) => d.id === s.deckId);
    if (
      !source ||
      seen.has(source.id) ||
      sessionIds.has(s.sessionId) ||
      s.journeyId !== input.sessions[0].journeyId ||
      s.mode === "grammar" ||
      (s.mode === "kanji" && source.id !== "kanji")
    )
      throw new Error("INVALID_STARTER");
    seen.add(source.id);
    sessionIds.add(s.sessionId);
    const indices = new Map(
      source.cards.map((c, i) => [starterCardId(source.id, c), i]),
    );
    if (
      s.cursor > s.orderedCardIds.length ||
      s.orderedCardIds.length !== source.cards.length ||
      new Set(s.orderedCardIds).size !== source.cards.length
    )
      throw new Error("INVALID_ORDER");
    const order = s.orderedCardIds.map((id) => {
      const index = indices.get(id);
      if (index === undefined) throw new Error("UNKNOWN_CARD");
      return index;
    });
    // A second tab can advance the same session after the comparison.
    // Only an exact replay of this position may retire its local copy.
    const receipt = createHash("sha256")
      .update(
        JSON.stringify([
          s.journeyId,
          s.sessionId,
          s.deckId,
          s.mode,
          s.cursor,
          order,
        ]),
      )
      .digest("hex");
    return { source, order, session: s, receipt };
  });
}

// Only starter content from the catalog can become a private copy. Guest
// navigation never creates reviews, FSRS state, streak credit or awards.
export async function carryGuestSessions(
  db: Db,
  userId: string,
  items: ReturnType<typeof resolveHandoff>,
) {
  const created: string[] = [];
  try {
    let first;
    for (const { source, order, session, receipt } of items) {
      const { view, cardIds } = await copyStarter(db, userId, source);
      created.push(view.id);
      const remaining = order
        .slice(session.cursor)
        .map((i) => ({ cardId: cardIds[i], eventId: randomUUID() }));
      await db
        .collection<{ _id: string; [field: string]: unknown }>("studySessions")
        .insertOne({
          _id: studySessionId(userId, view.id),
          userId,
          deckId: view.id,
          mode: session.mode,
          createdAt: new Date(),
          status: remaining.length ? "active" : "completed",
          sessionId: randomUUID(),
          entries: remaining,
          guestSessionId: session.sessionId,
          originalTotal: order.length,
        });
      const marked = await db.collection("deckCopies").updateOne(
        {
          userId,
          sourceKind: "system",
          sourceDeckId: source.id,
          destinationDeckId: view.id,
        },
        { $set: { guestReceipt: receipt } },
      );
      if (!marked.matchedCount) throw new Error("GUEST_COPY_MISSING");
      first ??= { deck: view, study: remaining.length > 0 };
    }
    return first;
  } catch (error) {
    const ids = { $in: created };
    await Promise.all([
      db.collection("studySessions").deleteMany({ userId, deckId: ids }),
      db
        .collection("deckCopies")
        .deleteMany({ userId, destinationDeckId: ids }),
      db.collection("cards").deleteMany({ ownerId: userId, deckId: ids }),
      db
        .collection<{ _id: string; ownerId: string }>("decks")
        .deleteMany({ ownerId: userId, _id: ids }),
    ]);
    throw error;
  }
}
