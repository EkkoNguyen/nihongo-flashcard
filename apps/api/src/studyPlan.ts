export type PlanBucket = {
  deckId: string;
  priority: number;
  due: string[];
  fresh: string[];
};
export type PlanAllocation = { deckId: string; due: number; fresh: number };
const formatters = new Map<string, Intl.DateTimeFormat>();
export function dayKey(date: Date, timezone: string): string {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatters.set(timezone, formatter);
  }
  const parts = formatter.formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Weighted fair allocation; all due units are considered before new units. */
export function allocateStudyPlan(
  input: PlanBucket[],
  remainingGoal: number,
  remainingNew: number,
): PlanAllocation[] {
  const buckets = input.map((bucket) => ({
    ...bucket,
    due: [...bucket.due],
    fresh: [...bucket.fresh],
    allocated: 0,
    dueCount: 0,
    freshCount: 0,
  }));
  let slots = Math.max(0, remainingGoal);
  let freshSlots = Math.max(0, remainingNew);
  for (const kind of ["due", "fresh"] as const) {
    while (slots > 0 && (kind !== "fresh" || freshSlots > 0)) {
      const candidate = buckets
        .filter((bucket) => bucket[kind].length > 0)
        .sort(
          (a, b) =>
            b.priority / (b.allocated + 1) - a.priority / (a.allocated + 1) ||
            a.deckId.localeCompare(b.deckId),
        )[0];
      if (!candidate) break;
      candidate[kind].shift();
      candidate.allocated++;
      slots--;
      if (kind === "due") candidate.dueCount++;
      else {
        candidate.freshCount++;
        freshSlots--;
      }
    }
  }
  return buckets.map((bucket) => ({
    deckId: bucket.deckId,
    due: bucket.dueCount,
    fresh: bucket.freshCount,
  }));
}
