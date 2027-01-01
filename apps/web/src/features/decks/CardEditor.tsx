import { useEffect, useState, type FormEvent } from "react";
import { Layers3 } from "lucide-react";
import {
  parseVocabularyInput,
  type Deck,
  type VocabularyCard,
} from "@nihongo/shared";
import { AudioInput } from "./AudioInput.js";
import { useLocale } from "../../locale.js";

import { baseUrl, request } from "../../api/request.js";
import { emptyCard, type CardForm } from "./cardForm.js";
import type { Dispatch, SetStateAction } from "react";
import type { ActionState } from "../../api/useAction.js";
export function CardEditor({
  selected,
  initialCard,
  cards,
  setCards,
  action,
  onClose,
}: {
  selected: Deck;
  initialCard: VocabularyCard | null;
  cards: VocabularyCard[];
  setCards: Dispatch<SetStateAction<VocabularyCard[]>>;
  action: ActionState;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const { busy, error, setError, run } = action;
  const [cardForm, setCardForm] = useState<CardForm>(initialCard ?? emptyCard);
  const [editingCard, setEditingCard] = useState<VocabularyCard | null>(
    initialCard,
  );
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [tagText, setTagText] = useState(initialCard?.tags?.join(", ") ?? "");
  const [distractorText, setDistractorText] = useState(
    initialCard?.distractors?.join("\n") ?? "",
  );

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);
  const saveCard = (event: FormEvent) => {
    event.preventDefault();

    const tags = [
      ...new Set(
        tagText
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ];
    if (tags.length > 20 || tags.some((tag) => tag.length > 40)) {
      setError(
        t(
          "Tối đa 20 tags, mỗi tag không quá 40 ký tự.",
          "Use at most 20 tags, each no longer than 40 characters.",
        ),
      );
      return;
    }
    const distractors =
      cardForm.cardType === "grammar"
        ? distractorText
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean)
        : [];
    if (distractors.length && distractors.length !== 3) {
      setError(
        t(
          "Nhập ba phương án sai, mỗi phương án trên một dòng.",
          "Enter three incorrect choices, one per line.",
        ),
      );
      return;
    }
    if (!parseVocabularyInput({ ...cardForm, tags, distractors })) {
      setError(
        t(
          "Kiểm tra nội dung thẻ. Câu điền khuyết cần một đáp án trong {{ }} và các phương án sai phải khác nhau.",
          "Check the card. Cloze sentences need one answer in {{ }} and distinct incorrect choices.",
        ),
      );
      return;
    }
    const addAnother =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "another";
    void run(async () => {
      const path = `/api/decks/${selected.id}/cards`;
      const card = await request<VocabularyCard>(
        editingCard ? `${path}/${editingCard.id}` : path,
        editingCard ? "PATCH" : "POST",
        { ...cardForm, tags, distractors },
      );
      setCards((previous) =>
        editingCard
          ? previous.map((item) => (item.id === card.id ? card : item))
          : [...previous, card],
      );
      setEditingCard(card);
      if (audioFile) {
        const data = new FormData();
        data.append("file", audioFile);
        const response = await fetch(`${baseUrl}${path}/${card.id}/audio`, {
          method: "POST",
          credentials: "include",
          body: data,
        });
        if (!response.ok)
          throw new Error(
            t(
              "Thẻ đã được lưu nhưng không thể lưu audio. Hãy thử lại.",
              "The card was saved, but audio could not be saved. Please try again.",
            ),
          );
        setCards((previous) =>
          previous.map((item) =>
            item.id === card.id ? { ...item, hasAudio: true } : item,
          ),
        );
      }
      if (imageFile) {
        const data = new FormData();
        data.append("file", imageFile);
        const response = await fetch(`${baseUrl}${path}/${card.id}/image`, {
          method: "POST",
          credentials: "include",
          body: data,
        });
        if (!response.ok)
          throw new Error(
            t(
              "Thẻ đã được lưu nhưng không thể lưu hình ảnh. Hãy chọn PNG, JPEG hoặc WebP tối đa 5 MB rồi thử lại.",
              "The card was saved, but the image could not be saved. Choose a PNG, JPEG or WebP up to 5 MB and try again.",
            ),
          );
        setCards((previous) =>
          previous.map((item) =>
            item.id === card.id ? { ...item, hasImage: true } : item,
          ),
        );
      }
      if (!addAnother) onClose();
      setEditingCard(null);
      setCardForm(emptyCard);
      setAudioFile(null);
      setImageFile(null);
      setTagText("");
      setDistractorText("");
    });
  };
  return (
    <div className="modal-backdrop card-editor-backdrop">
      <section
        className="modal card-editor-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-form-title"
        onKeyDown={(event) => {
          if (
            event.key === "Escape" &&
            !busy &&
            !event.currentTarget.querySelector("select:where(:open)")
          )
            onClose();
        }}
      >
        <h2 id="card-form-title">
          {editingCard
            ? t("Chỉnh sửa thẻ", "Edit card")
            : t("Tạo thẻ mới", "Create card")}
        </h2>
        <p className="muted">
          {t(
            `Thêm hoặc chỉnh sửa thẻ trong bộ ${selected.title}.`,
            `Add or edit cards in ${selected.title}.`,
          )}
        </p>
        <div className="card-editor-context">
          <Layers3 size={20} />
          <span>
            {t("Bộ thẻ", "Deck")}: <strong>{selected.title}</strong>
          </span>
          <span>
            {cards.length} {t("thẻ", "cards")}
          </span>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="card-editor-grid">
          <form className="form-stack" onSubmit={saveCard}>
            <label>
              {t("Loại thẻ", "Card type")}
              <select
                value={cardForm.cardType ?? "vocabulary"}
                onChange={(e) =>
                  setCardForm({
                    ...cardForm,
                    cardType: e.target.value as NonNullable<
                      CardForm["cardType"]
                    >,
                  })
                }
              >
                <option value="vocabulary">{t("Từ vựng", "Vocabulary")}</option>
                <option value="kanji">Kanji</option>
                <option value="grammar">{t("Ngữ pháp", "Grammar")}</option>
              </select>
            </label>
            {cardForm.cardType === "grammar" && (
              <label>
                {t(
                  "Câu điền khuyết (đặt đáp án trong {{ }})",
                  "Cloze sentence (put the answer inside {{ }})",
                )}
                <input
                  maxLength={2000}
                  placeholder={t(
                    "Ví dụ: 毎日{{勉強}}します。",
                    "Example: 毎日{{勉強}}します。",
                  )}
                  value={cardForm.cloze ?? ""}
                  onChange={(e) =>
                    setCardForm({ ...cardForm, cloze: e.target.value })
                  }
                />
                <small>
                  {t(
                    "Ví dụ: 毎日{{勉強}}します。 Để trống nếu chưa cần luyện điền khuyết.",
                    "Example: 毎日{{勉強}}します。 Leave blank if cloze practice is not needed.",
                  )}
                </small>
              </label>
            )}
            {cardForm.cardType === "grammar" && (
              <label>
                {t(
                  "Ba phương án sai (mỗi dòng một phương án, không bắt buộc)",
                  "Three incorrect choices (one per line, optional)",
                )}
                <textarea
                  rows={3}
                  maxLength={603}
                  value={distractorText}
                  onChange={(event) => setDistractorText(event.target.value)}
                />
                <small>
                  {t(
                    "Thêm ba phương án để luyện trắc nghiệm; để trống để luyện bằng cách nhập đáp án.",
                    "Add three choices for multiple choice; leave blank for typed answers.",
                  )}
                </small>
              </label>
            )}
            <label>
              {t("Từ tiếng Nhật", "Japanese word")}
              <input
                autoFocus
                required
                maxLength={200}
                value={cardForm.japanese}
                onChange={(e) =>
                  setCardForm({ ...cardForm, japanese: e.target.value })
                }
              />
            </label>
            <label>
              {t("Cách đọc", "Reading")}{" "}
              <span className="muted">
                {t("(không bắt buộc)", "(optional)")}
              </span>
              <input
                maxLength={200}
                value={cardForm.reading}
                onChange={(e) =>
                  setCardForm({ ...cardForm, reading: e.target.value })
                }
              />
            </label>
            <label>
              {t("Nghĩa", "Meaning")}
              <input
                required
                maxLength={1000}
                value={cardForm.meaning}
                onChange={(e) =>
                  setCardForm({ ...cardForm, meaning: e.target.value })
                }
              />
            </label>
            <label>
              {t("Ví dụ tiếng Nhật", "Japanese example")}
              <input
                maxLength={2000}
                value={cardForm.example ?? ""}
                onChange={(e) =>
                  setCardForm({ ...cardForm, example: e.target.value })
                }
              />
            </label>
            <label>
              {t("Dịch nghĩa ví dụ", "Example translation")}
              <input
                maxLength={2000}
                value={cardForm.translation ?? ""}
                onChange={(e) =>
                  setCardForm({ ...cardForm, translation: e.target.value })
                }
              />
            </label>
            <label>
              {t("Ghi chú", "Notes")}
              <input
                maxLength={2000}
                value={cardForm.notes ?? ""}
                onChange={(e) =>
                  setCardForm({ ...cardForm, notes: e.target.value })
                }
              />
            </label>
            <label>
              {t(
                "Thẻ (tags), ngăn cách bằng dấu phẩy",
                "Tags, separated by commas",
              )}
              <input
                value={tagText}
                maxLength={819}
                onChange={(event) => setTagText(event.target.value)}
                placeholder={t(
                  "Ví dụ: danh từ, học tập",
                  "For example: noun, study",
                )}
              />
            </label>
            <label>
              {t(
                "Hình ảnh (PNG, JPEG hoặc WebP, tối đa 5 MB)",
                "Image (PNG, JPEG or WebP, up to 5 MB)",
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) =>
                  setImageFile(event.target.files?.[0] ?? null)
                }
              />
            </label>
            {editingCard?.hasImage && selected && (
              <div>
                <img
                  className="card-image-preview"
                  src={`${baseUrl}/api/decks/${selected.id}/cards/${editingCard.id}/image`}
                  alt={t("Hình ảnh của thẻ", "Card image")}
                />
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    if (
                      !window.confirm(
                        t(
                          "Xóa hình ảnh của thẻ này?",
                          "Delete this card's image?",
                        ),
                      )
                    )
                      return;
                    void run(async () => {
                      await request(
                        `/api/decks/${selected.id}/cards/${editingCard.id}/image`,
                        "DELETE",
                      );
                      setEditingCard({ ...editingCard, hasImage: false });
                      setCards((previous) =>
                        previous.map((item) =>
                          item.id === editingCard.id
                            ? { ...item, hasImage: false }
                            : item,
                        ),
                      );
                    });
                  }}
                >
                  {t("Xóa hình ảnh", "Delete image")}
                </button>
              </div>
            )}
            <AudioInput
              file={audioFile}
              onChange={setAudioFile}
              existingUrl={
                editingCard?.hasAudio && selected
                  ? `${baseUrl}/api/decks/${selected.id}/cards/${editingCard.id}/audio`
                  : undefined
              }
              onDeleteExisting={
                editingCard?.hasAudio && selected
                  ? () => {
                      if (
                        !window.confirm(
                          t(
                            "Xóa audio của thẻ này?",
                            "Delete this card's audio?",
                          ),
                        )
                      )
                        return;
                      void run(async () => {
                        await request(
                          `/api/decks/${selected.id}/cards/${editingCard.id}/audio`,
                          "DELETE",
                        );
                        setEditingCard({ ...editingCard, hasAudio: false });
                        setCards((previous) =>
                          previous.map((item) =>
                            item.id === editingCard.id
                              ? { ...item, hasAudio: false }
                              : item,
                          ),
                        );
                      });
                    }
                  : undefined
              }
            />
            <div className="actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => onClose()}
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                className="button secondary"
                disabled={busy}
                value="another"
              >
                {t("Lưu và thêm thẻ mới", "Save and add another")}
              </button>
              <button className="button primary" disabled={busy}>
                {t("Lưu thẻ", "Save card")}
              </button>
            </div>
          </form>
          <aside
            className="card-editor-preview"
            aria-label={t("Xem trước thẻ", "Card preview")}
          >
            <h3>{t("Xem trước thẻ", "Card preview")}</h3>
            <p>{t("Mặt trước", "Front")}</p>
            <div className="preview-face">
              <strong>
                {cardForm.japanese || t("Từ tiếng Nhật", "Japanese word")}
              </strong>
              <span>{cardForm.reading}</span>
            </div>
            <p>{t("Mặt sau", "Back")}</p>
            <div className="preview-face">
              <strong>{cardForm.meaning || t("Nghĩa", "Meaning")}</strong>
              {(imagePreview || (editingCard?.hasImage && selected)) && (
                <img
                  className="card-image-preview"
                  src={
                    imagePreview ||
                    `${baseUrl}/api/decks/${selected.id}/cards/${editingCard!.id}/image`
                  }
                  alt={t("Xem trước hình ảnh", "Image preview")}
                />
              )}
              <span>{cardForm.example}</span>
              <span>{cardForm.translation}</span>
              <span>{cardForm.notes}</span>
              <span>{tagText}</span>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
