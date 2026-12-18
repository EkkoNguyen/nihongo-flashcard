import { useEffect, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  Layers3,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type { Deck, VocabularyCard } from "@nihongo/shared";
import { useLocale } from "../../locale.js";
import { ModeGlyph, type Mode } from "../study/studyModes.js";
import "./deckOverview.css";

type Plan = {
  goal: number;
  completed: number;
  decks: { deckId: string; title: string; due: number; fresh: number }[];
};
export function DeckOverview({
  decks,
  request,
  onCreate,
  onDiscover,
  onOpen,
  onStudy,
  onImport,
  onEdit,
  onDelete,
}: {
  decks: Deck[];
  request: <T>(path: string) => Promise<T>;
  onCreate: () => void;
  onDiscover: () => void;
  onOpen: (deck: Deck) => void;
  onStudy: (deck: Deck, mode: Mode) => void;
  onImport: (deck: Deck) => void;
  onEdit: (deck: Deck) => void;
  onDelete: (deck: Deck) => void;
}) {
  const { t } = useLocale();
  const [selectedId, setSelectedId] = useState<string>();
  const [query, setQuery] = useState("");
  const [studyMode, setStudyMode] = useState<Mode>("meaning");
  const [level, setLevel] = useState("");
  const [cardType, setCardType] = useState("");
  const [summaries, setSummaries] = useState<Deck[]>([]);
  const [summaryError, setSummaryError] = useState(false);
  const [summaryAttempt, setSummaryAttempt] = useState(0);
  const [plan, setPlan] = useState<Plan | null>(null);
  const visibleDecks = decks.filter((deck) => {
    const summary = summaries.find((item) => item.id === deck.id);
    return (
      deck.title
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()) &&
      (!level || deck.jlptLevel === level) &&
      (!cardType ||
        summary?.cardTypes?.includes(
          cardType as NonNullable<Deck["cardTypes"]>[number],
        ))
    );
  });
  const selected =
    visibleDecks.find((deck) => deck.id === selectedId) ?? visibleDecks[0];
  const [previewCards, setPreviewCards] = useState<VocabularyCard[] | null>(
    null,
  );
  const [progress, setProgress] = useState<{
    total: number;
    reviewed: number;
  } | null>(null);
  useEffect(() => {
    let active = true;
    setSummaryError(false);
    request<Deck[]>("/api/decks")
      .then((value) => {
        if (active) setSummaries(value);
      })
      .catch(() => {
        if (active) {
          setSummaries([]);
          setSummaryError(true);
        }
      });
    request<Plan>("/api/study-plan")
      .then((value) => {
        if (active) setPlan(value);
      })
      .catch(() => {
        if (active) setPlan(null);
      });
    return () => {
      active = false;
    };
  }, [request, decks, summaryAttempt]);
  useEffect(() => {
    let active = true;
    setPreviewCards(null);
    setProgress(null);
    if (selected) {
      request<VocabularyCard[]>(`/api/decks/${selected.id}/cards`)
        .then((cards) => {
          if (active) setPreviewCards(cards);
        })
        .catch(() => {
          if (active) setPreviewCards(null);
        });
      request<{ total: number; reviewed: number }>(
        `/api/decks/${selected.id}/progress`,
      )
        .then((value) => {
          if (active) setProgress(value);
        })
        .catch(() => {
          if (active) setProgress(null);
        });
    }
    return () => {
      active = false;
    };
  }, [request, selected]);
  return (
    <section className="deck-overview">
      <p className="reference-subtitle">
        {t(
          "Quản lý các bộ thẻ và học theo chế độ bạn chọn.",
          "Manage your decks and study your way.",
        )}
      </p>
      <div className="reference-actions">
        <button type="button" className="ref-outline" onClick={onDiscover}>
          <Search size={19} /> {t("Khám phá bộ thẻ", "Discover decks")}
        </button>
        <button type="button" className="ref-primary" onClick={onCreate}>
          <Plus size={19} /> {t("Tạo bộ thẻ", "Create deck")}
        </button>
        <button
          type="button"
          className="ref-outline"
          disabled={!selected}
          onClick={() => selected && onImport(selected)}
        >
          <Upload size={19} /> {t("Nhập file", "Import file")}
        </button>
      </div>
      <div className="deck-filters">
        <label>
          <span>{t("Tìm bộ thẻ của tôi", "Search my decks")}</span>
          <input
            type="search"
            maxLength={120}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Nhập tên bộ thẻ", "Enter a deck name")}
          />
        </label>
        <label>
          <span>{t("Trình độ JLPT", "JLPT level")}</span>
          <select
            value={level}
            onChange={(event) => setLevel(event.target.value)}
          >
            <option value="">{t("Tất cả trình độ", "All levels")}</option>
            {["N5", "N4", "N3", "N2", "N1"].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>{t("Loại thẻ", "Card type")}</span>
          <select
            value={cardType}
            onChange={(event) => setCardType(event.target.value)}
          >
            <option value="">{t("Tất cả loại thẻ", "All card types")}</option>
            <option value="vocabulary">{t("Từ vựng", "Vocabulary")}</option>
            <option value="kanji">Kanji</option>
            <option value="grammar">{t("Ngữ pháp", "Grammar")}</option>
          </select>
        </label>
      </div>
      {summaryError && (
        <p className="error" role="alert">
          {t(
            "Không thể tải thông tin bộ lọc.",
            "Could not load filter information.",
          )}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => setSummaryAttempt((value) => value + 1)}
          >
            {t("Thử lại", "Try again")}
          </button>
        </p>
      )}
      <div className="deck-overview-layout">
        <div className="deck-overview-content">
          {plan && (
            <div className="deck-today">
              <div>
                <h2>
                  <CalendarDays size={22} /> {t("Học hôm nay", "Today's study")}
                </h2>
                <p>
                  {t("Tiến độ mục tiêu", "Goal progress")}:{" "}
                  <strong>
                    {plan.completed} / {plan.goal}
                  </strong>{" "}
                  {t("lượt", "reviews")}
                </p>
                <progress
                  value={Math.min(plan.completed, plan.goal)}
                  max={plan.goal}
                  aria-label={t(
                    "Tiến độ mục tiêu hôm nay",
                    "Today's goal progress",
                  )}
                />
              </div>
              <div className="deck-today-remaining">
                <strong>{Math.max(0, plan.goal - plan.completed)}</strong>
                <span>{t("lượt còn lại", "reviews left")}</span>
              </div>
              {plan.decks.some((deck) => deck.due > 0) && (
                <div className="deck-today-due">
                  <strong>{t("Thẻ đến hạn hôm nay", "Due today")}</strong>
                  {plan.decks
                    .filter((deck) => deck.due > 0)
                    .slice(0, 3)
                    .map((deck) => (
                      <span key={deck.deckId}>
                        {deck.title}: {deck.due}
                      </span>
                    ))}
                </div>
              )}
            </div>
          )}
          <div className="deck-list-title">
            <Layers3 size={24} />
            <h2>{t("Các bộ thẻ của bạn", "Your decks")}</h2>
            <span>({visibleDecks.length})</span>
          </div>
          {decks.length === 0 ? (
            <div className="empty-state">
              <Layers3 size={28} />
              <h3>{t("Tạo bộ thẻ đầu tiên", "Create your first deck")}</h3>
              <p>
                {t(
                  "Nhóm từ vựng theo chủ đề bạn muốn học.",
                  "Group vocabulary by topics you want to learn.",
                )}
              </p>
              <button type="button" className="ref-outline" onClick={onCreate}>
                {t("Tạo bộ thẻ", "Create deck")}
              </button>
            </div>
          ) : visibleDecks.length === 0 ? (
            <div className="empty-state">
              <p>
                {t(
                  "Không tìm thấy bộ thẻ phù hợp.",
                  "No matching decks found.",
                )}
              </p>
            </div>
          ) : (
            <div className="owned-deck-list">
              {visibleDecks.map((deck) => {
                const allocation = plan?.decks.find(
                  (item) => item.deckId === deck.id,
                );
                return (
                  <article
                    className={`owned-deck-row${selected?.id === deck.id ? " selected" : ""}`}
                    key={deck.id}
                  >
                    <button
                      type="button"
                      className="owned-deck-select"
                      onClick={() => setSelectedId(deck.id)}
                      aria-label={t(
                        `Chọn ${deck.title}`,
                        `Select ${deck.title}`,
                      )}
                      aria-pressed={selected?.id === deck.id}
                    >
                      <span className="owned-deck-icon">
                        <BookOpen size={23} />
                      </span>
                      <span>
                        <strong>{deck.title}</strong>
                        <small>
                          {deck.jlptLevel && `${deck.jlptLevel} · `}
                          {allocation
                            ? t(
                                `Kế hoạch: ${allocation.due} đến hạn · ${allocation.fresh} thẻ mới`,
                                `Plan: ${allocation.due} due · ${allocation.fresh} new`,
                              )
                            : t("Bộ thẻ cá nhân", "Personal deck")}
                        </small>
                      </span>
                    </button>
                    <div className="owned-deck-actions">
                      <button
                        type="button"
                        className="ref-teal"
                        onClick={() => onOpen(deck)}
                      >
                        {t("Mở bộ thẻ", "Open deck")}
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={t(
                          `Sửa ${deck.title}`,
                          `Edit ${deck.title}`,
                        )}
                        onClick={() => onEdit(deck)}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        type="button"
                        className="icon-button danger"
                        aria-label={t(
                          `Xóa ${deck.title}`,
                          `Delete ${deck.title}`,
                        )}
                        onClick={() => onDelete(deck)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <div className="deck-discover-callout">
            <div>
              <h2>{t("Khám phá bộ thẻ", "Discover decks")}</h2>
              <p>
                {t(
                  "Tìm bộ thẻ cơ bản và những bộ thẻ chia sẻ từ cộng đồng.",
                  "Find starter decks and decks shared by the community.",
                )}
              </p>
            </div>
            <button type="button" className="ref-link" onClick={onDiscover}>
              {t("Xem tất cả", "View all")} <ChevronRight size={18} />
            </button>
          </div>
        </div>
        <aside
          className="reference-panel owned-deck-preview"
          aria-label={t("Bộ thẻ đang chọn", "Selected deck")}
        >
          {selected ? (
            <>
              <img
                className="deck-preview-art"
                src="/images/design/guest-vocabulary.webp"
                alt=""
              />
              <span className="owned-preview-icon">
                <BookOpen size={30} />
              </span>
              <h2>{selected.title}</h2>
              <p>
                {previewCards &&
                  `${previewCards.length} ${t("thẻ", "cards")} · `}
                {t("Bộ thẻ cá nhân", "Personal deck")}
              </p>
              {progress && progress.total > 0 && (
                <div className="owned-progress">
                  <h3>{t("Tiến độ học", "Study progress")}</h3>
                  <progress
                    value={progress.reviewed}
                    max={progress.total}
                    aria-label={t(
                      "Số thẻ đã ôn ít nhất một lần",
                      "Cards reviewed at least once",
                    )}
                  />
                  <p>
                    {t("Đã ôn ít nhất một lần", "Reviewed at least once")}:{" "}
                    {progress.reviewed} / {progress.total} {t("thẻ", "cards")}
                  </p>
                </div>
              )}
              <hr />
              <fieldset className="owned-study-modes">
                <legend>{t("Chọn chế độ học", "Choose a study mode")}</legend>
                {(
                  [
                    ["meaning", "Nhớ nghĩa", "Recall meaning"],
                    ["word", "Nhớ từ", "Recall word"],
                    ["listening", "Nghe", "Listening"],
                    ["typing", "Gõ đáp án", "Type answer"],
                    ["multiple", "Trắc nghiệm", "Multiple choice"],
                    ["kanji", "Luyện kanji", "Kanji practice"],
                    ["grammar", "Luyện ngữ pháp", "Grammar practice"],
                  ] as [Mode, string, string][]
                ).map(([value, vi, en]) => (
                  <label
                    key={value}
                    className={studyMode === value ? "selected" : ""}
                  >
                    <input
                      type="radio"
                      name="owned-study-mode"
                      value={value}
                      checked={studyMode === value}
                      onChange={() => setStudyMode(value)}
                    />
                    <span
                      className={`mode-icon mode-icon-${value}`}
                      aria-hidden="true"
                    >
                      <ModeGlyph mode={value} />
                    </span>
                    <span>{t(vi, en)}</span>
                  </label>
                ))}
              </fieldset>
              <button
                type="button"
                className="ref-primary full"
                disabled={!previewCards?.length}
                onClick={() => onStudy(selected, studyMode)}
              >
                {t("Học ngay", "Study now")} <ChevronRight size={18} />
              </button>
              {previewCards && previewCards.length > 0 && (
                <>
                  <h3>{t("Một số thẻ trong bộ", "Sample cards")}</h3>
                  <div className="preview-list">
                    {previewCards.slice(0, 3).map((card) => (
                      <div key={card.id}>
                        <strong>{card.japanese}</strong>
                        <span>
                          {card.reading && `${card.reading} · `}
                          {card.meaning}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <button
                type="button"
                className="ref-outline full"
                onClick={() => onOpen(selected)}
              >
                {t("Xem bộ thẻ", "View deck")} <ChevronRight size={18} />
              </button>
            </>
          ) : (
            <>
              <span className="owned-preview-icon">
                <Layers3 size={30} />
              </span>
              <h2>
                {decks.length
                  ? t("Không có bộ thẻ phù hợp", "No matching deck")
                  : t("Bắt đầu bộ thẻ đầu tiên", "Start your first deck")}
              </h2>
              <p>
                {decks.length
                  ? t(
                      "Hãy thử thay đổi bộ lọc hoặc tìm kiếm.",
                      "Try changing your filters or search.",
                    )
                  : t(
                      "Tạo bộ thẻ riêng hoặc khám phá bộ thẻ có sẵn.",
                      "Create your own deck or explore available decks.",
                    )}
              </p>
              {!decks.length && (
                <button
                  type="button"
                  className="ref-primary full"
                  onClick={onCreate}
                >
                  <Plus size={18} /> {t("Tạo bộ thẻ", "Create deck")}
                </button>
              )}
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
