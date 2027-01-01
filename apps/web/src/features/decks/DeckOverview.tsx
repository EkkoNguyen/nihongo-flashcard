import { useState } from "react";
import {
  Archive,
  BookOpen,
  ChevronRight,
  Ellipsis,
  Pin,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import type { Deck } from "@nihongo/shared";
import { Sheet } from "../../app/Sheet.js";
import { useLocale } from "../../locale.js";
import type { Journey, Preferences } from "../home/journey.js";
type Props = {
  data: Journey;
  onCreate: () => void;
  onOpen: (deck: Deck) => void;
  onImport: (deck: Deck) => void;
  onEdit: (deck: Deck) => void;
  onDelete: (deck: Deck) => void;
  change: (deck: Deck, value: Preferences) => Promise<void>;
  onDiscover: () => void;
  focusSearch: boolean;
  onLearn: () => void;
};
export function DeckOverview({
  data,
  onCreate,
  onOpen,
  onImport,
  onEdit,
  onDelete,
  change,
  onDiscover,
  focusSearch,
  onLearn,
}: Props) {
  const { t } = useLocale();
  const [tab, setTab] = useState("all"),
    [query, search] = useState(""),
    [level, setLevel] = useState(""),
    [kind, setKind] = useState(""),
    [sort, order] = useState("recent");
  const [menu, setMenu] = useState<Deck>(),
    [archive, setArchive] = useState<Deck>(),
    [keep, setKeep] = useState(true),
    [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const actions = async (deck: Deck, value: Preferences) => {
    setBusy(true);
    setError("");
    try {
      await change(deck, value);
      setMenu(undefined);
      setArchive(undefined);
    } catch {
      setError(
        t(
          "Chưa lưu được thay đổi. Vui lòng thử lại.",
          "Could not save. Please retry.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  const match = (d: Deck, key: string) =>
    key === "archive"
      ? d.archived
      : !d.archived &&
        (key === "all" || (key === "mine" ? !d.copiedFrom : !!d.copiedFrom));
  const rows = data.list
    .filter(
      ({ deck: d }) =>
        match(d, tab) &&
        d.title
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()) &&
        (!level || d.jlptLevel === level) &&
        (!kind || d.cardTypes?.some((x) => x === kind)),
    )
    .sort(
      (a, b) =>
        Number(!!b.deck.pinned) - Number(!!a.deck.pinned) ||
        (sort === "due"
          ? b.due - a.due
          : sort === "alpha"
            ? a.deck.title.localeCompare(b.deck.title)
            : sort === "created"
              ? (b.deck.createdAt ?? "").localeCompare(a.deck.createdAt ?? "")
              : b.last - a.last),
    );
  return (
    <section className="j-library">
      <header className="j-title">
        <h1>{t("Bộ thẻ của tôi", "My decks")}</h1>
        <div className="j-flex">
          <button
            className="j-outline"
            onClick={() => {
              const decks = data.list.filter((i) => !i.deck.archived);
              if (decks.length === 1) onImport(decks[0].deck);
              else setPick(true);
            }}
          >
            <Upload size={16} />
            {t("Nhập CSV", "Import CSV")}
          </button>
          <button className="j-primary" onClick={onCreate}>
            <Plus size={17} />
            {t("Tạo bộ thẻ", "Create deck")}
          </button>
        </div>
      </header>
      <div className="j-tabs">
        {[
          ["all", t("Tất cả", "All")],
          ["mine", t("Đã tạo", "Created")],
          ["saved", t("Đã tải về", "Saved")],
          ["archive", t("Đã lưu trữ", "Archived")],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={key === tab}
            onClick={() => setTab(key)}
          >
            {key === "archive" && <Archive size={16} />}
            {label}
            {key !== "archive" && (
              <b>{data.list.filter((i) => match(i.deck, key)).length}</b>
            )}
          </button>
        ))}
      </div>
      <div className="j-filters">
        <label>
          <Search size={17} />
          <input
            type="search"
            autoFocus={focusSearch}
            aria-label={t("Tìm bộ thẻ của tôi", "Search my decks")}
            placeholder={t("Tìm bộ thẻ", "Search decks")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label={t("Sắp xếp", "Sort")}
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="recent">{t("Học gần đây", "Recently studied")}</option>
          <option value="created">{t("Mới tạo nhất", "Newest")}</option>
          <option value="due">{t("Nhiều thẻ đến hạn", "Most due")}</option>
          <option value="alpha">{t("Tên A–Z", "Name A–Z")}</option>
        </select>
        <select
          aria-label={t("Trình độ JLPT", "JLPT level")}
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="">{t("Mọi trình độ", "All levels")}</option>
          {["N5", "N4", "N3", "N2", "N1"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label={t("Loại thẻ", "Card type")}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">{t("Tất cả loại thẻ", "All types")}</option>
          <option value="vocabulary">{t("Từ vựng", "Vocabulary")}</option>
          <option value="kanji">Kanji</option>
          <option value="grammar">{t("Ngữ pháp", "Grammar")}</option>
        </select>
      </div>
      {rows.length ? (
        <div className="j-table j-box">
          <div className="j-row j-columns">
            <span>{t("Tên bộ thẻ", "Deck")}</span>
            <span>{t("Đã học", "Studied")}</span>
            <span>{t("Đến hạn", "Due")}</span>
          </div>
          {rows.map(({ deck: d, reviewed, due }) => (
            <article className="j-row" key={d.id}>
              <button className="j-identity" onClick={() => onOpen(d)}>
                <span>
                  <BookOpen size={20} />
                </span>
                <div>
                  <b>
                    {d.title} {d.pinned && <Pin size={14} />}
                  </b>
                  <small>
                    {[
                      d.jlptLevel,
                      d.copiedFrom
                        ? t("Đã tải về", "Saved")
                        : t("Đã tạo", "Created"),
                      d.archived
                        ? d.keepReviews
                          ? t("Tiếp tục ôn", "Reviews on")
                          : t("Dừng ôn", "Paused")
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
              </button>
              <div>
                {reviewed}/{d.cardCount ?? 0} {t("thẻ", "cards")}
                <progress value={reviewed} max={d.cardCount || 1} />
              </div>
              <div>
                {due ? (
                  <b className="j-due">
                    {due} {t("thẻ", "due")}
                  </b>
                ) : (
                  "—"
                )}
              </div>
              <button
                className="j-link"
                onClick={() => onOpen(d)}
                aria-label={t("Mở bộ thẻ", "Open deck")}
              >
                {t("Mở", "Open")}
                <ChevronRight size={15} />
              </button>
              <button
                className="j-icon"
                aria-label={t("Tùy chọn ", "Options for ") + d.title}
                onClick={() => {
                  setError("");
                  setMenu(d);
                }}
              >
                <Ellipsis size={20} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="j-box j-blank">
          <BookOpen />
          <p>
            {data.list.length
              ? t("Không tìm thấy bộ thẻ phù hợp.", "No matching decks.")
              : t(
                  "Tạo bộ thẻ đầu tiên hoặc khám phá cộng đồng.",
                  "Create a deck or explore the community.",
                )}
          </p>
          <button className="j-link" onClick={onDiscover}>
            {t("Khám phá bộ thẻ", "Discover decks")}
          </button>
        </div>
      )}
      {pick && (
        <Sheet title={t("Nhập CSV", "Import CSV")} close={() => setPick(false)}>
          {data.list
            .filter((i) => !i.deck.archived)
            .map(({ deck }) => (
              <button
                key={deck.id}
                className="j-outline"
                onClick={() => onImport(deck)}
              >
                {deck.title}
              </button>
            ))}
          <button
            className="j-primary"
            onClick={() => {
              setPick(false);
              onCreate();
            }}
          >
            {t("Tạo bộ thẻ", "Create deck")}
          </button>
        </Sheet>
      )}
      {menu && (
        <Sheet title={menu.title} close={() => setMenu(undefined)}>
          <button
            className="j-outline"
            onClick={() => {
              setMenu(undefined);
              onLearn();
            }}
          >
            {t("Học tập", "Study")}
          </button>
          <button
            className="j-outline"
            onClick={() => {
              setMenu(undefined);
              onEdit(menu);
            }}
          >
            {t("Sửa bộ thẻ", "Edit deck")}
          </button>
          <button
            className="j-outline"
            disabled={busy}
            onClick={() => void actions(menu, { pinned: !menu.pinned })}
          >
            {menu.pinned ? t("Bỏ ghim", "Unpin") : t("Ghim", "Pin")}
          </button>
          <button
            className="j-outline"
            onClick={() => {
              setMenu(undefined);
              setArchive(menu);
              setKeep(menu.keepReviews !== false);
            }}
          >
            {menu.archived
              ? t("Lịch ôn", "Review schedule")
              : t("Lưu trữ", "Archive")}
          </button>
          {menu.archived && (
            <button
              className="j-outline"
              disabled={busy}
              onClick={() =>
                void actions(menu, { archived: false, keepReviews: true })
              }
            >
              {t("Khôi phục", "Restore")}
            </button>
          )}
          <button
            className="j-link danger"
            onClick={() => {
              setMenu(undefined);
              onDelete(menu);
            }}
          >
            {t("Xóa bộ thẻ", "Delete deck")}
          </button>
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
      {archive && (
        <Sheet
          title={t("Lưu trữ bộ thẻ", "Archive deck")}
          close={() => setArchive(undefined)}
        >
          <b>{archive.title}</b>
          <p>
            {t(
              "Các thẻ và tiến độ được giữ nguyên. Bạn có thể khôi phục bất cứ lúc nào.",
              "Cards and progress are preserved. You can restore this deck at any time.",
            )}
          </p>
          <label>
            <input
              type="checkbox"
              checked={keep}
              onChange={(e) => setKeep(e.target.checked)}
            />{" "}
            {t("Tiếp tục nhận lịch ôn", "Keep scheduled reviews")}
          </label>
          <button
            className="j-primary"
            disabled={busy}
            onClick={() =>
              void actions(archive, { archived: true, keepReviews: keep })
            }
          >
            {t("Xác nhận", "Confirm")}
          </button>
          {error && <p role="alert">{error}</p>}
        </Sheet>
      )}
    </section>
  );
}
