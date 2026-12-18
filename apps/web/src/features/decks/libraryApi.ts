import { type Deck, type VocabularyCard } from "@nihongo/shared";

import { request } from "../../api/request.js";
import { copyPath } from "./copyPath.js";
import type { Locale } from "../../locale.js";
export function loadCards(deck: Deck) {
  return request<VocabularyCard[]>(`/api/decks/${deck.id}/cards`);
}
export async function copyToLibrary(deckId: string, locale: Locale) {
  const deck = await request<Deck>(
    copyPath(deckId),
    "POST",
    deckId.startsWith("community:") ? undefined : { locale },
  );
  return { deck, cards: await loadCards(deck) };
}
