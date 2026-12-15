import { dateInZone } from "./dateInZone.js";
import type { StudySettingsValue } from "./StudySettings.js";
export type ReminderReview = {
  dueAt: string;
  events: { reviewedAt: string }[];
};
export function dueReminder(
  settings: StudySettingsValue,
  reviews: ReminderReview[],
  now: Date,
): number {
  if (!settings.inAppReminder) return 0;
  const today = dateInZone(now, settings.timezone);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (!settings.days.includes(weekday)) return 0;
  const completed = reviews
    .flatMap((review) => review.events)
    .filter(
      (event) =>
        dateInZone(new Date(event.reviewedAt), settings.timezone) === today,
    ).length;
  if (completed >= settings.goal) return 0;
  return reviews.filter(
    (review) => new Date(review.dueAt).getTime() <= now.getTime(),
  ).length;
}
