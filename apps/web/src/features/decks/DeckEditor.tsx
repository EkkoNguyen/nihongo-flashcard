import { useState, type FormEvent } from "react";
import { type Deck } from "@nihongo/shared";
import { useLocale } from "../../locale.js";

import { request } from "../../api/request.js";
import type { ActionState } from "../../api/useAction.js";
export function DeckEditor({
  editingDeck,
  action,
  onClose,
  onSaved,
}: {
  editingDeck: Deck | null;
  action: ActionState;
  onClose: () => void;
  onSaved: (deck: Deck) => void;
}) {
  const { busy, error, run } = action;
  const { t } = useLocale();
  const [deckTitle, setDeckTitle] = useState(editingDeck?.title ?? "");
  const [deckLevel, setDeckLevel] = useState<
    NonNullable<Deck["jlptLevel"]> | ""
  >(editingDeck?.jlptLevel ?? "");
  const saveDeck = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const deck = await request<Deck>(
        editingDeck ? `/api/decks/${editingDeck.id}` : "/api/decks",
        editingDeck ? "PATCH" : "POST",
        { title: deckTitle, jlptLevel: deckLevel || null },
      );

      onSaved(deck);
    });
  };
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="deck-form-title"
      >
        <h2 id="deck-form-title">
          {editingDeck
            ? t("Sửa bộ thẻ", "Edit deck")
            : t("Tạo bộ thẻ", "Create deck")}
        </h2>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <form className="form-stack" onSubmit={saveDeck}>
          <label>
            {t("Tên bộ thẻ", "Deck name")}
            <input
              autoFocus
              required
              maxLength={120}
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
            />
          </label>
          <label>
            {t("Trình độ JLPT (không bắt buộc)", "JLPT level (optional)")}
            <select
              value={deckLevel}
              onChange={(event) =>
                setDeckLevel(event.target.value as typeof deckLevel)
              }
            >
              <option value="">{t("Chưa phân loại", "Not specified")}</option>
              {["N5", "N4", "N3", "N2", "N1"].map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button
              type="button"
              className="button secondary"
              onClick={() => onClose()}
            >
              {t("Hủy", "Cancel")}
            </button>
            <button className="button primary" disabled={busy}>
              {t("Lưu bộ thẻ", "Save deck")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
