import { useLayoutEffect, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Play,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import { Exercise } from "./Exercise.js";
import { WritingPad } from "./WritingPad.js";
import { useLocale } from "../../locale.js";

import { englishModes } from "./studyModes.js";

import { useStudySession, type StudyProps } from "./useStudySession.js";
import { ModePicker } from "./ModePicker.js";
export function GuestStudy(props: StudyProps) {
  const { t } = useLocale();
  const { deck, onRate, onLoadQueue, resumeKey, remoteSession } = props;
  const session = useStudySession(props);
  const {
    mode,
    card,
    finish,
    loadingQueue,
    studyCards,
    finishedRemotely,
    startMode,
    selectedMode,
    index,
    savingReview,
    reveal,
    setReveal,
    error,
    storageError,
    answer,
    setAnswer,
    checked,
    setChecked,
    correct,
    grammarChoices,
    kanjiChoices,
    choices,
    next,
    rateCard,
    pendingRating,
    changeMode,
    audio,
  } = session;
  // The deck list and study view share the window's scroll position on mobile.
  useLayoutEffect(() => {
    if (session.guestProgress) window.scrollTo({ top: 0, behavior: "instant" });
  }, [session.guestProgress, mode]);
  const guestWarning = session.guestWarning && (
    <p role="alert" className="error">
      {session.guestWarning}
    </p>
  );
  const { repeat, finishPractice } = session;
  const [autoplay, auto] = useState(true);
  useEffect(() => {
    if (mode === "listening" && autoplay && card) audio.play(card);
  }, [mode, index, autoplay]);
  useEffect(() => {
    if (!card || !mode) return;
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        savingReview
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,select,[contenteditable]")
      )
        return;
      if (
        e.code === "Space" &&
        !reveal &&
        (mode === "meaning" || mode === "word") &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        setReveal(true);
      }
      if (onRate && (reveal || checked) && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        const choice = (["again", "hard", "good", "easy"] as const)[
          Number(e.key) - 1
        ];
        if (!pendingRating || pendingRating === choice) void rateCard(choice);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (mode && !card && repeat.length && onRate)
    return (
      <Exercise
        deck={deck}
        subset={repeat}
        onComplete={finishPractice}
        mode={mode}
        exam={false}
        reinforce
        onBack={finish}
      />
    );
  if (!mode)
    return (
      <ModePicker
        session={session}
        deck={deck}
        onBack={props.onBack}
        onRate={onRate}
        remoteSession={remoteSession}
        onLink={props.onLink}
        pendingActivation={props.pendingActivation}
      />
    );
  const { japaneseVoice, rate, setRate } = audio;

  if (!card)
    return (
      <section className="reference-study">
        <div className="reference-panel study-finish">
          {guestWarning}
          <CheckCircle2 size={44} />
          <h1>
            {studyCards.length === 0 && !finishedRemotely
              ? t("Chưa có lượt trong kế hoạch", "No reviews in the plan")
              : t("Hoàn thành!", "Complete!")}
          </h1>
          <p>
            {studyCards.length === 0 && !finishedRemotely
              ? t(
                  "Có thể bạn đã đạt mục tiêu, hết lượt thẻ mới hoặc chưa có thẻ đến hạn. Bạn có thể chọn chế độ khác hoặc chủ động ôn thêm.",
                  "You may have reached your goal, used your new-card allowance, or have no cards due. Choose another mode or study more.",
                )
              : finishedRemotely
                ? t(
                    "Bạn đã hoàn thành phiên học.",
                    "You have completed this session.",
                  )
                : t(
                    `Bạn đã ôn ${studyCards.length} thẻ trong bộ ${deck.title}.`,
                    `You studied ${studyCards.length} cards from ${deck.title}.`,
                  )}
          </p>
          <button className="ref-primary" onClick={finish}>
            {t("Quay lại bộ thẻ", "Back to deck")}
          </button>
          {onLoadQueue && (
            <button
              className="ref-outline"
              disabled={loadingQueue}
              onClick={() => void startMode(mode, true)}
            >
              {t(
                "Ôn thêm, kể cả thẻ chưa đến hạn",
                "Study more, including cards not yet due",
              )}
            </button>
          )}
          <button
            className="ref-outline"
            onClick={() => {
              changeMode();
            }}
          >
            {t("Chọn chế độ khác", "Choose another mode")}
          </button>
        </div>
      </section>
    );
  const playAudio = () => audio.play(card);
  const isRecall = mode === "meaning" || mode === "word";
  return (
    <section className="reference-study">
      <button
        className="ref-link"
        disabled={savingReview || Boolean(pendingRating)}
        onClick={() => {
          if (
            !resumeKey &&
            !window.confirm(
              session.guestProgress
                ? t(
                    "Chuyển sang chế độ khác sẽ thay thế phiên này khi bạn bắt đầu học. Tiếp tục?",
                    "Starting another mode will replace this session. Continue?",
                  )
                : t(
                    "Chọn chế độ khác sẽ kết thúc lượt học thử hiện tại. Tiếp tục?",
                    "Choosing another mode will end this practice session. Continue?",
                  ),
            )
          )
            return;
          changeMode(true);
        }}
      >
        <ArrowLeft size={18} /> {t("Chọn chế độ khác", "Choose another mode")}
      </button>
      <div className="study-head">
        <div>
          <h1>{deck.title}</h1>
          <p>
            {selectedMode &&
              t(selectedMode.title, englishModes[selectedMode.id].title)}
          </p>
        </div>
        <button
          className="ref-outline"
          onClick={finish}
          aria-label={t("Thoát", "Exit")}
          disabled={savingReview}
        >
          <X size={18} />
        </button>
      </div>
      {guestWarning}
      {!onRate && !session.guestProgress && (
        <p className="practice-notice">
          {t(
            "Đang học thử: tiến độ và lịch ôn không được lưu.",
            "Practice mode: progress and review schedules are not saved.",
          )}
        </p>
      )}
      <div className="study-workspace">
        <div className="study-workspace-main">
          <div className="study-progress">
            <span>
              {session.offset + index + 1} /{" "}
              {session.offset + studyCards.length}
            </span>
            <div>
              <i
                style={{
                  width: `${((session.offset + index + 1) / (session.offset + studyCards.length)) * 100}%`,
                }}
              />
            </div>
          </div>
          <div
            className={`reference-panel guest-study-card${isRecall ? " recall-study-card" : ""}`}
          >
            <div
              className={
                isRecall
                  ? `flip-card-inner${reveal ? " is-flipped" : ""}`
                  : undefined
              }
            >
              <div
                className={isRecall ? "flip-card-front" : undefined}
                inert={isRecall && reveal ? true : undefined}
                onClick={(event) => {
                  if (
                    isRecall &&
                    event.target instanceof HTMLElement &&
                    !event.target.closest("button, a, input, select, textarea")
                  )
                    setReveal(true);
                }}
              >
                {mode === "listening" ? (
                  <>
                    <h2>
                      {t(
                        "Nghe và chọn nghĩa đúng",
                        "Listen and choose the correct meaning",
                      )}
                    </h2>
                    <button
                      className="audio-play"
                      aria-label={t("Phát âm", "Play pronunciation")}
                      onClick={playAudio}
                    >
                      <Play size={32} fill="currentColor" />
                    </button>
                    <div className="study-tools">
                      <label>
                        <input
                          type="checkbox"
                          checked={autoplay}
                          onChange={(e) => auto(e.target.checked)}
                        />
                        {t("Tự động phát", "Autoplay")}
                      </label>
                      <button className="ref-outline" onClick={playAudio}>
                        <RotateCcw size={16} /> {t("Nghe lại", "Play again")}
                      </button>
                      <label>
                        {t("Tốc độ", "Speed")}{" "}
                        <select
                          value={rate}
                          onChange={(e) => setRate(Number(e.target.value))}
                        >
                          <option value={0.75}>0.75×</option>
                          <option value={1}>1×</option>
                          <option value={1.25}>1.25×</option>
                        </select>
                      </label>
                    </div>
                    {error && (
                      <p role="alert" className="error">
                        {error}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="mode-caption">
                      {mode === "grammar"
                        ? t("Điền vào chỗ trống", "Fill in the blank")
                        : mode === "kanji"
                          ? t("Nhập cách đọc kanji", "Enter the kanji reading")
                          : mode === "word" || mode === "typing"
                            ? t("Nghĩa", "Meaning")
                            : t("Từ tiếng Nhật", "Japanese word")}
                    </p>
                    {isRecall ? (
                      <button
                        type="button"
                        className="guest-prompt flip-prompt"
                        onClick={() => setReveal(true)}
                        aria-label={`${mode === "word" ? card.meaning : card.japanese} · ${t("Lật thẻ", "Flip card")}`}
                      >
                        {mode === "word" ? card.meaning : card.japanese}
                      </button>
                    ) : (
                      <div className="guest-prompt">
                        {mode === "grammar"
                          ? card.cloze?.replace(/\{\{[^{}]+\}\}/, "＿＿＿")
                          : mode === "typing"
                            ? card.meaning
                            : card.japanese}
                      </div>
                    )}
                    {mode === "meaning" && (japaneseVoice || card.audioUrl) && (
                      <button className="ref-outline" onClick={playAudio}>
                        <Volume2 size={18} />{" "}
                        {t("Phát âm", "Play pronunciation")}
                      </button>
                    )}
                    {error && (
                      <p role="alert" className="error">
                        {error}
                      </p>
                    )}
                  </>
                )}
                {mode === "kanji" && (
                  <WritingPad
                    key={card.id ?? index}
                    character={card.japanese}
                  />
                )}
                {(mode === "meaning" || mode === "word") && !reveal && (
                  <button
                    className="ref-primary full"
                    onClick={() => setReveal(true)}
                  >
                    {t("Hiện đáp án", "Show answer")}
                  </button>
                )}
                {(mode === "typing" ||
                  mode === "kanji" ||
                  (mode === "grammar" && !grammarChoices.length)) &&
                  !checked && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        setChecked(true);
                      }}
                    >
                      {mode === "kanji" && kanjiChoices.length > 0 && (
                        <fieldset className="choice-grid">
                          <legend>
                            {t("Chọn cách đọc", "Choose the reading")}
                          </legend>
                          {kanjiChoices.map((choice) => (
                            <label className="choice" key={choice}>
                              <input
                                type="radio"
                                name="kanji-answer"
                                checked={answer === choice}
                                onChange={() => setAnswer(choice)}
                              />
                              {choice}
                            </label>
                          ))}
                        </fieldset>
                      )}
                      <label className="guest-field">
                        {mode === "grammar"
                          ? t("Đáp án", "Answer")
                          : mode === "kanji"
                            ? t("Cách đọc", "Reading")
                            : t(
                                "Nhập từ hoặc cách đọc",
                                "Enter the word or reading",
                              )}
                        <input
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          required
                        />
                      </label>
                      <button className="ref-primary full">
                        {t("Kiểm tra", "Check")}
                      </button>
                    </form>
                  )}
                {(mode === "multiple" ||
                  mode === "listening" ||
                  (mode === "grammar" && grammarChoices.length > 0)) &&
                  !checked && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        setChecked(true);
                      }}
                    >
                      <fieldset className="choice-grid">
                        <legend>
                          {mode === "grammar"
                            ? t("Chọn đáp án đúng", "Choose the correct answer")
                            : t(
                                "Chọn nghĩa đúng",
                                "Choose the correct meaning",
                              )}
                        </legend>
                        {(mode === "grammar" ? grammarChoices : choices).map(
                          (choice) => (
                            <label className="choice" key={choice}>
                              <input
                                type="radio"
                                name="answer"
                                value={choice}
                                required
                                checked={answer === choice}
                                onChange={(event) =>
                                  setAnswer(event.target.value)
                                }
                              />
                              {choice}
                            </label>
                          ),
                        )}
                      </fieldset>
                      <button className="ref-primary full">
                        {mode === "grammar"
                          ? t("Kiểm tra", "Check")
                          : t("Xác nhận", "Confirm")}
                      </button>
                    </form>
                  )}
              </div>
              <div className={isRecall ? "flip-card-back" : undefined}>
                {(reveal || checked) && (
                  <div className="answer-panel">
                    {isRecall && !onRate && (
                      <p className="recall-answer-label">
                        {t("Đáp án", "Answer")}
                      </p>
                    )}
                    {checked && (
                      <strong>
                        {correct
                          ? t("Chính xác!", "Correct!")
                          : t("Chưa đúng", "Not quite")}
                      </strong>
                    )}
                    <div className="j-answer">
                      <b lang="ja">
                        {card.japanese}
                        {(japaneseVoice || card.audioUrl) && (
                          <button
                            type="button"
                            aria-label={t("Nghe phát âm", "Play audio")}
                            onClick={playAudio}
                          >
                            <Volume2 size={18} />
                          </button>
                        )}
                      </b>
                      {card.reading && <span lang="ja">{card.reading}</span>}
                    </div>
                    <h2>{card.meaning}</h2>
                    {card.imageUrl && (
                      <img
                        className="card-image-preview"
                        src={card.imageUrl}
                        alt={t("Minh họa cho thẻ", "Card illustration")}
                      />
                    )}
                    {Boolean(card.tags?.length) && (
                      <p>{card.tags?.join(" · ")}</p>
                    )}
                    {mode === "grammar" && (
                      <p>{card.cloze?.replace(/\{\{([^{}]+)\}\}/, "$1")}</p>
                    )}
                    {(card.example || card.translation) && (
                      <div className="j-example">
                        {card.example && <p lang="ja">{card.example}</p>}
                        {card.translation && <p>{card.translation}</p>}
                      </div>
                    )}
                    {card.notes && (
                      <p>
                        <strong>{t("Ghi chú: ", "Notes: ")}</strong>
                        {card.notes}
                      </p>
                    )}
                    {storageError && !session.guestProgress && (
                      <p role="alert" className="error">
                        {remoteSession
                          ? t(
                              "Không thể lưu bản dự phòng trên trình duyệt; phiên được đồng bộ với tài khoản.",
                              "A browser backup could not be saved; the session is synced to your account.",
                            )
                          : t(
                              "Trình duyệt không thể lưu phiên để tiếp tục sau.",
                              "The browser could not save the session for later.",
                            )}
                      </p>
                    )}
                    {!onRate && (
                      <button
                        className="ref-primary full"
                        disabled={savingReview}
                        onClick={() => void next()}
                      >
                        {t("Thẻ tiếp theo", "Next card")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          {onRate && (reveal || checked) && (
            <div
              className="review-ratings"
              aria-label={t("Đánh giá mức độ ghi nhớ", "Rate your recall")}
            >
              <p>{t("Đánh giá mức độ ghi nhớ", "Rate your recall")}</p>
              {pendingRating && (
                <p>
                  {t(
                    "Hãy chọn lại mức đã gửi:",
                    "Choose the same rating again:",
                  )}{" "}
                  {
                    (
                      {
                        again: t("Học lại", "Again"),
                        hard: t("Khó", "Hard"),
                        good: t("Tốt", "Good"),
                        easy: t("Dễ", "Easy"),
                      } as const
                    )[pendingRating]
                  }
                  .
                </p>
              )}
              {(
                [
                  ["again", t("Học lại", "Again")],
                  ["hard", t("Khó", "Hard")],
                  ["good", t("Tốt", "Good")],
                  ["easy", t("Dễ", "Easy")],
                ] as const
              ).map(([rating, label], i) => (
                <button
                  type="button"
                  className={`ref-outline rating-${rating}`}
                  key={rating}
                  disabled={
                    savingReview ||
                    Boolean(pendingRating && pendingRating !== rating)
                  }
                  onClick={() => void rateCard(rating)}
                >
                  <kbd aria-hidden="true">{i + 1}</kbd> {label}
                </button>
              ))}
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
