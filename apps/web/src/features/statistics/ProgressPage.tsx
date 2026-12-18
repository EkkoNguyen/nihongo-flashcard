import { useEffect, useRef, useState } from "react";
import { BarChart3, BookOpen, CalendarDays } from "lucide-react";
import type { Deck } from "@nihongo/shared";
import "./progress.css";
import {
  StudySettings,
  type StudySettingsValue,
} from "../schedule/StudySettings.js";
import { dateInZone } from "../schedule/dateInZone.js";
import { percentChange } from "./statsComparison.js";
import { useLocale } from "../../locale.js";

type Review = {
  deckId: string;
  cardId: string;
  direction: string;
  dueAt: string;
  events: { reviewedAt: string; durationMs?: number }[];
};
type StudyPlan = {
  goal: number;
  completed: number;
  newLimit: number;
  newToday: number;
  timezone: string;
  decks: { deckId: string; title: string; due: number; fresh: number }[];
};
type Props = {
  kind: "schedule" | "stats";
  decks: Deck[];
  request: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
  onOpenDeck: (deck: Deck) => void;
  guest?: boolean;
  onLogin?: () => void;
  onStudyGuest?: () => void;
};
const localDate = (value: Date) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

export function ProgressPage({
  kind,
  decks,
  request,
  onOpenDeck,
  guest,
  onLogin,
  onStudyGuest,
}: Props) {
  const { t, locale } = useLocale();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [settings, setSettings] = useState<StudySettingsValue | null>(null);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [planError, setPlanError] = useState("");
  const planRequest = useRef(0);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => localDate(new Date()));
  const [period, setPeriod] = useState<7 | 30>(7);
  const [endDate, setEndDate] = useState(() => localDate(new Date()));
  useEffect(() => {
    let active = true;
    Promise.all([
      request<Review[]>("/api/reviews"),
      request<StudySettingsValue>("/api/study-settings"),
      request<StudyPlan>("/api/study-plan"),
    ])
      .then(([items, preferences, nextPlan]) => {
        if (active) {
          setReviews(items);
          setSettings(preferences);
          setPlan(nextPlan);
          setSelectedDate(dateInZone(new Date(), preferences.timezone));
          setEndDate(dateInZone(new Date(), preferences.timezone));
        }
      })
      .catch(() => {
        if (active)
          setError(
            t(
              "Không thể tải dữ liệu học tập. Hãy thử lại.",
              "Could not load learning data. Please try again.",
            ),
          );
      });
    return () => {
      active = false;
      planRequest.current += 1;
    };
  }, [request, t]);
  if (error)
    return (
      <p role="alert" className="error">
        {error}
      </p>
    );
  if (!reviews || !settings || !plan)
    return (
      <p role="status">
        {t("Đang tải dữ liệu học tập…", "Loading learning data…")}
      </p>
    );
  const allEvents = reviews.flatMap((review) =>
    review.events.map((event) => ({ ...event, deckId: review.deckId })),
  );
  const day = dateInZone(new Date(), settings.timezone);
  const due = reviews.filter(
    (review) =>
      dateInZone(new Date(review.dueAt), settings.timezone) <= selectedDate,
  );
  const completedSelectedDay = allEvents.filter(
    (event) =>
      dateInZone(new Date(event.reviewedAt), settings.timezone) ===
      selectedDate,
  ).length;
  const goalPercent = Math.min(
    100,
    Math.round((completedSelectedDay / settings.goal) * 100),
  );
  const scheduledDecks = decks
    .map((deck) => ({
      deck,
      count: due.filter((review) => review.deckId === deck.id).length,
    }))
    .filter(({ count }) => count > 0);
  const periodDays = Array.from({ length: period }, (_, index) => {
    const date = new Date(`${endDate}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (period - 1 - index));
    const key = date.toISOString().slice(0, 10);
    return {
      key,
      label: new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "vi-VN", {
        day: "2-digit",
        month: "2-digit",
        timeZone: "UTC",
      }).format(date),
      count: allEvents.filter(
        (event) =>
          dateInZone(new Date(event.reviewedAt), settings.timezone) === key,
      ).length,
    };
  });
  const daysActive = periodDays.filter((item) => item.count > 0).length;
  const countWeek = periodDays.reduce((sum, item) => sum + item.count, 0);
  const highest = Math.max(1, ...periodDays.map((item) => item.count));
  const periodStart = periodDays[0].key;
  const periodEvents = allEvents.filter((event) => {
    const key = dateInZone(new Date(event.reviewedAt), settings.timezone);
    return key >= periodStart && key <= endDate;
  });
  const previousEnd = new Date(`${periodStart}T12:00:00Z`);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - period + 1);
  const previousEvents = allEvents.filter((event) => {
    const key = dateInZone(new Date(event.reviewedAt), settings.timezone);
    return (
      key >= previousStart.toISOString().slice(0, 10) &&
      key <= previousEnd.toISOString().slice(0, 10)
    );
  });
  const previousDays = new Set(
    previousEvents.map((event) =>
      dateInZone(new Date(event.reviewedAt), settings.timezone),
    ),
  ).size;
  const previousDuration = previousEvents.reduce(
    (sum, event) => sum + (event.durationMs ?? 0),
    0,
  );
  const durationMs = periodEvents.reduce(
    (sum, event) => sum + (event.durationMs ?? 0),
    0,
  );
  const durationMinutes = Math.floor(durationMs / 60000);
  const breakdown = decks
    .map((deck) => ({
      deck,
      count: periodEvents.filter((event) => event.deckId === deck.id).length,
    }))
    .filter((item) => item.count > 0);
  const colors = [
    "#00aa91",
    "#ffc83d",
    "#1558d6",
    "#ff5b58",
    "#8f68d6",
    "#4c85a1",
  ];
  let running = 0;
  const sectors = breakdown.map((item, index) => {
    const start = running;
    running += (item.count / Math.max(1, countWeek)) * 100;
    return `${colors[index % colors.length]} ${start}% ${running}%`;
  });
  const recent = [...allEvents]
    .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt))
    .slice(0, 8);
  const shiftPeriod = (amount: number) => {
    const value = new Date(`${endDate}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + amount * period);
    setEndDate(value.toISOString().slice(0, 10));
  };
  const refreshPlan = () => {
    const version = ++planRequest.current;
    setPlanError("");
    void request<StudyPlan>("/api/study-plan")
      .then((value) => {
        if (planRequest.current === version) setPlan(value);
      })
      .catch(() => {
        if (planRequest.current === version)
          setPlanError(
            t("Không thể tải lại kế hoạch.", "Could not reload the plan."),
          );
      });
  };
  const [year, month] = selectedDate.split("-").map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const offset = (firstDay.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const changeMonth = (amount: number) => {
    const date = new Date(Date.UTC(year, month - 1 + amount, 1));
    setSelectedDate(
      `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`,
    );
  };
  return (
    <section className="progress-page">
      {guest && kind === "schedule" && (
        <div className="reference-panel guest-progress-notice">
          <div>
            <strong>
              {t(
                "Bạn đang dùng với tư cách khách.",
                "You are browsing as a guest.",
              )}
            </strong>
            <p>
              {t(
                "Đăng nhập để lưu tiến độ, lịch học và cài đặt nhắc nhở trên các thiết bị.",
                "Sign in to save progress, your schedule and reminders across devices.",
              )}
            </p>
          </div>
          <button type="button" className="ref-primary" onClick={onLogin}>
            {t("Đăng nhập", "Sign in")}
          </button>
          <img
            src="/images/design/schedule-guest.webp"
            alt=""
            className="schedule-notice-art"
          />
        </div>
      )}
      {kind === "schedule" ? (
        <>
          <p className="muted">
            {t(
              `Xem các lượt ôn tập theo múi giờ ${settings.timezone}.`,
              `View reviews in the ${settings.timezone} time zone.`,
            )}
          </p>
          <div className="progress-layout schedule-layout">
            <div className="reference-panel progress-panel">
              <div className="calendar-heading">
                <h2>
                  <CalendarDays />{" "}
                  {t(`Tháng ${month}, ${year}`, `Month ${month}, ${year}`)}
                </h2>
                <div className="calendar-navigation">
                  <button
                    type="button"
                    className="ref-outline"
                    aria-label={t("Tháng trước", "Previous month")}
                    onClick={() => changeMonth(-1)}
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="ref-outline"
                    aria-label={t("Tháng sau", "Next month")}
                    onClick={() => changeMonth(1)}
                  >
                    ›
                  </button>
                </div>
              </div>
              <div
                className="calendar-grid"
                aria-label={t(
                  `Lịch tháng ${month} năm ${year}`,
                  `Calendar for month ${month}, ${year}`,
                )}
              >
                {(locale === "en"
                  ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
                  : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
                ).map((label) => (
                  <strong key={label}>{label}</strong>
                ))}
                {Array.from({ length: offset }, (_, index) => {
                  const previousDays = new Date(
                    Date.UTC(year, month - 1, 0),
                  ).getUTCDate();
                  return (
                    <span
                      className="calendar-outside"
                      aria-hidden="true"
                      key={`previous-${index}`}
                    >
                      {previousDays - offset + index + 1}
                    </span>
                  );
                })}
                {Array.from({ length: daysInMonth }, (_, index) => {
                  const date = `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`;
                  const count = reviews.filter(
                    (review) =>
                      dateInZone(new Date(review.dueAt), settings.timezone) ===
                      date,
                  ).length;
                  return (
                    <button
                      type="button"
                      className={date === selectedDate ? "selected" : ""}
                      aria-label={t(
                        `Ngày ${index + 1} tháng ${month}, ${count} lượt đến hạn`,
                        `Day ${index + 1} of month ${month}, ${count} reviews due`,
                      )}
                      aria-pressed={date === selectedDate}
                      key={date}
                      onClick={() => setSelectedDate(date)}
                    >
                      {index + 1}
                      {count > 0 && (
                        <i
                          className={count > 20 ? "busy-day" : undefined}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                {Array.from(
                  { length: (7 - ((offset + daysInMonth) % 7)) % 7 },
                  (_, index) => (
                    <span
                      className="calendar-outside"
                      aria-hidden="true"
                      key={`next-${index}`}
                    >
                      {index + 1}
                    </span>
                  ),
                )}
              </div>
              <div className="calendar-legend">
                <strong>{t("Chú giải ô lịch:", "Calendar key:")}</strong>
                <span>
                  <i /> {t("Có ôn tập (≤ 20 lượt)", "Reviews due (≤ 20)")}
                </span>
                <span>
                  <i className="busy-day" />{" "}
                  {t("Nhiều ôn tập (> 20 lượt)", "Many reviews (> 20)")}
                </span>
                <span>
                  <i className="empty-day" />{" "}
                  {t("Không có lượt đến hạn", "No reviews due")}
                </span>
              </div>
              <label className="progress-date">
                {t("Ngày ôn tập", "Review date")}
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(event) =>
                    setSelectedDate(event.target.value || day)
                  }
                />
              </label>
              <p className="muted">
                {t(
                  "Bao gồm những lượt ôn đã quá hạn đến cuối ngày được chọn.",
                  "Includes reviews overdue by the end of the selected day.",
                )}
              </p>
            </div>
            <div className="reference-panel progress-panel">
              <div className="progress-banner">
                <strong>
                  {t("Lượt cần ôn đến ngày", "Reviews due by")}{" "}
                  {selectedDate.split("-").reverse().join("/")}
                </strong>
                <span>
                  {due.length} {t("lượt", "reviews")}
                </span>
                <strong>
                  {t("Tiến độ mục tiêu:", "Goal progress:")}{" "}
                  {completedSelectedDay} / {settings.goal}{" "}
                  {t("lượt", "reviews")} ({goalPercent}%)
                </strong>
                <progress
                  value={Math.min(completedSelectedDay, settings.goal)}
                  max={settings.goal}
                  aria-label={t(
                    "Tiến độ mục tiêu ngày đã chọn",
                    "Goal progress for selected day",
                  )}
                />
              </div>
              <h2>
                <BookOpen /> {t("Chi tiết theo bộ thẻ", "Breakdown by deck")}
              </h2>
              {scheduledDecks.length === 0 ? (
                <p className="muted">
                  {t("Không có lượt ôn nào đến hạn.", "No reviews are due.")}
                </p>
              ) : (
                scheduledDecks.map(({ deck, count }) => (
                  <div className="progress-row" key={deck.id}>
                    <span>
                      <strong>{deck.title}</strong>
                      <small>
                        {count} {t("lượt ôn theo chế độ", "mode reviews")}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="ref-outline"
                      onClick={() => onOpenDeck(deck)}
                    >
                      {t("Xem bộ thẻ", "View deck")}
                    </button>
                  </div>
                ))
              )}
              <p className="muted">
                {t(
                  "Một thẻ có thể xuất hiện ở nhiều chế độ học.",
                  "A card may appear in multiple study modes.",
                )}
              </p>
              <div className="study-plan-preview">
                <h3>
                  {t("Kế hoạch đề xuất hôm nay", "Today's suggested plan")}
                </h3>
                {planError ? (
                  <p role="alert">
                    {planError}{" "}
                    <button
                      type="button"
                      className="ref-link"
                      onClick={refreshPlan}
                    >
                      {t("Thử lại", "Try again")}
                    </button>
                  </p>
                ) : (
                  <>
                    <p>
                      {t("Đã học", "Reviewed")} {plan.completed}/{plan.goal}{" "}
                      {t("lượt · Thẻ mới", "reviews · New cards")}{" "}
                      {plan.newToday}/{plan.newLimit}
                    </p>
                    {plan.decks.filter((item) => item.due + item.fresh > 0)
                      .length === 0 ? (
                      <p className="muted">
                        {t(
                          "Không có lượt trong kế hoạch đề xuất. Bạn vẫn có thể mở bộ thẻ và chọn ôn thêm.",
                          "There are no reviews in the suggested plan. You can still open a deck and study more.",
                        )}
                      </p>
                    ) : (
                      plan.decks
                        .filter((item) => item.due + item.fresh > 0)
                        .map((item) => (
                          <div className="progress-row" key={item.deckId}>
                            <span>
                              <strong>{item.title}</strong>
                              <small>
                                {item.due} {t("đến hạn", "due")} · {item.fresh}{" "}
                                {t("thẻ mới", "new cards")}
                              </small>
                            </span>
                            <button
                              type="button"
                              className="ref-outline"
                              onClick={() => {
                                const deck = decks.find(
                                  (value) => value.id === item.deckId,
                                );
                                if (deck) onOpenDeck(deck);
                              }}
                            >
                              {t("Mở", "Open")} {item.title}
                            </button>
                          </div>
                        ))
                    )}
                  </>
                )}
              </div>
            </div>
            <fieldset className="study-settings-container" disabled={guest}>
              <StudySettings
                initial={settings}
                request={request}
                onSaved={(value) => {
                  setSettings(value);
                  refreshPlan();
                }}
                decks={decks}
              />
            </fieldset>
          </div>
        </>
      ) : (
        <div className={guest ? "guest-stats-layout" : undefined}>
          <div className="stats-main">
            <p className="muted">
              {t(
                `Theo dõi hoạt động học của bạn theo múi giờ ${settings.timezone}.`,
                `Track your learning activity in the ${settings.timezone} time zone.`,
              )}
            </p>
            <div className="stats-controls">
              <label>
                {t("Khoảng thời gian", "Period")}{" "}
                <select
                  value={period}
                  onChange={(event) =>
                    setPeriod(Number(event.target.value) as 7 | 30)
                  }
                >
                  <option value={7}>{t("7 ngày", "7 days")}</option>
                  <option value={30}>{t("30 ngày", "30 days")}</option>
                </select>
              </label>
              <label>
                {t("Đến ngày", "End date")}{" "}
                <input
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value || day)}
                />
              </label>
              <button
                type="button"
                className="ref-outline"
                aria-label={t("Khoảng trước", "Previous period")}
                onClick={() => shiftPeriod(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                className="ref-outline"
                aria-label={t("Khoảng tiếp theo", "Next period")}
                onClick={() => shiftPeriod(1)}
              >
                ›
              </button>
              <button
                type="button"
                className="ref-outline"
                onClick={() => setEndDate(day)}
              >
                {t("Hôm nay", "Today")}
              </button>
            </div>
            <div className="progress-metrics">
              <div className="reference-panel">
                <BookOpen />
                <span>
                  {t("Lượt ôn đã lưu", "Saved reviews")}
                  <strong>{countWeek}</strong>
                  <small className="stats-comparison">
                    {percentChange(countWeek, previousEvents.length, locale)}
                  </small>
                </span>
              </div>
              <div className="reference-panel">
                <CalendarDays />
                <span>
                  {t("Ngày học", "Study days")}
                  <strong>
                    {daysActive} / {period}
                  </strong>
                  <small className="stats-comparison">
                    {percentChange(daysActive, previousDays, locale)}
                  </small>
                </span>
              </div>
              <div className="reference-panel">
                <BarChart3 />
                <span>
                  {t("Thời gian học", "Study time")}
                  <strong>
                    {Math.floor(durationMinutes / 60)} {t("giờ", "hours")}{" "}
                    {durationMinutes % 60} {t("phút", "minutes")}
                  </strong>
                  <small className="stats-comparison">
                    {percentChange(durationMs, previousDuration, locale)}
                  </small>
                </span>
              </div>
            </div>
            <p className="muted">
              {t("Tổng lượt đã lưu", "Total saved reviews")}{" "}
              <strong>{allEvents.length}</strong> ·{" "}
              {t(
                "Thời gian được tính khi màn hình học đang mở, từ các lượt có ghi nhận thời lượng.",
                "Time is measured while the study screen is open for reviews with recorded duration.",
              )}
            </p>
            <div className="progress-layout">
              <div className="reference-panel progress-panel">
                <h2>
                  <BarChart3 />{" "}
                  {t("Hoạt động học theo ngày", "Daily learning activity")}
                </h2>
                <p className="muted">
                  {t(
                    "Số lượt đánh giá mỗi ngày theo múi giờ đã chọn.",
                    "Reviews per day in the selected time zone.",
                  )}
                </p>
                <div
                  className="progress-chart"
                  aria-label={t(
                    `Số lượt đánh giá trong ${period} ngày`,
                    `Reviews over ${period} days`,
                  )}
                >
                  {periodDays.map((item, index) => (
                    <div className="progress-chart-column" key={item.key}>
                      <strong
                        aria-label={t(
                          `${item.label}: ${item.count} lượt`,
                          `${item.label}: ${item.count} reviews`,
                        )}
                      >
                        {period === 7 || item.count ? item.count : ""}
                      </strong>
                      <div className="progress-chart-track">
                        <div
                          style={{ height: `${(item.count / highest) * 100}%` }}
                        />
                      </div>
                      <span>
                        {period === 7 || index % 5 === 0 || index === period - 1
                          ? item.label
                          : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="reference-panel progress-panel">
                <h2>
                  <BookOpen /> {t("Phân bố theo bộ thẻ", "Breakdown by deck")}
                </h2>
                {breakdown.length > 0 ? (
                  <div className="stats-breakdown">
                    <div
                      className="stats-donut"
                      aria-hidden="true"
                      style={{
                        background: `conic-gradient(${sectors.join(",")})`,
                      }}
                    >
                      <span>
                        {countWeek}
                        <small>{t("lượt", "reviews")}</small>
                      </span>
                    </div>
                    <div>
                      {breakdown.map(({ deck, count }, index) => (
                        <div className="stats-legend" key={deck.id}>
                          <i
                            style={{
                              background: colors[index % colors.length],
                            }}
                          />
                          <span>
                            {deck.title}
                            <small>
                              {count} {t("lượt", "reviews")} (
                              {Math.round((count / countWeek) * 100)}%)
                            </small>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="muted">
                    {t(
                      "Chưa có lượt ôn trong khoảng thời gian này.",
                      "No reviews in this period.",
                    )}
                  </p>
                )}
              </div>
            </div>
            <div className="reference-panel progress-panel">
              <h2>{t("Hoạt động gần đây", "Recent activity")}</h2>
              {recent.length ? (
                recent.map((event, index) => (
                  <div
                    className="progress-row"
                    key={`${event.deckId}-${event.reviewedAt}-${index}`}
                  >
                    <strong>
                      {decks.find((deck) => deck.id === event.deckId)?.title ??
                        t("Bộ thẻ", "Deck")}
                    </strong>
                    <time dateTime={event.reviewedAt}>
                      {new Intl.DateTimeFormat(
                        locale === "en" ? "en-GB" : "vi-VN",
                        {
                          dateStyle: "short",
                          timeStyle: "short",
                          timeZone: settings.timezone,
                        },
                      ).format(new Date(event.reviewedAt))}
                    </time>
                  </div>
                ))
              ) : (
                <p className="muted">
                  {t(
                    "Chưa có hoạt động được lưu.",
                    "No activity has been saved yet.",
                  )}
                </p>
              )}
            </div>
          </div>
          {guest && (
            <aside className="reference-panel guest-stats-prompt">
              <img src="/images/design/statistics-learner.webp" alt="" />
              <h2>
                {t("Đăng nhập để lưu tiến độ", "Sign in to save your progress")}
              </h2>
              <p>
                {t(
                  "Đăng nhập để ghi nhận thống kê, đồng bộ bộ thẻ và tiếp tục học trên mọi thiết bị.",
                  "Sign in to save statistics, sync decks and continue learning across devices.",
                )}
              </p>
              <button type="button" className="ref-primary" onClick={onLogin}>
                {t("Đăng nhập", "Sign in")}
              </button>
              <button
                type="button"
                className="ref-outline"
                onClick={onStudyGuest}
              >
                {t("Học ngay", "Study now")}
              </button>
            </aside>
          )}
        </div>
      )}
    </section>
  );
}
