import { allocateStudyPlan, dayKey } from "./studyPlan.js";

type History = {
  cardId: string;
  deckId: string;
  direction: string;
  dueAt: Date;
  events: { reviewedAt: Date }[];
};
type Preferences = {
  goal: number;
  newLimit: number;
  timezone: string;
  deckPreferences?: { deckId: string; enabled: boolean; priority: number }[];
};
export type QueueCard = {
  _id: string;
  deckId: string;
  cardType?: string;
  content?: { reading?: unknown; cloze?: unknown };
};
function dailyCounts(
  allStates: History[],
  preferences: Preferences,
  now: Date,
) {
  const today = dayKey(now, preferences.timezone);
  const completed = allStates.reduce(
    (sum, state) =>
      sum +
      state.events.filter(
        (event) => dayKey(event.reviewedAt, preferences.timezone) === today,
      ).length,
    0,
  );
  const newToday = allStates.filter(
    (state) =>
      state.events.length > 0 &&
      dayKey(state.events[0].reviewedAt, preferences.timezone) === today,
  ).length;

  return { completed, newToday };
}
export function buildStudyPlan(
  deckDocs: {
    _id: string;
    title: string;
    archived?: boolean;
    keepReviews?: boolean;
  }[],
  cardDocs: { _id: string; deckId: string }[],
  allStates: History[],
  preferences: Preferences,
  now: Date,
) {
  const { completed, newToday } = dailyCounts(allStates, preferences, now);
  const validCards = new Set(cardDocs.map((card) => card._id));
  const byUnit = new Set(
    allStates.map((state) => `${state.cardId}:${state.direction}`),
  );
  const configured = new Map(
    (preferences.deckPreferences ?? []).map((item) => [item.deckId, item]),
  );
  const buckets = deckDocs.flatMap((deck) => {
    const option = configured.get(deck._id);
    if (
      option?.enabled === false ||
      (deck.archived && deck.keepReviews === false)
    )
      return [];
    return [
      {
        deckId: deck._id,
        priority: option?.priority ?? 1,
        due: allStates
          .filter(
            (state) =>
              state.deckId === deck._id &&
              validCards.has(state.cardId) &&
              state.dueAt.getTime() <= now.getTime(),
          )
          .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
          .map((state) => `${state.cardId}:${state.direction}`),
        fresh: deck.archived
          ? []
          : cardDocs
              .filter(
                (card) =>
                  card.deckId === deck._id &&
                  !byUnit.has(`${card._id}:meaning`),
              )
              .map((card) => `${card._id}:meaning`),
      },
    ];
  });
  const allocation = allocateStudyPlan(
    buckets,
    Math.max(0, preferences.goal - completed),
    Math.max(0, preferences.newLimit - newToday),
  );
  return {
    goal: preferences.goal,
    completed,
    newLimit: preferences.newLimit,
    newToday,
    timezone: preferences.timezone,
    decks: allocation.map((item) => ({
      ...item,
      title: deckDocs.find((deck) => deck._id === item.deckId)?.title ?? "",
    })),
  };
}
export function buildDeckQueue({
  deckId,
  mode,
  allCards,
  allStates,
  preferences,
  now,
  extra,
  scope,
}: {
  deckId: string;
  mode: string;
  allCards: QueueCard[];
  allStates: History[];
  preferences: Preferences;
  now: number;
  extra: boolean;
  scope?: "due" | "fresh";
}) {
  const cards = allCards.filter((card) => {
    if (card.deckId !== deckId) return false;
    if (mode === "kanji")
      return (
        card.cardType === "kanji" &&
        typeof card.content?.reading === "string" &&
        Boolean(card.content.reading)
      );
    if (mode === "grammar")
      return (
        card.cardType === "grammar" &&
        typeof card.content?.cloze === "string" &&
        /\{\{[^{}]+\}\}/.test(card.content.cloze)
      );
    return true;
  });
  const existing = allStates.filter(
    (state) => state.deckId === deckId && state.direction === mode,
  );
  const byCard = new Map(existing.map((state) => [state.cardId, state]));
  const due = cards.filter((card) => {
    const state = byCard.get(String(card._id));
    return state && state.dueAt.getTime() <= now;
  });
  const fresh = cards.filter((card) => !byCard.has(String(card._id)));
  due.sort(
    (a, b) =>
      byCard.get(String(a._id))!.dueAt.getTime() -
      byCard.get(String(b._id))!.dueAt.getTime(),
  );
  if (extra) {
    const future = cards.filter((card) => {
      const state = byCard.get(String(card._id));
      return state && state.dueAt.getTime() > now;
    });
    return [...due, ...fresh, ...future].map((card) => String(card._id));
  }

  const { completed, newToday } = dailyCounts(
    allStates,
    preferences,
    new Date(now),
  );
  const remaining = Math.max(0, preferences.goal - completed);
  const dueItems = scope === "fresh" ? [] : due.slice(0, remaining);
  if (scope === "due") return dueItems.map((card) => card._id);
  const newCount = Math.min(
    Math.max(0, preferences.newLimit - newToday),
    Math.max(0, remaining - dueItems.length),
  );
  return [...dueItems, ...fresh.slice(0, newCount)].map((card) =>
    String(card._id),
  );
}
