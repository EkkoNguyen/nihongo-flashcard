import type { Document } from "mongodb";

export type DeckDocument = Document & {
  _id: string;
  ownerId: string;
  title: string;
};
export type CardDocument = Document & {
  _id: string;
  ownerId: string;
  deckId: string;
  content: { japanese: string; meaning: string; reading: string };
  audioKey?: string;
  audioType?: string;
  imageKey?: string;
  imageType?: string;
};

export const deckView = (deck: DeckDocument) => ({
  id: deck._id,
  title: deck.title,
  visibility: deck.visibility === "public" ? "public" : "private",
  jlptLevel: typeof deck.jlptLevel === "string" ? deck.jlptLevel : null,
  showAuthor: deck.showAuthor === true,
});

export const cardView = (card: CardDocument) => ({
  id: card._id,
  deckId: card.deckId,
  ...card.content,
  hasAudio: Boolean(card.audioKey),
  hasImage: Boolean(card.imageKey),
});
