import { type Deck, type VocabularyCard } from "@nihongo/shared";
import { Exercise } from "./Exercise.js";
import type { Launch } from "../home/journey.js";
import { GuestStudy } from "./GuestStudy.js";
import type { Mode } from "./studyModes.js";
import type { RemoteStudySession } from "./studyResume.js";

import { baseUrl, request } from "../../api/request.js";

export function LibraryStudy({
  selected,
  launch,
  cards,
  initialStudyMode,
  userId,
  onBack,
}: {
  selected: Deck;
  launch?: Launch;
  cards: VocabularyCard[];
  initialStudyMode?: Mode;
  userId: string;
  onBack: () => void;
}) {
  const deck = {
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
  };
  if (launch?.activity === "test" || launch?.activity === "practice")
    return (
      <Exercise
        deck={deck}
        reverse={launch.mode === "multiple" && launch.reverse}
        mode={launch.mode}
        exam={launch.activity === "test"}
        onBack={onBack}
      />
    );
  return (
    <GuestStudy
      initialMode={initialStudyMode}
      autoResume={launch?.activity === "resume"}
      deck={deck}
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
      onLoadQueue={async (mode, extra) => {
        const scope =
          !extra &&
          launch?.mode === mode &&
          (launch.activity === "fresh" || launch.activity === "due")
            ? launch.activity
            : undefined;
        const ids = await request<string[]>(
          "/api/decks/" +
            selected.id +
            "/queue?mode=" +
            encodeURIComponent(mode) +
            (extra ? "&extra=true" : scope ? "&scope=" + scope : ""),
        );
        return scope && launch?.limit ? ids.slice(0, launch.limit) : ids;
      }}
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
