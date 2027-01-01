import {
  isStudyMode,
  starterCardId,
  type BaseCard,
  type BaseDeck,
  type StudyMode,
} from "@nihongo/shared";
import { createRandomId } from "../../randomId.js";

export type GuestSession = {
  schemaVersion: 1;
  journeyId: string;
  sessionId: string;
  deckId: string;
  mode: StudyMode;
  orderedCardIds: string[];
  cursor: number;
  revision: number;
  lastEventId?: string;
};

export type GuestAdvance = {
  eventId: string;
  sessionId: string;
  deckId: string;
  revision: number;
  cardId: string;
  occurredAt: number;
};

export class GuestConflict extends Error {}

export function createGuestSession(
  journeyId: string,
  deckId: string,
  mode: StudyMode,
  cards: BaseCard[],
): GuestSession {
  return {
    schemaVersion: 1,
    journeyId,
    sessionId: createRandomId(),
    deckId,
    mode,
    orderedCardIds: cards.map((card) => starterCardId(deckId, card)),
    cursor: 0,
    revision: 0,
  };
}

const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;
export function isGuestSession(
  value: unknown,
  deckId: string,
): value is GuestSession {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<GuestSession>;
  const ids = s.orderedCardIds;
  return (
    s.schemaVersion === 1 &&
    s.deckId === deckId &&
    nonempty(s.journeyId) &&
    nonempty(s.sessionId) &&
    isStudyMode(s.mode) &&
    Array.isArray(ids) &&
    ids.length > 0 &&
    ids.every(nonempty) &&
    new Set(ids).size === ids.length &&
    typeof s.cursor === "number" &&
    Number.isInteger(s.cursor) &&
    s.cursor >= 0 &&
    s.cursor <= ids.length &&
    s.revision === s.cursor &&
    (s.cursor === 0 ? s.lastEventId === undefined : nonempty(s.lastEventId))
  );
}

export function guestCards(
  session: GuestSession,
  deck: BaseDeck,
): BaseCard[] | null {
  const byId = new Map(
    deck.cards.map((card) => [starterCardId(deck.id, card), card]),
  );
  const ordered: BaseCard[] = [];
  for (const id of session.orderedCardIds) {
    const card = byId.get(id);
    if (!card) return null;
    ordered.push(card);
  }
  return ordered;
}

export function advanceGuest(
  session: GuestSession,
  event: GuestAdvance,
): GuestSession {
  if (
    session.deckId !== event.deckId ||
    session.sessionId !== event.sessionId ||
    session.orderedCardIds[event.revision] !== event.cardId
  )
    throw new GuestConflict();
  if (
    session.lastEventId === event.eventId &&
    session.revision === event.revision + 1
  )
    return session;
  if (
    session.revision !== event.revision ||
    session.cursor >= session.orderedCardIds.length ||
    session.lastEventId === event.eventId
  )
    throw new GuestConflict();
  return {
    ...session,
    cursor: session.cursor + 1,
    revision: session.revision + 1,
    lastEventId: event.eventId,
  };
}
