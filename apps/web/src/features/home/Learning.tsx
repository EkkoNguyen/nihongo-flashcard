import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  Lightbulb,
  Play,
  Target,
} from "lucide-react";
import { useLocale } from "../../locale.js";
import { Sheet } from "../../app/Sheet.js";
import { Highlight, type HubProps } from "./Today.js";
import { actionFor, type Launch, type StudyRow } from "./journey.js";
import { modes, englishModes } from "../study/studyModes.js";

export function Learning({ data, go, start, create }: HubProps) {
  const { t } = useLocale();
  const { feature, suggestion, plan } = data;
  const [selection, select] = useState<{ item: StudyRow; launch: Launch }>();
  const [budget, setBudget] = useState(5);
  const [draft, setDraft] = useState<number>();
  const activities = [
    ["fresh", BookOpen, t("Từ mới", "New words")],
    ["due", CalendarDays, t("Ôn theo lịch", "Review")],
    ["practice", Target, t("Luyện tự do", "Practice")],
    ["test", ClipboardCheck, t("Kiểm tra", "Quiz")],
  ] as const;
  const rows = data.list.filter((i) => !i.deck.archived);
  const amount = suggestion
    ? Math.min(
        suggestion.due
          ? (suggestion.quota?.due ?? 0)
          : (suggestion.quota?.fresh ?? 0),
        budget * 2,
      )
    : 0;
  return (
    <section className="j-learn">
      <header className="j-title">
        <h1>{t("Học tập", "Study")}</h1>
        <b>
          <Target size={16} /> {t("Hôm nay", "Today")} · {plan.newToday}/
          {plan.newLimit} {t("từ mới", "new words")}
        </b>
      </header>
      {feature ? (
        <Highlight item={feature} start={start} />
      ) : (
        <>
          {data.appointments.length > 0 &&
            data.appointments.every((x) => x.done) && (
              <p>
                {t(
                  "Bạn đã hoàn thành lịch học hôm nay.",
                  "Today's plan is complete.",
                )}
              </p>
            )}
          {suggestion && amount > 0 ? (
            <div className="j-suggestion">
              <Lightbulb />
              <div>
                <b>
                  {t("Gợi ý cho bạn", "Suggested for you")} ·{" "}
                  {Math.ceil(amount / 2)} {t("phút", "min")}
                </b>
                <div>
                  <strong>
                    {suggestion.due
                      ? t(
                          "Ôn " + amount + " thẻ đến hạn",
                          "Review " + amount + " due cards",
                        )
                      : t(
                          "Học " + amount + " từ mới",
                          "Learn " + amount + " new words",
                        )}
                  </strong>{" "}
                  · {suggestion.deck.title}
                </div>
                <button className="j-link" onClick={() => setDraft(budget)}>
                  {t("Điều chỉnh", "Adjust")}
                  <ChevronRight size={14} />
                </button>
              </div>
              <button
                className="j-primary"
                onClick={() =>
                  start(suggestion.deck, {
                    ...actionFor(suggestion),
                    limit: amount,
                  })
                }
              >
                {suggestion.due
                  ? t("Ôn ngay", "Review")
                  : t("Học ngay", "Start")}{" "}
                <ChevronRight size={16} />
              </button>
            </div>
          ) : (
            rows.length > 0 && (
              <p className="j-box">
                {t(
                  "Không còn gợi ý phù hợp lúc này. Bạn có thể nghỉ hoặc luyện tự do.",
                  "Nothing else is due. Take a break or practice freely.",
                )}
              </p>
            )
          )}
          {!data.appointments.length && (
            <button className="j-link" onClick={() => go("schedule")}>
              <CalendarDays size={16} />
              {t("Tạo lịch học", "Schedule a session")}
              <ChevronRight size={16} />
            </button>
          )}
        </>
      )}
      <h2>{t("Bộ thẻ của bạn", "Your decks")}</h2>
      {!rows.length && (
        <div className="j-box j-flex">
          <button className="j-primary" onClick={() => go("explore")}>
            {t("Khám phá bộ thẻ", "Discover decks")}
          </button>
          <button className="j-link" onClick={create}>
            {t("Tạo bộ thẻ", "Create deck")}
          </button>
        </div>
      )}
      {rows.map((item) => (
        <article key={item.deck.id} className="j-box j-lesson">
          <div className="j-identity">
            <span>{item.deck.jlptLevel ?? <BookOpen size={20} />}</span>
            <div>
              <b>{item.deck.title}</b>
              <small>
                {item.deck.cardCount ?? 0} {t("thẻ", "cards")} ·{" "}
                {item.due
                  ? item.due + t(" thẻ đến hạn", " due")
                  : t("Chưa có thẻ đến hạn", "Nothing due")}
              </small>
            </div>
          </div>
          <div className="j-activities">
            {activities.map(([activity, Icon, title]) => {
              const disabled =
                !item.deck.cardCount ||
                (activity === "fresh" && !item.fresh) ||
                (activity === "due" &&
                  (!item.due || plan.completed >= plan.goal));
              return (
                <button
                  key={activity}
                  disabled={disabled}
                  onClick={() =>
                    select({
                      item,
                      launch: {
                        activity,
                        mode:
                          activity === "due"
                            ? item.mode
                            : activity === "test"
                              ? "multiple"
                              : "meaning",
                      },
                    })
                  }
                >
                  <Icon size={16} />
                  {title}
                </button>
              );
            })}
          </div>
          {(!item.deck.cardCount ||
            !item.fresh ||
            plan.completed >= plan.goal) && (
            <small>
              {!item.deck.cardCount
                ? t("Thêm thẻ để bắt đầu.", "Add cards to begin.")
                : plan.completed >= plan.goal
                  ? t("Đã đạt mục tiêu hôm nay.", "Daily goal reached.")
                  : t(
                      "Không còn từ mới trong hạn mức.",
                      "No new words within today's limit.",
                    )}
            </small>
          )}
        </article>
      ))}
      {draft !== undefined && (
        <Sheet
          title={t("Thời gian học", "Study time")}
          close={() => setDraft(undefined)}
        >
          <div className="j-flex">
            {[1, 3, 5, 10].map((n) => (
              <button
                className="j-outline"
                aria-pressed={n === draft}
                key={n}
                onClick={() => setDraft(n)}
              >
                {n} {t("phút", "min")}
              </button>
            ))}
          </div>
          <button
            className="j-primary"
            onClick={() => {
              setBudget(draft);
              setDraft(undefined);
            }}
          >
            {t("Áp dụng", "Apply")}
          </button>
        </Sheet>
      )}
      {selection && (
        <Sheet
          title={activities.find((a) => a[0] === selection.launch.activity)![2]}
          close={() => select(undefined)}
        >
          <p>
            {selection.item.deck.title} · {selection.item.deck.cardCount}{" "}
            {t("thẻ", "cards")}
          </p>
          {selection.launch.activity === "practice" ? (
            <label>
              {t("Chế độ", "Mode")}
              <select
                value={selection.launch.mode}
                onChange={(e) => {
                  const mode = modes.find((m) => m.id === e.target.value);
                  if (mode)
                    select({
                      ...selection,
                      launch: { ...selection.launch, mode: mode.id },
                    });
                }}
              >
                {modes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {t(m.title, englishModes[m.id].title)}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <b>
              {t(
                modes.find((m) => m.id === selection.launch.mode)!.title,
                englishModes[selection.launch.mode].title,
              )}
            </b>
          )}
          {selection.launch.mode === "multiple" && (
            <label>
              {t("Chiều câu hỏi", "Question direction")}
              <select
                value={selection.launch.reverse ? "reverse" : "forward"}
                onChange={(e) =>
                  select({
                    ...selection,
                    launch: {
                      ...selection.launch,
                      reverse: e.target.value === "reverse",
                    },
                  })
                }
              >
                <option value="forward">
                  {t("Tiếng Nhật → Nghĩa", "Japanese → Meaning")}
                </option>
                <option value="reverse">
                  {t("Nghĩa → Tiếng Nhật", "Meaning → Japanese")}
                </option>
              </select>
            </label>
          )}
          <p className="j-note">
            {selection.launch.activity === "test" ||
            selection.launch.activity === "practice"
              ? t(
                  "Không thay đổi lịch ôn hay phiên đang học.",
                  "Your review schedule and saved session stay unchanged.",
                )
              : selection.item.deck.active
                ? t(
                    "Bạn có thể tiếp tục phiên đã lưu.",
                    "You can continue the saved session.",
                  )
                : t(
                    "Thử nhớ trước khi xem đáp án.",
                    "Recall before revealing the answer.",
                  )}
          </p>
          <button
            className="j-primary"
            onClick={() => start(selection.item.deck, selection.launch)}
          >
            <Play size={18} />
            {t("Bắt đầu", "Start")}
          </button>
        </Sheet>
      )}
    </section>
  );
}
