import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import type { BaseDeck } from "@nihongo/shared";
import {
  deckView,
  type DeckDocument,
  type CardDocument,
} from "../presentation/deckViews.js";

export async function copyStarter(db: Db, ownerId: string, source: BaseDeck) {
  const decks = db.collection<DeckDocument>("decks");
  const cards = db.collection<CardDocument>("cards");
  const now = new Date();
  const deck = {
    _id: randomUUID(),
    ownerId,
    title: source.title,
    jlptLevel: source.jlptLevel ?? null,
    visibility: "private",
    createdAt: now,
    updatedAt: now,
  };
  const items = source.cards.map((content, position) => ({
    _id: randomUUID(),
    ownerId,
    deckId: deck._id,
    cardType: content.cardType ?? "vocabulary",
    position,
    content,
    createdAt: now,
    updatedAt: now,
  }));
  await decks.insertOne(deck);
  try {
    await cards.insertMany(items);
    await db.collection("deckCopies").insertOne({
      userId: ownerId,
      sourceDeckId: source.id,
      sourceKind: "system",
      destinationDeckId: deck._id,
      copiedAt: now,
    });
  } catch (e) {
    await cards.deleteMany({ ownerId, deckId: deck._id });
    await decks.deleteOne({ _id: deck._id, ownerId });
    throw e;
  }
  return {
    view: { ...deckView(deck), copiedFrom: source.id },
    cardIds: items.map((card) => card._id),
  };
}
