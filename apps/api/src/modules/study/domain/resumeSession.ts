export type SessionEntry = { cardId: string; eventId: string };
export type Pending = {
  cardId: string;
  eventId: string;
  rating: string;
  durationMs?: number;
};

export function resumeSession(
  session: { entries: SessionEntry[]; pending?: Pending },
  owned: { _id: string }[],
  history: { events: { id: string }[] }[],
) {
  const valid = new Set(owned.map((card) => card._id));
  const reviewed = new Set(
    history.flatMap((state) => state.events.map((event) => event.id)),
  );
  const remaining = session.entries.filter(
    (entry) => valid.has(entry.cardId) && !reviewed.has(entry.eventId),
  );
  const pending =
    session.pending &&
    remaining.some(
      (entry) =>
        entry.cardId === session.pending?.cardId &&
        entry.eventId === session.pending.eventId,
    )
      ? session.pending
      : undefined;
  return { remaining, pending };
}
