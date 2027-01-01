import { useEffect, useState } from "react";
import { localizedBaseDecks, type BaseDeck } from "@nihongo/shared";
import { GuestStudy } from "../study/GuestStudy.js";
import { StudyCopyPrompt } from "../study/StudyCopyPrompt.js";
import { useLocale } from "../../locale.js";
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Check,
  ChevronRight,
  Search,
  UserRound,
} from "lucide-react";
import "./community.css";

type Entry = {
  id: string;
  title: string;
  count: number;
  jlptLevel: string | null;
  cardTypes: string[];
  author: string | null;
  source?: "system" | "community";
};
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
export function CommunityDecks({
  localOnly = false,
  guestProgress = false,
  onLogin,
  onSave,
  savedSources,
  onStudy,
  onLibrary,
  busy: parentBusy = false,
}: {
  localOnly?: boolean;
  guestProgress?: boolean;
  onLogin: (deckId?: string) => void;
  onSave?: (deckId: string) => void;
  savedSources?: ReadonlySet<string>;
  onStudy?: (deckId: string) => void;
  onLibrary?: () => void;
  busy?: boolean;
}) {
  const { t, locale } = useLocale();
  const [source, setSource] = useState<"all" | "system" | "community">(
    localOnly ? "system" : "all",
  );
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [cardType, setCardType] = useState("");
  const [visibleCards, setVisibleCards] = useState(12);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<BaseDeck | null>(null);
  const [selectedSource, setSelectedSource] = useState<"system" | "community">(
    "community",
  );
  const [studying, setStudying] = useState(false);
  const [studyPrompt, setStudyPrompt] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [loginAction, setLoginAction] = useState<"save" | "report">("save");
  const [showReport, setShowReport] = useState(false);
  const [category, setCategory] = useState("spam");
  const [details, setDetails] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setOffset(0);
    setSelected(null);
  }, [query, level, cardType, source]);
  useEffect(() => {
    if (source === "system") {
      setEntries([]);
      setError("");
      return;
    }
    let active = true;
    setEntries(null);
    setError("");
    const params = new URLSearchParams({
      q: query.trim(),
      level,
      type: cardType,
      offset: String(offset),
    });
    void fetch(`${baseUrl}/api/public-decks?${params}`)
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<Entry[]>;
      })
      .then((items) => {
        if (active) setEntries(items);
      })
      .catch(() => {
        if (active)
          setError(
            t(
              "Không thể tải bộ thẻ cộng đồng.",
              "Could not load community decks.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [t, query, level, cardType, offset, source]);
  const systemDecks = localizedBaseDecks(locale);
  const typeNames = new Map([
    ["vocabulary", t("Từ vựng", "Vocabulary")],
    ["kanji", "Kanji"],
    ["grammar", t("Ngữ pháp", "Grammar")],
  ]);
  useEffect(() => {
    if (selectedSource !== "system" || !selected?.id) return;
    const localized = localizedBaseDecks(locale).find(
      (deck) => deck.id === selected.id,
    );
    if (localized) setSelected(localized);
  }, [locale, selected?.id, selectedSource]);
  const systemEntries: Entry[] =
    source !== "community" && offset === 0
      ? systemDecks
          .filter(
            (deck) =>
              `${deck.title} ${deck.description}`
                .toLocaleLowerCase(locale)
                .includes(query.trim().toLocaleLowerCase(locale)) &&
              (!level || deck.jlptLevel === level) &&
              (!cardType ||
                deck.cards.some(
                  (card) => (card.cardType ?? "vocabulary") === cardType,
                )),
          )
          .map((deck) => ({
            id: deck.id,
            title: deck.title,
            count: deck.cards.length,
            jlptLevel: deck.jlptLevel ?? null,
            cardTypes: [
              ...new Set(
                deck.cards.map((card) => card.cardType ?? "vocabulary"),
              ),
            ],
            author: null,
            source: "system",
          }))
      : [];
  const allEntries = [
    ...systemEntries,
    ...(source === "system" ? [] : (entries ?? []).slice(0, 50)).map(
      (entry) => ({ ...entry, source: "community" as const }),
    ),
  ];
  const open = async (entry: Entry) => {
    setSelectedSource(entry.source === "system" ? "system" : "community");
    setBusy(true);
    setError("");
    try {
      if (entry.source === "system") {
        const deck = systemDecks.find((item) => item.id === entry.id);
        if (!deck) throw new Error();
        setSelected(deck);
      } else {
        const response = await fetch(
          `${baseUrl}/api/public-decks/${encodeURIComponent(entry.id)}`,
        );
        if (!response.ok) throw new Error();
        setSelected((await response.json()) as BaseDeck);
      }
      setVisibleCards(12);
      setShowReport(false);
      setReportMessage("");
      setDetails("");
    } catch {
      setError(
        t(
          "Bộ thẻ không còn khả dụng hoặc không thể tải.",
          "This deck is unavailable or could not be loaded.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  if (studying && selected)
    return (
      <GuestStudy
        key={selected.id}
        deck={selected}
        guestProgress={guestProgress && selectedSource === "system"}
        onBack={() => setStudying(false)}
      />
    );
  const selectedId =
    selectedSource === "system" ? selected?.id : `community:${selected?.id}`;
  return (
    <section className="community-page">
      {selected && (
        <button
          className="ref-link"
          type="button"
          onClick={() => setSelected(null)}
        >
          <ArrowLeft size={18} /> {t("Quay lại khám phá", "Back to discover")}
        </button>
      )}
      <h1>{t("Khám phá bộ thẻ", "Discover decks")}</h1>
      <p>
        {localOnly
          ? t(
              "Chọn bộ thẻ có sẵn để xem trước và học thử.",
              "Choose a starter deck to preview and study.",
            )
          : t(
              "Tìm bộ thẻ từ Oboe Journey và cộng đồng, xem trước rồi chọn cách học phù hợp.",
              "Find decks from Oboe Journey and the community, preview them and choose how to study.",
            )}
      </p>
      {!selected && (
        <div className="community-filters">
          <label>
            <span>{t("Tìm bộ thẻ", "Find decks")}</span>
            <div className="community-search">
              <Search size={18} />
              <input
                type="search"
                maxLength={120}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Nhập tên bộ thẻ", "Search deck titles")}
              />
            </div>
          </label>
          {!localOnly && (
            <label>
              {t("Nguồn bộ thẻ", "Deck source")}
              <select
                value={source}
                onChange={(event) =>
                  setSource(
                    event.target.value as "all" | "system" | "community",
                  )
                }
              >
                <option value="all">{t("Tất cả nguồn", "All sources")}</option>
                <option value="system">Oboe Journey</option>
                <option value="community">{t("Cộng đồng", "Community")}</option>
              </select>
            </label>
          )}
          <label>
            {t("Trình độ JLPT", "JLPT level")}
            <select
              value={level}
              onChange={(event) => setLevel(event.target.value)}
            >
              <option value="">{t("Tất cả trình độ", "All levels")}</option>
              {["N5", "N4", "N3", "N2", "N1"].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Loại thẻ", "Card type")}
            <select
              value={cardType}
              onChange={(event) => setCardType(event.target.value)}
            >
              <option value="">{t("Tất cả loại thẻ", "All card types")}</option>
              {Array.from(typeNames, ([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!selected && !entries && !error && (
        <p role="status">
          {t("Đang tải bộ thẻ cộng đồng…", "Loading community decks…")}
        </p>
      )}
      {!selected && entries && allEntries.length === 0 && !error && (
        <p>
          {query || level || cardType
            ? t("Không tìm thấy bộ thẻ phù hợp.", "No matching decks found.")
            : t("Chưa có bộ thẻ phù hợp.", "No decks available.")}
        </p>
      )}
      {!selected && (
        <div className="community-grid">
          {allEntries.map((entry) => {
            const system = entry.source === "system";
            const saved = savedSources?.has(
              system ? entry.id : `community:${entry.id}`,
            );
            const type =
              entry.cardTypes.length === 1
                ? typeNames.get(entry.cardTypes[0])
                : null;
            return (
              <button
                type="button"
                className="community-deck-card"
                data-saved={saved}
                key={`${entry.source}:${entry.id}`}
                disabled={busy}
                aria-label={`${t("Xem bộ thẻ", "View deck")} ${entry.title}`}
                aria-describedby={`deck-source-${entry.source}-${entry.id} deck-meta-${entry.source}-${entry.id}`}
                onClick={() => void open(entry)}
              >
                <span className="community-deck-header">
                  <span className="community-deck-icon">
                    <BookOpen size={22} />
                  </span>
                  <span
                    id={`deck-source-${entry.source}-${entry.id}`}
                    className={`deck-source deck-source-${entry.source}`}
                  >
                    {system ? (
                      <BadgeCheck size={16} />
                    ) : (
                      <UserRound size={16} />
                    )}
                    <span>
                      {system
                        ? "Oboe Journey"
                        : entry.author || t("Ẩn danh", "Anonymous")}
                    </span>
                  </span>
                </span>
                <span className="community-deck-title">
                  <strong>{entry.title}</strong>
                  <ChevronRight size={18} aria-hidden="true" />
                </span>
                <span
                  className="community-deck-info"
                  id={`deck-meta-${entry.source}-${entry.id}`}
                >
                  <span>
                    {entry.jlptLevel && `${entry.jlptLevel} · `}
                    {type && `${type} · `}
                    {entry.count} {t("thẻ", "cards")}
                  </span>
                  {saved && (
                    <span className="community-saved">
                      <Check size={15} strokeWidth={2.5} />
                      {t("Đã lưu", "Saved")}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!selected && entries && (offset > 0 || entries.length > 50) && (
        <div className="community-pagination">
          <button
            type="button"
            className="ref-outline"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            {t("Trang trước", "Previous")}
          </button>
          <span>
            {t("Trang", "Page")} {Math.floor(offset / 50) + 1}
          </span>
          <button
            type="button"
            className="ref-outline"
            disabled={entries.length <= 50}
            onClick={() => setOffset(offset + 50)}
          >
            {t("Trang sau", "Next")}
          </button>
        </div>
      )}
      {selected && (
        <div className="reference-panel community-preview">
          <h3>{selected.title}</h3>
          <p>
            {selected.cards.length} {t("thẻ", "cards")} ·{" "}
            {selectedSource === "system"
              ? "Oboe Journey"
              : `${t("Bộ thẻ cộng đồng", "Community deck")} · ${t("Tác giả", "Author")}: ${selected.author ?? t("Ẩn danh", "Anonymous")}`}
          </p>
          <h4>{t("Xem trước thẻ", "Preview cards")}</h4>
          <div className="community-preview-cards">
            {selected.cards.slice(0, visibleCards).map((card, index) => (
              <div className="community-preview-card" key={card.id ?? index}>
                <strong lang="ja">{card.japanese}</strong>
                <span>
                  {card.reading && <span lang="ja">{card.reading} · </span>}
                  {card.meaning}
                </span>
                {card.example && (
                  <small>
                    {card.example}
                    {card.translation && ` · ${card.translation}`}
                  </small>
                )}
              </div>
            ))}
          </div>
          {visibleCards < selected.cards.length && (
            <button
              type="button"
              className="ref-outline"
              onClick={() => setVisibleCards(visibleCards + 12)}
            >
              {t("Xem thêm thẻ", "Show more cards")}
            </button>
          )}
          <div className="actions">
            <button
              type="button"
              className="ref-teal"
              disabled={parentBusy}
              onClick={() =>
                onStudy ? setStudyPrompt(true) : setStudying(true)
              }
            >
              {t("Học ngay", "Study now")}
            </button>
            {!localOnly && (
              <button
                type="button"
                className="ref-outline"
                disabled={parentBusy}
                onClick={() => {
                  if (onSave && selectedId) onSave(selectedId);
                  else {
                    setLoginAction("save");
                    setShowLogin(true);
                  }
                }}
              >
                {t("Lưu vào thư viện", "Save to library")}
              </button>
            )}
            {selectedSource === "community" && (
              <button
                type="button"
                className="ref-outline action-report"
                onClick={() => {
                  if (!onSave) {
                    setLoginAction("report");
                    setShowLogin(true);
                  } else {
                    setReportMessage("");
                    setShowReport(true);
                  }
                }}
              >
                {t("Báo cáo bộ thẻ", "Report deck")}
              </button>
            )}
          </div>
          {showReport && (
            <form
              className="community-report"
              onSubmit={(event) => {
                event.preventDefault();
                setBusy(true);
                setError("");
                void fetch(
                  `${baseUrl}/api/public-decks/${encodeURIComponent(selected.id)}/reports`,
                  {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ category, details }),
                  },
                )
                  .then(async (response) => {
                    if (!response.ok) throw new Error();
                    const result = (await response.json()) as {
                      alreadyReported: boolean;
                    };
                    setReportMessage(
                      result.alreadyReported
                        ? t(
                            "Bạn đã báo cáo bộ thẻ này.",
                            "You have already reported this deck.",
                          )
                        : t(
                            "Đã gửi báo cáo để kiểm tra.",
                            "Your report has been submitted for review.",
                          ),
                    );
                    setShowReport(false);
                  })
                  .catch(() =>
                    setError(
                      t(
                        "Không thể gửi báo cáo. Hãy thử lại.",
                        "Could not submit the report. Please try again.",
                      ),
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              <label>
                {t("Lý do báo cáo", "Reason for report")}
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  <option value="spam">Spam</option>
                  <option value="harmful">
                    {t("Nội dung không phù hợp", "Inappropriate content")}
                  </option>
                  <option value="copyright">
                    {t("Bản quyền", "Copyright")}
                  </option>
                  <option value="other">{t("Lý do khác", "Other")}</option>
                </select>
              </label>
              <label>
                {t("Chi tiết (không bắt buộc)", "Details (optional)")}
                <textarea
                  maxLength={500}
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                />
              </label>
              <div className="actions">
                <button type="submit" className="ref-primary" disabled={busy}>
                  {t("Gửi báo cáo", "Submit report")}
                </button>
                <button
                  type="button"
                  className="ref-outline"
                  onClick={() => setShowReport(false)}
                >
                  {t("Hủy", "Cancel")}
                </button>
              </div>
            </form>
          )}
          {reportMessage && <p role="status">{reportMessage}</p>}
        </div>
      )}
      {showLogin && selected && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="community-login-title"
          >
            <h2 id="community-login-title">
              {loginAction === "report"
                ? t("Báo cáo bộ thẻ", "Report deck")
                : t("Lưu bộ thẻ vào thư viện", "Save deck to library")}
            </h2>
            <p>
              {loginAction === "report"
                ? t("Đăng nhập để gửi báo cáo.", "Sign in to submit a report.")
                : t(
                    "Đăng nhập để lưu một bản sao riêng.",
                    "Sign in to save your own copy.",
                  )}
            </p>
            <button
              type="button"
              className="ref-primary"
              onClick={() =>
                onLogin(loginAction === "report" ? undefined : selectedId)
              }
            >
              {t("Đăng nhập", "Sign in")}
            </button>
            <button
              type="button"
              className="ref-outline"
              onClick={() => setShowLogin(false)}
            >
              {t("Tiếp tục học không đăng nhập", "Continue as a guest")}
            </button>
          </section>
        </div>
      )}
      {studyPrompt && selected && onStudy && onLibrary && (
        <StudyCopyPrompt
          onClose={() => setStudyPrompt(false)}
          onLibrary={() => {
            setStudyPrompt(false);
            onLibrary();
          }}
          onPractice={() => {
            setStudyPrompt(false);
            setStudying(true);
          }}
          onSaveAndStudy={() => {
            setStudyPrompt(false);
            if (selectedId) onStudy(selectedId);
          }}
        />
      )}
    </section>
  );
}
