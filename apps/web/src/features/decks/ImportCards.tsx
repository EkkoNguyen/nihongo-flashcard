import { useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { parseVocabularyInput, type VocabularyInput } from "@nihongo/shared";
import { useLocale } from "../../locale.js";
import { createRandomId } from "../../randomId.js";
import { FileUp, FileSpreadsheet, Volume2, X } from "lucide-react";

type Props = {
  deckId: string;
  request: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
  onImported: () => Promise<void>;
  onClose: () => void;
};
type Batch = { requestId: string; cards: VocabularyInput[] };
export function ImportCards({ deckId, request, onImported, onClose }: Props) {
  const { t } = useLocale();
  const [rows, setRows] = useState<string[][]>([]);
  const [fileName, setFileName] = useState("");
  const [japanese, setJapanese] = useState("0");
  const [meaning, setMeaning] = useState("1");
  const [reading, setReading] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Batch | null>(null);
  const [completed, setCompleted] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog.current?.querySelector<HTMLButtonElement>(".import-close")?.focus();
    return () => previous?.focus();
  }, []);
  const headers = rows[0] ?? [];
  const preview = useMemo(
    () =>
      rows.slice(1).map((row, index) => ({
        line: index + 2,
        card: parseVocabularyInput({
          japanese: row[Number(japanese)] ?? "",
          meaning: row[Number(meaning)] ?? "",
          reading: reading ? (row[Number(reading)] ?? "") : "",
        }),
      })),
    [rows, japanese, meaning, reading],
  );
  const valid = preview.flatMap((item) => (item.card ? [item.card] : []));
  const invalid = preview.filter((item) => !item.card);
  const mappingValid =
    japanese !== meaning &&
    (!reading || (reading !== japanese && reading !== meaning));
  const load = async (file: File | undefined) => {
    setError("");
    setRows([]);
    setFileName(file?.name ?? "");
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError(
        t("Tệp CSV tối đa 512 KB.", "CSV files must be at most 512 KB."),
      );
      return;
    }
    try {
      const text = await file.text();
      const parsed = Papa.parse<string[]>(text, {
        delimiter: ",",
        skipEmptyLines: "greedy",
      });
      if (
        parsed.errors.length ||
        parsed.data.length < 2 ||
        parsed.data.length > 201 ||
        parsed.data[0].length < 2
      ) {
        setError(
          t(
            "CSV cần hàng tiêu đề, từ 1 đến 200 dòng dữ liệu và ít nhất 2 cột hợp lệ.",
            "CSV needs a header, 1 to 200 data rows and at least 2 valid columns.",
          ),
        );
        return;
      }
      setRows(parsed.data);
      setJapanese("0");
      setMeaning("1");
      const readingIndex = parsed.data[0].findIndex(
        (header, index) =>
          index > 1 &&
          /^(cách đọc|cach doc|reading|đọc|doc)$/i.test(header.trim()),
      );
      setReading(readingIndex < 0 ? "" : String(readingIndex));
    } catch {
      setError(
        t(
          "Không thể đọc tệp. Hãy chọn lại tệp CSV UTF-8.",
          "Could not read the file. Select a UTF-8 CSV file.",
        ),
      );
    }
  };
  const submit = async () => {
    let batch: Batch;
    try {
      batch = pending ?? { requestId: createRandomId(), cards: valid };
    } catch {
      setError(
        t(
          "Trình duyệt không hỗ trợ tạo mã an toàn để nhập thẻ.",
          "Your browser cannot create a secure import ID.",
        ),
      );
      return;
    }
    setPending(batch);
    setBusy(true);
    setError("");
    try {
      await request(`/api/decks/${deckId}/import`, "POST", batch);
      setCompleted(true);
      try {
        await onImported();
      } catch {
        setError(
          t(
            "Đã nhập thẻ nhưng không thể tải lại danh sách. Hãy mở lại bộ thẻ.",
            "Cards were imported, but the list could not be refreshed. Reopen the deck.",
          ),
        );
      }
    } catch {
      setError(
        t(
          "Chưa xác nhận được kết quả. Hãy thử lại cùng lần nhập này để tránh tạo thẻ trùng.",
          "The result could not be confirmed. Retry this import to avoid duplicate cards.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    if (
      pending &&
      !completed &&
      !window.confirm(
        t(
          "Kết quả nhập chưa được xác nhận. Nếu nhập lại bằng tệp này, thẻ có thể bị trùng. Vẫn đóng?",
          "The import result is unconfirmed. Reimporting this file may create duplicates. Close anyway?",
        ),
      )
    )
      return;
    onClose();
  };
  const column = (
    label: string,
    value: string,
    change: (value: string) => void,
    optional = false,
  ) => (
    <label>
      {label}
      <select
        value={value}
        disabled={busy || !!pending}
        onChange={(event) => change(event.target.value)}
      >
        {optional && <option value="">{t("Không chọn", "None")}</option>}
        {headers.map((header, index) => (
          <option key={index} value={String(index)}>
            {header || t(`Cột ${index + 1}`, `Column ${index + 1}`)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="modal-backdrop">
      <section
        ref={dialog}
        className="modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        onKeyDown={(event) => {
          if (event.currentTarget.querySelector("select:where(:open)")) return;
          if (event.key === "Escape" && !busy) {
            event.preventDefault();
            close();
            return;
          }
          if (event.key !== "Tab") return;
          const controls = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
            ),
          ];
          if (!controls.length) return;
          if (event.shiftKey && document.activeElement === controls[0]) {
            event.preventDefault();
            controls.at(-1)?.focus();
          } else if (
            !event.shiftKey &&
            document.activeElement === controls.at(-1)
          ) {
            event.preventDefault();
            controls[0].focus();
          }
        }}
      >
        <header className="import-header">
          <span className="import-header-icon">
            <FileSpreadsheet size={24} aria-hidden="true" />
          </span>
          <div>
            <h2 id="import-title">
              {t("Nhập thẻ từ CSV", "Import cards from CSV")}
            </h2>
            <p>
              {t(
                "Thêm nhiều thẻ vào bộ thẻ của bạn.",
                "Add multiple cards to your deck.",
              )}
            </p>
          </div>
          <button
            type="button"
            className="import-close"
            disabled={busy}
            onClick={close}
            aria-label={t("Đóng cửa sổ nhập", "Close import dialog")}
          >
            <X size={20} />
          </button>
        </header>
        <div className="import-body">
          {!completed && (
            <label className="import-file-picker">
              <FileUp size={24} aria-hidden="true" />
              <span>
                <strong>{t("Chọn tệp CSV", "Choose CSV file")}</strong>
                <small>
                  {fileName ||
                    t(
                      "UTF-8 · Tối đa 200 thẻ và 512 KB",
                      "UTF-8 · Up to 200 cards and 512 KB",
                    )}
                </small>
              </span>
              <input
                className="import-file-input"
                type="file"
                aria-label={t("Chọn tệp CSV", "Choose CSV file")}
                accept=".csv,text/csv"
                disabled={busy || !!pending}
                onChange={(event) => void load(event.target.files?.[0])}
              />
            </label>
          )}
          {rows.length > 0 && !completed && (
            <>
              <div className="import-mapping">
                <h3>{t("Ghép cột dữ liệu", "Match columns")}</h3>
                {column(
                  t("Cột từ tiếng Nhật", "Japanese word column"),
                  japanese,
                  setJapanese,
                )}
                {column(t("Cột nghĩa", "Meaning column"), meaning, setMeaning)}
                {column(
                  t("Cột cách đọc (tùy chọn)", "Reading column (optional)"),
                  reading,
                  setReading,
                  true,
                )}
              </div>
              {!mappingValid && (
                <p role="alert" className="error">
                  {t(
                    "Mỗi trường cần chọn một cột khác nhau.",
                    "Each field must use a different column.",
                  )}
                </p>
              )}
              <p className="import-count">
                {valid.length} {t("dòng hợp lệ", "valid rows")} ·{" "}
                {invalid.length} {t("dòng lỗi", "invalid rows")}
              </p>
              {invalid.length > 0 && (
                <p className="error">
                  {t(
                    "Dòng thiếu từ hoặc nghĩa, hoặc quá dài:",
                    "Rows missing a word or meaning, or too long:",
                  )}{" "}
                  {invalid.map((item) => item.line).join(", ")}.{" "}
                  {t(
                    "Các dòng này sẽ không được nhập.",
                    "These rows will not be imported.",
                  )}
                </p>
              )}
              <div
                className="import-preview"
                aria-label={t("Xem trước thẻ", "Card preview")}
              >
                <strong>{t("Xem trước 5 dòng đầu", "First 5 rows")}</strong>
                {preview.slice(0, 5).map((item) => (
                  <div key={item.line}>
                    {t("Dòng", "Row")} {item.line}:{" "}
                    {item.card
                      ? `${item.card.japanese} · ${item.card.meaning}`
                      : t("Không hợp lệ", "Invalid")}
                  </div>
                ))}
              </div>
            </>
          )}
          {!completed && (
            <div className="import-audio-note">
              <Volume2 size={20} aria-hidden="true" />
              <p>
                {t(
                  "CSV hiện chỉ nhập từ, nghĩa và cách đọc. Để dùng bản ghi âm riêng, hãy thêm âm thanh trong phần sửa từng thẻ sau khi nhập. Một số thiết bị có thể đọc tiếng Nhật bằng giọng hệ thống.",
                  "CSV currently imports words, meanings and readings. To use recordings, add audio when editing each card after import. Some devices can read Japanese using a system voice.",
                )}
              </p>
            </div>
          )}
        </div>
        {(error || completed) && (
          <div className="import-result">
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {completed && (
              <p role="status">
                {t(
                  `Đã nhập ${pending?.cards.length} thẻ.`,
                  `Imported ${pending?.cards.length} cards.`,
                )}
              </p>
            )}
          </div>
        )}
        <footer className="actions import-footer">
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={close}
          >
            {t("Đóng", "Close")}
          </button>
          {!completed && rows.length > 0 && (
            <button
              type="button"
              className="button primary"
              disabled={busy || !valid.length || !mappingValid}
              onClick={() => void submit()}
            >
              {busy
                ? t("Đang nhập…", "Importing…")
                : pending
                  ? t("Thử lại", "Try again")
                  : t(
                      `Nhập ${valid.length} thẻ`,
                      `Import ${valid.length} cards`,
                    )}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
