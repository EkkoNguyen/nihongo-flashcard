import { useState } from "react";
import { CalendarDays, ChevronRight, Plus, Flame } from "lucide-react";
import { useLocale } from "../../locale.js";
import { Sheet } from "../../app/Sheet.js";
import {
  actionFor,
  shiftDay,
  type Journey,
  type Preferences,
} from "../home/journey.js";
import type { Start } from "../home/Today.js";
import type { Deck } from "@nihongo/shared";
export function Timetable({
  data,
  start,
  change,
  openLibrary,
}: {
  data: Journey;
  start: Start;
  change: (deck: Deck, p: Preferences) => Promise<void>;
  openLibrary: () => void;
}) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false),
    [time, setTime] = useState("20:00"),
    [days, setDays] = useState([1, 2, 3, 4, 5]),
    [id, setId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const choices = data.list.filter((i) => !i.deck.archived);
  const chosen = choices.find((i) => i.deck.id === id)?.deck;
  function choose(d: Deck) {
    setId(d.id);
    setTime(d.studyTime ?? "20:00");
    setDays(d.studyDays?.length ? d.studyDays : [1, 2, 3, 4, 5]);
    setError("");
  }
  const save = async (clear = false) => {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      await change(
        chosen,
        clear
          ? { studyTime: null, studyDays: [] }
          : { studyTime: time, studyDays: days },
      );
      setOpen(false);
    } catch {
      setError(t("Chưa thể lưu lịch.", "Could not save the schedule."));
    } finally {
      setBusy(false);
    }
  };
  const labels =
    locale === "vi"
      ? ["CN", "T2", "T3", "T4", "T5", "T6", "T7"]
      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let streak = 0;
  for (
    let day = data.studied.has(data.today)
      ? data.today
      : shiftDay(data.today, -1);
    data.studied.has(day);
    day = shiftDay(day, -1)
  )
    streak++;
  return (
    <>
      <div className="j-streak">
        <Flame size={25} />
        <strong>
          {t("Chuỗi học liên tiếp", "Consecutive study days")} · {streak}{" "}
          {t("ngày", "days")}
        </strong>
        <button
          className="j-primary"
          onClick={() => {
            if (!choices.length) return openLibrary();
            choose(
              choices.find((i) => !i.deck.studyTime)?.deck ?? choices[0].deck,
            );
            setOpen(true);
          }}
        >
          <Plus size={16} />
          {choices.length
            ? t("Thêm buổi học", "Schedule session")
            : t("Thêm bộ thẻ", "Add deck")}
        </button>
      </div>
      {choices.some((i) => i.deck.studyTime) && (
        <section className="j-box j-calendar">
          <h2>
            <CalendarDays size={19} />{" "}
            {t("Lịch học hằng tuần", "Weekly timetable")}
          </h2>
          {choices
            .filter((i) => i.deck.studyTime)
            .sort((a, b) => a.deck.studyTime!.localeCompare(b.deck.studyTime!))
            .map((i) => (
              <div className="j-slot" key={i.deck.id}>
                <time>{i.deck.studyTime}</time>
                <CalendarDays size={17} />
                <span>
                  {i.deck.title}
                  <small>
                    {i.deck.studyDays?.map((d) => labels[d]).join(" · ")}
                  </small>
                </span>
                {i.deck.active || i.fresh || i.due ? (
                  <button
                    className="j-link"
                    onClick={() => start(i.deck, actionFor(i))}
                  >
                    {i.deck.active
                      ? t("Tiếp tục", "Continue")
                      : t("Học", "Study")}
                  </button>
                ) : null}
                <button
                  className="j-link"
                  onClick={() => {
                    choose(i.deck);
                    setOpen(true);
                  }}
                >
                  {t("Sửa", "Edit")}
                  <ChevronRight size={14} />
                </button>
              </div>
            ))}
        </section>
      )}
      {open && (
        <Sheet
          title={t("Lịch học hằng tuần", "Weekly timetable")}
          close={() => setOpen(false)}
        >
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <label>
              {t("Bộ thẻ", "Deck")}
              <select
                value={id}
                onChange={(e) => {
                  const d = choices.find((i) => i.deck.id === e.target.value);
                  if (d) choose(d.deck);
                }}
              >
                {choices.map((i) => (
                  <option key={i.deck.id} value={i.deck.id}>
                    {i.deck.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Giờ học", "Study time")}
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
            <small>{data.plan.timezone}</small>
            <div className="j-flex">
              {[1, 2, 3, 4, 5, 6, 0].map((n) => (
                <button
                  key={n}
                  className="j-outline"
                  type="button"
                  aria-pressed={days.includes(n)}
                  onClick={() =>
                    setDays(
                      days.includes(n)
                        ? days.filter((d) => d !== n)
                        : [...days, n],
                    )
                  }
                >
                  {labels[n]}
                </button>
              ))}
            </div>
            {chosen?.studyTime && (
              <button
                type="button"
                disabled={busy}
                className="j-link danger"
                onClick={() => void save(true)}
              >
                {t("Xóa lịch của bộ thẻ", "Remove deck schedule")}
              </button>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="j-primary" disabled={!days.length || busy}>
              {t("Lưu lịch", "Save schedule")}
            </button>
          </form>
        </Sheet>
      )}
    </>
  );
}
