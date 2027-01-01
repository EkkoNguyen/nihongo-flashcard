import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  Headphones,
  Play,
  Plus,
  Target,
} from "lucide-react";
import { useLocale } from "../../locale.js";
import {
  actionFor,
  type Journey,
  type StudyRow,
  type Launch,
} from "./journey.js";
import type { Deck } from "@nihongo/shared";
import type { View } from "../../app/WorkspaceNav.js";
import { modes, englishModes } from "../study/studyModes.js";
export type Start = (deck: Deck, launch: Launch) => void;
export type HubProps = {
  data: Journey;
  go: (view: View) => void;
  start: Start;
  create: () => void;
};
export function Highlight({ item, start }: { item: StudyRow; start: Start }) {
  const { t } = useLocale();
  const { deck } = item;
  const { mode } = actionFor(item);
  const count = deck.active?.remaining ?? (item.due || item.fresh);
  const label = t(
    modes.find((m) => m.id === mode)?.title ?? "",
    englishModes[mode].title,
  );
  return (
    <section className="j-banner">
      <div>
        <b>
          <BookOpen size={17} />
          {deck.studyTime && deck.studyTime + " · "}
          {deck.active
            ? t("Đang học", "In progress")
            : t("Tiếp theo", "Up next")}
        </b>
        <h2>{deck.title}</h2>
        <p>
          {label} · {count} {t("thẻ", "cards")}
        </p>
        <button
          className="j-primary"
          onClick={() => start(deck, actionFor(item))}
        >
          <Play size={17} />
          {deck.active
            ? t("Tiếp tục học", "Continue studying")
            : t("Bắt đầu học", "Start studying")}
        </button>
      </div>
      <img src="/images/design/study-art.webp" alt="" />
    </section>
  );
}
export function Today({ data, go, start, create }: HubProps) {
  const { t, locale } = useLocale();
  const { feature, appointments, plan, today, week, studied, suggestion } =
    data;
  const rows =
    feature && !appointments.includes(feature)
      ? [feature, ...appointments]
      : appointments;
  const percent = Math.min(100, Math.round((100 * plan.completed) / plan.goal));
  const date = new Date(today + "T12:00:00Z").toLocaleDateString(
    locale === "vi" ? "vi-VN" : "en-US",
    {
      timeZone: "UTC",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    },
  );
  return (
    <div className="j-home">
      <div className="j-stack">
        <h1 className="j-sr">{t("Hôm nay", "Today")}</h1>
        <div className="j-lead">
          {feature ? (
            <Highlight item={feature} start={start} />
          ) : (
            <section className="j-banner">
              <div>
                <b>
                  <BookOpen size={17} />
                  {t("Hôm nay", "Today")}
                </b>
                <h2>
                  {suggestion?.deck.title ??
                    (data.list.length
                      ? t("Bạn đã sẵn sàng chưa?", "Ready to study?")
                      : t("Bắt đầu hành trình", "Start your journey"))}
                </h2>
                <p>
                  {suggestion
                    ? suggestion.due
                      ? suggestion.due + t(" thẻ đến hạn", " cards due")
                      : suggestion.quota?.fresh + t(" từ mới", " new words")
                    : data.list.length
                      ? t(
                          "Chọn cách luyện tập phù hợp.",
                          "Choose how to practice.",
                        )
                      : t(
                          "Chọn bộ thẻ đầu tiên cho bạn.",
                          "Choose your first deck.",
                        )}
                </p>
                <button
                  className="j-primary"
                  onClick={() => go(data.list.length ? "learn" : "explore")}
                >
                  <Play size={17} />
                  {data.list.length
                    ? t("Học tập", "Study")
                    : t("Khám phá bộ thẻ", "Discover decks")}
                </button>
              </div>
              <img src="/images/design/study-art.webp" alt="" />
            </section>
          )}
        </div>
        <section className="j-box j-plan">
          <header>
            <h2>{t("Kế hoạch hôm nay", "Today's plan")}</h2>
            <button className="j-link" onClick={() => go("schedule")}>
              {t("Xem lịch", "Schedule")}
              <ChevronRight size={16} />
            </button>
          </header>
          <p className="j-date">{date}</p>
          {!rows.length && (
            <div className="j-blank">
              <CalendarDays />
              <span>
                {t(
                  "Bạn chưa có lịch học hôm nay.",
                  "No study sessions scheduled today.",
                )}
              </span>
              <button className="j-link" onClick={() => go("schedule")}>
                {t("Tạo lịch học", "Plan a session")}
              </button>
            </div>
          )}
          {rows.map((i) => (
            <button
              className={"j-slot" + (i === feature ? " current" : "")}
              key={i.deck.id}
              onClick={() =>
                i.done || (!i.deck.active && !i.due && !i.fresh)
                  ? go("learn")
                  : start(i.deck, actionFor(i))
              }
            >
              <time>{i.deck.studyTime ?? "—"}</time>
              {i.done ? <Check size={18} /> : <BookOpen size={18} />}
              <span>
                {i.deck.title}
                <small>
                  {i.done
                    ? t("Đã học", "Studied")
                    : (i.deck.active?.remaining ?? (i.due || i.fresh)) +
                      t(" thẻ", " cards")}
                </small>
              </span>
              <strong>
                {i.done ? (
                  t("Đã xong", "Done")
                ) : i.deck.active ? (
                  t("Đang học", "In progress")
                ) : i === feature ? (
                  t("Tiếp theo", "Up next")
                ) : (
                  <ChevronRight size={17} />
                )}
              </strong>
            </button>
          ))}
        </section>
        <section className="j-box j-short">
          <header>
            <h2>{t("Tự chọn bài học", "Choose a lesson")}</h2>
            <button className="j-link" onClick={() => go("learn")}>
              {t("Tất cả", "See all")}
              <ChevronRight size={16} />
            </button>
          </header>
          <div className="j-flex">
            {!data.list.length ? (
              <button onClick={create}>
                <Plus />
                {t("Tạo bộ thẻ", "Create deck")}
              </button>
            ) : (
              <>
                {(
                  [
                    [Headphones, t("Luyện nghe", "Listening"), "listening"],
                    [Target, t("Học từ mới", "New words"), "meaning"],
                    [ClipboardCheck, t("Kiểm tra", "Quiz"), "multiple"],
                  ] as const
                ).map(([Icon, label, mode]) => (
                  <button
                    key={mode}
                    onClick={() => {
                      const row = data.list.find(
                        (i) =>
                          !i.deck.archived &&
                          (mode === "meaning"
                            ? i.fresh
                            : (i.deck.cardCount ?? 0) >= 4),
                      );
                      if (!row) {
                        go("learn");
                        return;
                      }
                      start(row.deck, {
                        activity:
                          mode === "meaning"
                            ? "fresh"
                            : mode === "multiple"
                              ? "test"
                              : "practice",
                        mode,
                      });
                    }}
                  >
                    <Icon />
                    {label}
                  </button>
                ))}
              </>
            )}
          </div>
        </section>
      </div>
      <div className="j-stack">
        <section className="j-box j-goal">
          <header>
            <h2>{t("Mục tiêu hôm nay", "Daily goal")}</h2>
            <button className="j-link" onClick={() => go("stats")}>
              {t("Thống kê", "Statistics")}
              <ChevronRight size={16} />
            </button>
          </header>
          <div className="j-flex">
            <div
              className="j-ring"
              style={{
                background:
                  "conic-gradient(#12afa2 " + percent + "%, #dff5f1 0)",
              }}
            >
              <b>{percent}%</b>
            </div>
            <div>
              <strong>
                {plan.completed} / {plan.goal}
              </strong>
              <small>
                {t("lượt học", "reviews")} · {Math.floor(data.duration / 60000)}{" "}
                {t("phút", "min")}
              </small>
            </div>
          </div>
          <header>
            <b>{t("Từ mới", "New words")}</b>
            <b>
              {plan.newToday} / {plan.newLimit}
            </b>
          </header>
          <progress value={plan.newToday} max={plan.newLimit || 1} />
        </section>
        <section className="j-box j-week">
          <header>
            <h2>{t("Tuần này", "This week")}</h2>
            <button className="j-link" onClick={() => go("stats")}>
              {t("Chi tiết", "Details")}
              <ChevronRight size={16} />
            </button>
          </header>
          <div>
            {week.map((key, i) => (
              <span key={key}>
                {
                  (locale === "vi"
                    ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
                    : ["M", "T", "W", "T", "F", "S", "S"])[i]
                }
                <b
                  className={
                    studied.has(key) ? "done" : key === today ? "now" : ""
                  }
                >
                  {studied.has(key) ? (
                    <Check size={15} />
                  ) : (
                    Number(key.slice(-2))
                  )}
                </b>
              </span>
            ))}
          </div>
          <small>
            {t("Số ngày đã học", "Days studied")} ·{" "}
            {week.filter((k) => studied.has(k)).length}/7
          </small>
        </section>
      </div>
    </div>
  );
}
