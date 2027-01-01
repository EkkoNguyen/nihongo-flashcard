import {
  type StudyMode,
  type ReviewRating as StudyRating,
  isStudyMode,
  isReviewRating,
  validDuration,
} from "@nihongo/shared";
export type StudyResume = {
  mode: StudyMode;
  remaining: string[];
  pending?: { id: string; rating: StudyRating; durationMs?: number };
};
export type RemoteStudySession = {
  originalTotal?: number;
  sessionId: string;
  mode: StudyMode;
  remaining: { cardId: string; eventId: string }[];
  pending?: {
    cardId: string;
    eventId: string;
    rating: StudyRating;
    durationMs?: number;
  };
};
export function readStudyResume(key: string): StudyResume | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    const item = data as Record<string, unknown>;
    if (
      !isStudyMode(item.mode) ||
      !Array.isArray(item.remaining) ||
      !item.remaining.length ||
      item.remaining.length > 10000 ||
      !item.remaining.every((id) => typeof id === "string" && id.length <= 100)
    )
      return null;
    if (item.pending !== undefined) {
      if (!item.pending || typeof item.pending !== "object") return null;
      const pending = item.pending as Record<string, unknown>;
      if (
        typeof pending.id !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(pending.id) ||
        !isReviewRating(pending.rating) ||
        !validDuration(pending.durationMs)
      )
        return null;
    }
    return item as StudyResume;
  } catch {
    return null;
  }
}
export function writeStudyResume(
  key: string,
  value: StudyResume | null,
): boolean {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
