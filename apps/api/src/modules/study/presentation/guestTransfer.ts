import type { FastifyInstance } from "fastify";
import { MongoServerError, type Db } from "mongodb";
import { randomUUID } from "node:crypto";
import {
  carryGuestSessions,
  handoffSchema,
  resolveHandoff,
} from "../application/guestHandoff.js";
import { z } from "zod";

const input = handoffSchema.extend({
  accountId: z.string().min(1).max(128),
  action: z.enum(["compare", "merge"]),
});
type Lease = { _id: string; owner: string; expiresAt: Date };
type Item = ReturnType<typeof resolveHandoff>[number];

export function registerGuestTransfer(routes: FastifyInstance, db: Db) {
  // Serialize imports for one account, including simultaneous tabs and devices.
  const leases = db.collection<Lease>("guestTransferLocks");
  async function sources(userId: string) {
    const decks = await db
      .collection<{ _id: string; ownerId: string }>("decks")
      .find({ ownerId: userId }, { projection: { _id: 1 } })
      .toArray();
    const copies = await db
      .collection("deckCopies")
      .find(
        {
          userId,
          sourceKind: "system",
          destinationDeckId: { $in: decks.map((d) => d._id) },
        },
        { projection: { sourceDeckId: 1, guestReceipt: 1 } },
      )
      .toArray();
    return {
      total: decks.length,
      receipts: new Map(
        copies
          .filter((c) => c.guestReceipt)
          .map((c) => [String(c.guestReceipt), String(c.sourceDeckId)]),
      ),
      existing: new Set(copies.map((c) => String(c.sourceDeckId))),
    };
  }
  routes.post(
    "/api/study/guest-transfer",
    { bodyLimit: 65536 },
    async (req, reply) => {
      reply.header("Cache-Control", "no-store");
      const data = input.safeParse(req.body);
      if (!data.success)
        return reply.code(400).send({ error: "INVALID_GUEST_PROGRESS" });
      const userId = req.userId;
      if (data.data.accountId !== userId)
        return reply.code(409).send({ error: "ACCOUNT_CHANGED" });
      let items: Item[];
      try {
        items = resolveHandoff(data.data);
      } catch {
        return reply.code(400).send({ error: "INVALID_GUEST_PROGRESS" });
      }
      const summarize = async () => {
        const { total, existing, receipts } = await sources(userId);
        return {
          total,
          rows: items.map((i) => ({
            title: i.source.title,
            deckId: i.source.id,
            sessionId: i.session.sessionId,
            seen: i.session.cursor,
            existing: existing.has(i.source.id),
            imported: receipts.get(i.receipt) === i.source.id,
          })),
        };
      };
      if (data.data.action === "compare") return summarize();
      const owner = randomUUID();
      const now = new Date();
      try {
        await leases.updateOne(
          { _id: userId, expiresAt: { $lte: now } },
          { $set: { owner, expiresAt: new Date(now.getTime() + 120000) } },
          { upsert: true },
        );
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000)
          return reply.code(409).send({ error: "TRANSFER_BUSY" });
        throw error;
      }
      try {
        const snapshot = await summarize();
        // Preserve the existing owner's edits, review schedule and active session.
        // The guest only proved a cursor, never a rating or a reward.
        const fresh = items.filter(
          (_, index) =>
            !snapshot.rows[index].existing && !snapshot.rows[index].imported,
        );
        const linked = fresh.length
          ? await carryGuestSessions(db, userId, fresh)
          : undefined;
        const accepted = [
          ...snapshot.rows.filter((r) => r.imported).map((r) => r.sessionId),
          ...fresh.map((i) => i.session.sessionId),
        ];
        return { accepted, linked };
      } finally {
        await leases.deleteOne({ _id: userId, owner });
      }
    },
  );
}
