import { useState } from "react";
import { BookOpen, Plus, ChevronLeft, Pencil, Trash2 } from "lucide-react";
import { type Deck, type VocabularyCard } from "@nihongo/shared";
import { useLocale } from "../../locale.js";

import { request } from "../../api/request.js";
import type { Dispatch, SetStateAction } from "react";
import type { ActionState } from "../../api/useAction.js";
export function DeckDetail({
  selected,
  cards,
  setCards,
  action,
  onBack,
  onStudy,
  onImport,
  onEdit,
  onUpdated,
}: {
  selected: Deck;
  cards: VocabularyCard[];
  setCards: Dispatch<SetStateAction<VocabularyCard[]>>;
  action: ActionState;
  onBack: () => void;
  onStudy: () => void;
  onImport: () => void;
  onEdit: (card: VocabularyCard | null) => void;
  onUpdated: (deck: Deck) => void;
}) {
  const { t } = useLocale();
  const { busy, error, setError, run } = action;
  const [showPublish, setShowPublish] = useState(false);
  const [shareAuthor, setShareAuthor] = useState(false);
  const changeVisibility = (
    deck: Deck,
    visibility: "public" | "private",
    showAuthor = false,
  ) =>
    void run(async () => {
      const updated = await request<Deck>(
        `/api/decks/${deck.id}/visibility`,
        "PATCH",
        { visibility, showAuthor },
      );
      onUpdated(updated);
      setShowPublish(false);
    });
  const removeCard = (card: VocabularyCard) => {
    if (
      !window.confirm(
        t(`Xóa thẻ “${card.japanese}”?`, `Delete “${card.japanese}”?`),
      )
    )
      return;
    void run(async () => {
      await request(`/api/decks/${selected.id}/cards/${card.id}`, "DELETE");
      setCards((previous) => previous.filter((item) => item.id !== card.id));
    });
  };

  return (
    <>
      <section className="content-section">
        <button className="back-button" onClick={() => onBack()}>
          <ChevronLeft size={18} /> {t("Bộ thẻ của tôi", "My decks")}
        </button>
        <div className="section-heading">
          <div>
            <h2>{selected.title}</h2>
            <p className="muted">
              {cards.length} {t("thẻ từ vựng", "cards")}
            </p>
          </div>
          <div className="actions">
            <button className="button secondary" onClick={() => onEdit(null)}>
              <Plus size={18} /> {t("Thêm thẻ", "Add card")}
            </button>
            <button
              className="button primary"
              disabled={!cards.length}
              onClick={() => {
                onStudy();
              }}
            >
              {t("Ôn tập", "Study")}
            </button>
            <button className="button secondary" onClick={() => onImport()}>
              {t("Nhập CSV", "Import CSV")}
            </button>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                if (selected.visibility !== "public") {
                  setError("");
                  setShareAuthor(false);
                  setShowPublish(true);
                  return;
                }
                if (
                  !window.confirm(
                    t(
                      "Ngừng công khai bộ thẻ này? Các bản sao đã tải sẽ vẫn thuộc người tải.",
                      "Unpublish this deck? Downloaded copies remain with their owners.",
                    ),
                  )
                )
                  return;
                changeVisibility(selected, "private");
              }}
            >
              {selected.visibility === "public"
                ? t("Ngừng công khai", "Unpublish")
                : t("Công khai bộ thẻ", "Publish deck")}
            </button>
          </div>
        </div>
        {cards.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={28} />
            <h3>{t("Chưa có thẻ nào", "No cards yet")}</h3>
            <p>
              {t(
                "Thêm từ vựng đầu tiên để bắt đầu ôn tập.",
                "Add your first card to start studying.",
              )}
            </p>
            <button className="button secondary" onClick={() => onEdit(null)}>
              {t("Thêm thẻ", "Add card")}
            </button>
          </div>
        ) : (
          <div className="word-list">
            {cards.map((card) => (
              <article className="word-row" key={card.id}>
                <div>
                  <strong className="japanese">{card.japanese}</strong>
                  {card.reading && (
                    <span className="reading">{card.reading}</span>
                  )}
                </div>
                <p>{card.meaning}</p>
                <div className="card-actions">
                  <button
                    className="icon-button"
                    aria-label={t(
                      `Sửa ${card.japanese}`,
                      `Edit ${card.japanese}`,
                    )}
                    onClick={() => onEdit(card)}
                  >
                    <Pencil size={17} />
                  </button>
                  <button
                    className="icon-button danger"
                    aria-label={t(
                      `Xóa ${card.japanese}`,
                      `Delete ${card.japanese}`,
                    )}
                    onClick={() => removeCard(card)}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      {showPublish && selected && (
        <div className="modal-backdrop">
          <section
            className="modal publish-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !busy) setShowPublish(false);
            }}
          >
            <h2 id="publish-title">{t("Chia sẻ bộ thẻ", "Share deck")}</h2>
            <p>
              {t(
                "Từ, nghĩa, cách đọc, ví dụ, ghi chú và tags sẽ hiển thị công khai. Audio và hình ảnh cá nhân không được chia sẻ. Bộ thẻ cần có 1–200 thẻ.",
                "Words, meanings, readings, examples, notes and tags will be public. Personal audio and images are not shared. The deck must contain 1–200 cards.",
              )}
            </p>
            <label className="publish-author">
              <input
                type="checkbox"
                checked={shareAuthor}
                onChange={(event) => setShareAuthor(event.target.checked)}
              />{" "}
              <span>
                {t(
                  "Hiển thị tên hồ sơ của tôi với tư cách tác giả",
                  "Show my profile name as the author",
                )}
              </span>
            </label>
            <p className="muted">
              {t(
                "Nếu không chọn, bộ thẻ sẽ hiển thị là ẩn danh.",
                "If unchecked, the deck is shown anonymously.",
              )}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                className="ref-outline"
                onClick={() => setShowPublish(false)}
                disabled={busy}
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                type="button"
                className="ref-primary"
                onClick={() =>
                  changeVisibility(selected, "public", shareAuthor)
                }
                disabled={busy}
              >
                {t("Công khai bộ thẻ", "Publish deck")}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
