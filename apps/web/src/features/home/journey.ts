import { isStudyMode, type Deck, type StudyMode } from "@nihongo/shared";
import { dateInZone } from "../schedule/dateInZone.js";

export type Activity = "fresh" | "due" | "practice" | "test" | "resume";
export type Launch = {
  activity: Activity;
  mode: StudyMode;
  limit?: number;
  reverse?: boolean;
};
export type Preferences =
  | { pinned: boolean }
  | { archived: boolean; keepReviews: boolean }
  | { studyTime: string | null; studyDays: number[] };
export type StudyPlan = {
  goal: number;
  completed: number;
  newLimit: number;
  newToday: number;
  timezone: string;
  decks: { deckId: string; due: number; fresh: number }[];
};
export type HistoryItem = {
  deckId: string;
  cardId: string;
  direction: string;
  dueAt: string;
  events: { reviewedAt: string; durationMs?: number; rating: string }[];
};
export function shiftDay(key: string, delta: number) {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
export function dayIndex(day: string) {
  return new Date(day + "T12:00:00Z").getUTCDay();
}
export function journey(
  decks: Deck[],
  history: HistoryItem[],
  plan: StudyPlan,
  now: Date,
) {
  const today = dateInZone(now, plan.timezone);
  const studied = new Set<string>();
  let duration = 0;
  const byDeck = new Map<string, HistoryItem[]>();
  for (const item of history) {
    const items = byDeck.get(item.deckId) ?? [];
    items.push(item);
    byDeck.set(item.deckId, items);
    for (const event of item.events) {
      const key = dateInZone(new Date(event.reviewedAt), plan.timezone);
      studied.add(key);
      if (key === today) duration += event.durationMs ?? 0;
    }
  }
  const list = decks
    .map((deck) => {
      const rows = byDeck.get(deck.id) ?? [];
      const events = rows.flatMap((r) => r.events);
      const due = rows
        .filter((r) => Date.parse(r.dueAt) <= now.getTime())
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
      const last = events.reduce(
        (max, event) => Math.max(max, Date.parse(event.reviewedAt)),
        0,
      );
      const mode = due[0]?.direction;
      const allocation = plan.decks.find((item) => item.deckId === deck.id);
      const fresh = Math.min(
        Math.max(0, plan.newLimit - plan.newToday),
        Math.max(0, plan.goal - plan.completed),
        Math.max(
          0,
          (deck.cardCount ?? 0) -
            rows.filter((item) => item.direction === "meaning").length,
        ),
      );
      return {
        deck,
        last,
        reviewed: new Set(rows.map((item) => item.cardId)).size,
        due: new Set(due.map((item) => item.cardId)).size,
        mode: isStudyMode(mode) ? mode : ("meaning" as const),
        fresh,
        quota: allocation,
        done:
          !!last &&
          dateInZone(new Date(last), plan.timezone) === today &&
          !deck.active,
        events,
      };
    })
    .sort(
      (a, b) =>
        Number(!!b.deck.pinned) - Number(!!a.deck.pinned) || b.last - a.last,
    );
  const eligible = list.filter(
    (item) => !item.deck.archived || item.deck.keepReviews,
  );
  const active = eligible
    .filter((i) => !i.deck.archived && i.deck.active)
    .sort(
      (a, b) =>
        Date.parse(b.deck.active!.startedAt) -
        Date.parse(a.deck.active!.startedAt),
    )[0];
  const appointments = eligible
    .filter(
      (i) =>
        !i.deck.archived &&
        i.deck.studyTime &&
        i.deck.studyDays?.includes(dayIndex(today)),
    )
    .sort((a, b) => a.deck.studyTime!.localeCompare(b.deck.studyTime!));
  const pending = appointments.find(
    (i) => !i.done && plan.completed < plan.goal && (i.due || i.fresh),
  );
  const feature = active ?? pending;
  const suggestion = feature
    ? undefined
    : (eligible.find((i) => i.due && i.quota?.due) ??
      eligible.find((i) => !i.deck.archived && i.fresh && i.quota?.fresh));
  const weekStart = shiftDay(today, -((dayIndex(today) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(weekStart, i));
  return {
    today,
    studied,
    duration,
    list,
    active,
    appointments,
    feature,
    suggestion,
    week,
    plan,
  };
}
export type Journey = ReturnType<typeof journey>;
export type StudyRow = Journey["list"][number];
export function actionFor(item: StudyRow): Launch {
  if (item.deck.active && !item.deck.archived)
    return { activity: "resume", mode: item.deck.active.mode };
  return item.due
    ? { activity: "due", mode: item.mode, limit: item.quota?.due || undefined }
    : {
        activity: "fresh",
        mode: "meaning",
        limit: item.quota?.fresh || undefined,
      };
}
