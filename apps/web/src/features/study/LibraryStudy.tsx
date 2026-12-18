import { type Deck, type VocabularyCard } from "@nihongo/shared";
import { GuestStudy } from "./GuestStudy.js";
import type { Mode } from "./studyModes.js";
import type { RemoteStudySession } from "./studyResume.js";

import { baseUrl, request } from "../../api/request.js";

export function LibraryStudy({
  selected,
  cards,
  initialStudyMode,
  userId,
  onBack,
}: {
  selected: Deck;
  cards: VocabularyCard[];
  initialStudyMode?: Mode;
  userId: string;
  onBack: () => void;
}) {
  return (
    <GuestStudy
      initialMode={initialStudyMode}
      deck={{
        id: selected.id,
        title: selected.title,
        description: "",
        icon: "",
        cards: cards.map((card) => ({
          ...card,
          imageUrl: card.hasImage
            ? `${baseUrl}/api/decks/${card.deckId}/cards/${card.id}/image`
            : undefined,
          audioUrl: card.hasAudio
            ? `${baseUrl}/api/decks/${card.deckId}/cards/${card.id}/audio`
            : undefined,
        })),
      }}
      onBack={onBack}
      resumeKey={`kotoba.study.${userId}.${selected.id}`}
      remoteSession={{
        load: () =>
          request<RemoteStudySession | null>(
            `/api/decks/${selected.id}/session`,
          ),
        start: (mode, cards) =>
          request<RemoteStudySession>(
            `/api/decks/${selected.id}/session`,
            "POST",
            { mode, cards },
          ),
        pending: async (value) => {
          await request(
            `/api/decks/${selected.id}/session/pending`,
            "POST",
            value,
          );
        },
      }}
      onLoadQueue={(mode, extra) =>
        request<string[]>(
          `/api/decks/${selected.id}/queue?mode=${encodeURIComponent(mode)}${extra ? "&extra=true" : ""}`,
        )
      }
      onRate={async (cardId, mode, rating, eventId, durationMs) => {
        await request(
          `/api/decks/${selected.id}/cards/${cardId}/reviews`,
          "POST",
          { mode, rating, eventId, durationMs },
        );
      }}
    />
  );
}
