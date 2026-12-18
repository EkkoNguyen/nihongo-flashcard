import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useLocale } from "../../locale.js";

export function StudyCopyPrompt({
  onSaveAndStudy,
  onPractice,
  onLibrary,
  onClose,
}: {
  onSaveAndStudy: () => void;
  onPractice: () => void;
  onLibrary: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButton.current?.focus();
    return () => previous?.focus();
  }, []);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal login-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="study-copy-title"
        aria-describedby="study-copy-description"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          if (event.key === "Tab") {
            const buttons = [
              ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                "button:not(:disabled)",
              ),
            ];
            if (event.shiftKey && document.activeElement === buttons[0]) {
              event.preventDefault();
              buttons.at(-1)?.focus();
            } else if (
              !event.shiftKey &&
              document.activeElement === buttons.at(-1)
            ) {
              event.preventDefault();
              buttons[0]?.focus();
            }
          }
        }}
      >
        <button
          className="guest-close"
          ref={closeButton}
          type="button"
          onClick={onClose}
          aria-label={t("Đóng", "Close")}
        >
          <X />
        </button>
        <h2 id="study-copy-title">
          {t("Lưu tiến độ học", "Save your study progress")}
        </h2>
        <p id="study-copy-description">
          {t(
            "Tạo một bản sao riêng để lưu tiến độ, lịch ôn và tiếp tục phiên học. Bản gốc sẽ không thay đổi.",
            "Create a personal copy to save your progress, review schedule and session. The original stays unchanged.",
          )}
        </p>
        <button
          type="button"
          className="ref-primary full"
          onClick={onSaveAndStudy}
        >
          {t("Tạo bản sao và học", "Create a copy and study")}
        </button>
        <button type="button" className="ref-outline full" onClick={onLibrary}>
          {t("Mở thư viện của tôi", "Open my library")}
        </button>
        <button
          type="button"
          className="ref-outline action-practice full"
          onClick={onPractice}
        >
          {t("Học thử không lưu tiến độ", "Practice without saving progress")}
        </button>
      </section>
    </div>
  );
}
