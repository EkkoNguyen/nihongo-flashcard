import type { FastifyInstance } from "fastify";
import { type Db } from "mongodb";
import { type CardDocument, type DeckDocument } from "./deckViews.js";
import type { MediaStore } from "../../../media.js";
export function registerMediaRoutes(
  routes: FastifyInstance,
  db: Db,
  mediaStore?: MediaStore,
) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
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
          data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) ||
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
}
