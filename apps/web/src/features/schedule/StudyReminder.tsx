import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import type { Deck } from "@nihongo/shared";
import { dueReminder, type ReminderReview } from "./reminder.js";
import type { StudySettingsValue } from "./StudySettings.js";
import { useLocale } from "../../locale.js";

export function StudyReminder({
  request,
  refreshKey,
  decks,
  onOpen,
}: {
  request: <T>(path: string) => Promise<T>;
  refreshKey: string;
  decks: Deck[];
  onOpen: () => void;
}) {
  const { t } = useLocale();
  const [due, setDue] = useState(0);
  useEffect(() => {
    let active = true;
    setDue(0);
    void (async () => {
      const settings = await request<StudySettingsValue>("/api/study-settings");
      if (!settings.inAppReminder) return;
      const reviews =
        await request<(ReminderReview & { deckId: string })[]>("/api/reviews");
      const omitted = new Set(
        decks.filter((d) => d.archived && !d.keepReviews).map((d) => d.id),
      );
      if (active)
        setDue(
          dueReminder(
            settings,
            reviews.filter((r) => !omitted.has(r.deckId)),
            new Date(),
          ),
        );
    })().catch(() => {
      if (active) setDue(0);
    });
    return () => {
      active = false;
    };
  }, [request, refreshKey, decks]);
  if (!due) return null;
  return (
    <div className="study-reminder" role="status">
      <Bell size={20} />
      <span>
        {t(
          `Bạn có ${due} lượt ôn đến hạn trong ngày học.`,
          `You have ${due} reviews due on your study day.`,
        )}
      </span>
      <button type="button" className="ref-outline" onClick={onOpen}>
        {t("Xem lịch học", "View schedule")}
      </button>
    </div>
  );
}
