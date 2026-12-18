import { useState, type FormEvent } from "react";
import { Settings2 } from "lucide-react";
import type { Deck } from "@nihongo/shared";
import { useLocale } from "../../locale.js";

export type StudySettingsValue = {
  goal: number;
  newLimit: number;
  days: number[];
  timezone: string;
  inAppReminder: boolean;
  emailReminder: boolean;
  reminderTime: string;
  deckPreferences: { deckId: string; enabled: boolean; priority: number }[];
};
export function StudySettings({
  initial,
  request,
  onSaved,
  decks,
}: {
  initial: StudySettingsValue;
  request: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
  onSaved: (value: StudySettingsValue) => void;
  decks: Deck[];
}) {
  const { t } = useLocale();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const setDeckPreference = (
    deckId: string,
    changes: Partial<{ enabled: boolean; priority: number }>,
  ) => {
    const previous = value.deckPreferences.find(
      (item) => item.deckId === deckId,
    ) ?? { deckId, enabled: true, priority: 1 };
    setValue({
      ...value,
      deckPreferences: [
        ...value.deckPreferences.filter((item) => item.deckId !== deckId),
        { ...previous, ...changes },
      ],
    });
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const saved = await request<StudySettingsValue>(
        "/api/study-settings",
        "PATCH",
        value,
      );
      setValue(saved);
      onSaved(saved);
      setMessage(t("Đã lưu cài đặt lịch học.", "Study settings saved."));
    } catch {
      setError(
        t(
          "Không thể lưu cài đặt. Kiểm tra thông tin và thử lại.",
          "Could not save settings. Check your entries and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="reference-panel progress-panel study-settings"
      onSubmit={submit}
    >
      <h2>
        <Settings2 /> {t("Cài đặt lịch học", "Study settings")}
      </h2>
      <label>
        {t("Mục tiêu mỗi ngày", "Daily goal")}
        <input
          type="number"
          min={1}
          max={500}
          required
          value={value.goal}
          onChange={(event) =>
            setValue({ ...value, goal: Number(event.target.value) })
          }
        />
      </label>
      <label>
        {t("Giới hạn thẻ mới", "New card limit")}
        <input
          type="number"
          min={0}
          max={500}
          required
          value={value.newLimit}
          onChange={(event) =>
            setValue({ ...value, newLimit: Number(event.target.value) })
          }
        />
      </label>
      <fieldset>
        <legend>{t("Ngày học ưu tiên", "Preferred study days")}</legend>
        <div className="study-days">
          {[
            [1, t("T2", "Mon")],
            [2, t("T3", "Tue")],
            [3, t("T4", "Wed")],
            [4, t("T5", "Thu")],
            [5, t("T6", "Fri")],
            [6, t("T7", "Sat")],
            [0, t("CN", "Sun")],
          ].map(([day, label]) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={value.days.includes(Number(day))}
                onChange={(event) =>
                  setValue({
                    ...value,
                    days: event.target.checked
                      ? [...value.days, Number(day)]
                      : value.days.filter((item) => item !== day),
                  })
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <details className="study-deck-preferences">
        <summary>{t("Bộ thẻ và mức ưu tiên", "Decks and priorities")}</summary>
        {decks.length === 0 ? (
          <p className="muted">
            {t(
              "Tạo bộ thẻ để thêm vào kế hoạch.",
              "Create a deck to add it to your plan.",
            )}
          </p>
        ) : (
          decks.map((deck) => {
            const preference = value.deckPreferences.find(
              (item) => item.deckId === deck.id,
            ) ?? { enabled: true, priority: 1 };
            return (
              <div className="study-deck-setting" key={deck.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={preference.enabled}
                    onChange={(event) =>
                      setDeckPreference(deck.id, {
                        enabled: event.target.checked,
                      })
                    }
                  />{" "}
                  {deck.title}
                </label>
                <label>
                  {t("Ưu tiên", "Priority for")} {deck.title}
                  <select
                    value={preference.priority}
                    disabled={!preference.enabled}
                    onChange={(event) =>
                      setDeckPreference(deck.id, {
                        priority: Number(event.target.value),
                      })
                    }
                  >
                    {Array.from({ length: 10 }, (_, index) => (
                      <option key={index + 1} value={index + 1}>
                        {index + 1}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            );
          })
        )}
      </details>
      <label>
        {t("Múi giờ", "Time zone")}
        <input
          type="text"
          required
          maxLength={100}
          value={value.timezone}
          onChange={(event) =>
            setValue({ ...value, timezone: event.target.value })
          }
        />
      </label>
      <label className="reminder-choice">
        <input
          type="checkbox"
          checked={value.inAppReminder}
          onChange={(event) =>
            setValue({ ...value, inAppReminder: event.target.checked })
          }
        />{" "}
        {t(
          "Nhắc khi mở ứng dụng nếu có lượt đến hạn",
          "Remind me in the app when reviews are due",
        )}
      </label>
      <label className="reminder-choice">
        <input
          type="checkbox"
          checked={value.emailReminder}
          onChange={(event) =>
            setValue({ ...value, emailReminder: event.target.checked })
          }
        />
        {t(
          "Nhắc qua email vào ngày học khi có lượt đến hạn",
          "Email me on study days when reviews are due",
        )}
      </label>
      {value.emailReminder && (
        <label>
          {t(
            "Giờ nhắc theo múi giờ đã chọn",
            "Reminder time in the selected time zone",
          )}
          <input
            type="time"
            value={value.reminderTime}
            onChange={(event) =>
              setValue({ ...value, reminderTime: event.target.value })
            }
            required
          />
        </label>
      )}
      {value.emailReminder && (
        <p className="muted">
          {t(
            "Email nhắc học yêu cầu địa chỉ email đã xác minh.",
            "Email reminders require a verified email address.",
          )}
        </p>
      )}
      <p className="muted study-timezone-hint">
        {t(
          "Nhập múi giờ IANA, ví dụ Asia/Ho_Chi_Minh.",
          "Enter an IANA time zone, e.g. Asia/Ho_Chi_Minh.",
        )}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <button className="ref-primary" disabled={busy}>
        {t("Lưu cài đặt", "Save settings")}
      </button>
    </form>
  );
}
