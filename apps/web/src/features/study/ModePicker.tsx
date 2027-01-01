import { ArrowLeft, BookOpen, RotateCcw, Target } from "lucide-react";
import { useLocale } from "../../locale.js";

import { englishModes, modes, ModeGlyph } from "./studyModes.js";

import type { StudyProps, StudySession } from "./useStudySession.js";
export function ModePicker({
  onLink,
  pendingActivation,
  session,
  deck,
  onBack,
  onRate,
  remoteSession,
}: Pick<
  StudyProps,
  | "deck"
  | "onBack"
  | "onRate"
  | "remoteSession"
  | "onLink"
  | "pendingActivation"
> & {
  session: StudySession;
}) {
  const { t } = useLocale();
  const {
    guestProgress,
    replacementConfirmed,
    sessionNotice,
    loadingSession,
    sessionLoadError,
    fetchSession,
    savedSession,
    resumeSession,
    storageError,
    error,
    loadingQueue,
    distinctMeanings,
    audioAvailable,
    startMode,
    unavailable,
  } = session;
  const savedMode = modes.find((item) => item.id === savedSession?.mode);
  return (
    <section className="reference-study">
      <button className="ref-link" onClick={onBack}>
        <ArrowLeft size={18} /> {t("Quay lại bộ thẻ", "Back to deck")}
      </button>
      <h1>{t("Học với bộ thẻ", "Study deck")}</h1>
      <p>
        {deck.title} · {deck.cards.length} {t("thẻ", "cards")}
      </p>
      {guestProgress && !storageError && !loadingSession && !savedSession && (
        <p className="practice-notice">
          {t(
            "Bạn có thể học tiếp trên trình duyệt này mà không cần đăng nhập.",
            "You can resume in this browser without signing in.",
          )}
        </p>
      )}
      {!onRate && !guestProgress && (
        <p className="practice-notice">
          {t(
            "Bạn đang học thử; tiến độ và lịch ôn không được lưu. Lưu bộ thẻ vào thư viện để theo dõi tiến độ.",
            "You are practicing without saving progress or review schedules. Save the deck to your library to track progress.",
          )}
        </p>
      )}
      <div className="mode-selection-layout">
        <div className="reference-panel mode-picker">
          <h2>{t("Chọn chế độ học", "Choose a study mode")}</h2>
          <p>
            {t(
              "Chọn cách học phù hợp với bạn.",
              "Choose how you want to study.",
            )}
          </p>
          {sessionNotice && <p role="status">{sessionNotice}</p>}
          {loadingSession && (
            <p role="status">
              {t("Đang kiểm tra phiên học…", "Checking your study session…")}
            </p>
          )}
          {sessionLoadError && (
            <p role="alert" className="error">
              {t(
                "Không thể tải phiên học.",
                "Could not load the study session.",
              )}{" "}
              <button
                type="button"
                className="ref-link"
                onClick={() => void fetchSession()}
              >
                {t("Thử lại", "Try again")}
              </button>
            </p>
          )}
          {savedSession && (
            <div className="resume-session-notice">
              <div className="resume-session-copy">
                <span className="resume-session-icon" aria-hidden="true">
                  <RotateCcw size={20} />
                </span>
                <div>
                  <strong>
                    {guestProgress && savedMode
                      ? t(savedMode.title, englishModes[savedMode.id].title)
                      : t("Phiên học chưa hoàn tất", "Unfinished session")}
                  </strong>
                  <p>
                    {guestProgress
                      ? t(
                          `Còn ${savedSession.remaining.length} thẻ`,
                          `${savedSession.remaining.length} cards left`,
                        )
                      : t(
                          `Còn ${savedSession.remaining.length} thẻ chưa hoàn tất.`,
                          `${savedSession.remaining.length} cards remaining.`,
                        )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="ref-primary"
                onClick={resumeSession}
                disabled={loadingSession || loadingQueue || sessionLoadError}
              >
                {t("Tiếp tục phiên học", "Resume session")}
              </button>
            </div>
          )}
          {onLink && savedSession && !storageError && (
            <button className="ref-link" onClick={onLink}>
              {pendingActivation
                ? t("Nhập mã kích hoạt", "Enter activation code")
                : t("Liên kết email", "Link email")}
            </button>
          )}
          {storageError && (
            <p role="alert" className="error">
              {session.guestWarning ??
                (remoteSession
                  ? t(
                      "Không thể lưu bản dự phòng trên trình duyệt; phiên được đồng bộ với tài khoản.",
                      "A browser backup could not be saved; the session is synced to your account.",
                    )
                  : t(
                      "Trình duyệt không thể lưu phiên để tiếp tục sau.",
                      "The browser could not save the session for later.",
                    ))}
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {modes.map((item) => (
            <button
              key={item.id}
              className="mode-row"
              disabled={
                loadingSession ||
                sessionLoadError ||
                loadingQueue ||
                unavailable(item.id)
              }
              onClick={() => {
                if (
                  savedSession &&
                  !replacementConfirmed &&
                  !window.confirm(
                    t(
                      "Bắt đầu chế độ mới sẽ thay thế phiên học chưa hoàn tất. Các lượt đã lưu vẫn được giữ. Tiếp tục?",
                      "Starting a new mode replaces your unfinished session. Saved reviews are kept. Continue?",
                    ),
                  )
                )
                  return;
                void startMode(item.id);
              }}
            >
              <span className={`mode-icon mode-icon-${item.id}`}>
                <ModeGlyph mode={item.id} />
              </span>
              <span>
                <strong>{t(item.title, englishModes[item.id].title)}</strong>
                <small>
                  {t(item.description, englishModes[item.id].description)}
                  {deck.cards.length === 0
                    ? t(" Bộ thẻ chưa có thẻ nào.", " This deck has no cards.")
                    : ""}
                  {item.id === "kanji" &&
                  !deck.cards.some(
                    (card) => card.cardType === "kanji" && card.reading,
                  )
                    ? t(
                        " Cần thẻ kanji có cách đọc.",
                        " Requires a kanji card with a reading.",
                      )
                    : ""}
                  {item.id === "grammar" &&
                  !deck.cards.some(
                    (card) =>
                      card.cardType === "grammar" &&
                      /\{\{[^{}]+\}\}/.test(card.cloze ?? ""),
                  )
                    ? t(
                        " Cần thẻ ngữ pháp có câu điền khuyết.",
                        " Requires a grammar card with a cloze sentence.",
                      )
                    : ""}
                  {(item.id === "listening" || item.id === "multiple") &&
                  distinctMeanings.length < 4
                    ? t(
                        " Cần ít nhất 4 nghĩa khác nhau.",
                        " Requires at least 4 distinct meanings.",
                      )
                    : ""}
                  {item.id === "listening" &&
                  !audioAvailable &&
                  deck.cards.length > 0
                    ? t(
                        " Cần audio hoặc giọng đọc tiếng Nhật trên thiết bị.",
                        " Requires audio or a Japanese voice on this device.",
                      )
                    : ""}
                </small>
              </span>
              <span>›</span>
            </button>
          ))}
        </div>
        <aside
          className="mode-selection-guide"
          aria-label={t("Thông tin bộ thẻ", "Deck information")}
        >
          <div className="reference-panel mode-deck-summary">
            <div className="mode-deck-summary-heading">
              <span className="mode-deck-summary-icon">
                <BookOpen size={23} aria-hidden="true" />
              </span>
              <div>
                <p>{t("BỘ THẺ ĐANG HỌC", "YOUR SELECTED DECK")}</p>
                <h2>{deck.title}</h2>
                <span>
                  {deck.cards.length} {t("thẻ trong bộ", "cards in this deck")}
                </span>
              </div>
            </div>
            <img src="/images/design/study-art.webp" alt="" />
          </div>
          <div className="mode-selection-tips">
            <span className="mode-selection-tips-icon">
              <Target size={20} aria-hidden="true" />
            </span>
            <div>
              <h2>{t("Chọn cách học của bạn", "Choose how you learn")}</h2>
              <p>
                {t(
                  "Mỗi phiên chỉ học các thẻ phù hợp trong bộ này. Bạn có thể đổi chế độ sau khi bắt đầu.",
                  "Each session uses eligible cards from this deck. You can change modes after starting.",
                )}
              </p>
              {onRate && (
                <p>
                  {t(
                    "Các lượt đánh giá đã lưu giúp lên lịch ôn tiếp theo.",
                    "Saved ratings help schedule your next reviews.",
                  )}
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
