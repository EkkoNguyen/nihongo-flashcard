import { useState, useEffect } from "react";
import { X, Volume2 } from "lucide-react";
import type { BaseDeck, StudyMode } from "@nihongo/shared";
import { useLocale } from "../../locale.js";
import { useStudyAudio } from "./useStudyAudio.js";
import { buildStudyQuestion } from "./studyQuestion.js";
import { modes, englishModes } from "./studyModes.js";

type Card = BaseDeck["cards"][number];
type Attempt = { card: Card; errors: number; correct: boolean };
export function Exercise({
  deck,
  mode,
  exam,
  onBack,
  reverse = false,
  subset,
  onComplete,
  reinforce = false,
}: {
  deck: BaseDeck;
  mode: StudyMode;
  exam: boolean;
  onBack: () => void;
  reinforce?: boolean;
  subset?: Card[];
  onComplete?: () => void;
  reverse?: boolean;
}) {
  const { t } = useLocale();
  const [error, setError] = useState("");
  const audio = useStudyAudio(setError);
  const [autoplay, setAutoplay] = useState(true);
  const [queue, setQueue] = useState(() =>
    (subset ?? deck.cards).filter((c) =>
      mode === "grammar"
        ? c.cardType === "grammar" && /\{\{[^{}]+\}\}/.test(c.cloze ?? "")
        : mode === "kanji"
          ? c.cardType === "kanji" && c.reading
          : true,
    ),
  );
  const [total] = useState(queue.length);
  const [attempts, record] = useState<Attempt[]>([]);
  const [seed] = useState(() => crypto.getRandomValues(new Uint32Array(1))[0]);
  const [answer, write] = useState("");
  const [revealed, show] = useState(false);
  const card = queue[0];
  const { choices, correct, grammarChoices } = buildStudyQuestion(
    deck,
    card,
    attempts.length,
    mode,
    seed,
    answer,
    reverse,
  );
  const recall = mode === "meaning" || mode === "word";
  const previous = attempts.find((a) => a.card === card);
  const question =
    reverse || mode === "typing" || mode === "word"
      ? card?.meaning
      : mode === "grammar"
        ? card?.cloze?.replace(/\{\{[^{}]+\}\}/, "＿＿＿")
        : card?.japanese;
  const options =
    mode === "grammar"
      ? grammarChoices
      : mode === "multiple" || mode === "listening"
        ? choices
        : [];
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onBack();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onBack]);
  const [step, advance] = useState(0);
  useEffect(() => {
    if (card && mode === "listening" && autoplay) audio.play(card);
  }, [step, autoplay, audio.japaneseVoice]);
  function next(passed: boolean) {
    const errors = (previous?.errors ?? 0) + Number(!passed);
    record((old) => [
      ...old.filter((a) => a.card !== card),
      { card, errors, correct: passed },
    ]);
    const rest = queue.slice(1);
    if (!passed && !exam)
      rest.splice(
        Math.min(
          rest.length,
          Math.max(1, Math.ceil(Math.sqrt(rest.length) / errors)),
        ),
        0,
        card,
      );
    if (!rest.length && onComplete) {
      audio.stop();
      onComplete();
      return;
    }
    setQueue(rest);
    advance((v) => v + 1);
    show(false);
    write("");
    setError("");
    audio.stop();
  }
  const hint =
    mode === "meaning"
      ? (previous?.errors ?? 0) -
        Math.max(1, Math.ceil(Math.log2(total + 1) / 2)) +
        1
      : 0;
  const title = exam
    ? t("Kiểm tra", "Quiz")
    : reinforce
      ? t("Củng cố", "Reinforcement")
      : t("Luyện tự do", "Free practice");
  return (
    <section className="j-exercise">
      <header className="j-title">
        <h1>{title}</h1>
        <button
          className="j-icon"
          onClick={onBack}
          aria-label={t("Thoát", "Exit")}
        >
          <X size={20} />
        </button>
      </header>
      <p>
        {deck.title} ·{" "}
        {t(modes.find((m) => m.id === mode)!.title, englishModes[mode].title)}
      </p>
      {card ? (
        <>
          <progress max={total} value={total - queue.length} />
          <div className="j-box">
            {mode === "listening" ? (
              <>
                <button className="j-outline" onClick={() => audio.play(card)}>
                  <Volume2 />
                  {t("Nghe lại", "Replay")}
                </button>
                <label>
                  <input
                    type="checkbox"
                    checked={autoplay}
                    onChange={(e) => setAutoplay(e.target.checked)}
                  />
                  {t("Tự động phát", "Autoplay")}
                </label>
              </>
            ) : (
              <h2>{question}</h2>
            )}
            {error && <p role="alert">{error}</p>}
            {hint > 0 && !revealed && (
              <div className="j-note">
                <button className="j-link" onClick={() => audio.play(card)}>
                  <Volume2 size={18} />
                  {t("Nghe", "Listen")}
                </button>
                {hint >= 2 && <p>{card.reading}</p>}
                {hint >= 3 && <p>{card.example}</p>}
              </div>
            )}
            {revealed ? (
              <>
                {!recall && (
                  <b>
                    {correct
                      ? t("Chính xác!", "Correct!")
                      : t("Chưa đúng", "Not quite")}
                  </b>
                )}
                <h2>{card.japanese}</h2>
                <p>{card.reading}</p>
                <strong>{card.meaning}</strong>
                <p>{card.example}</p>
                <p>{card.translation}</p>
                {recall ? (
                  <div className="j-flex">
                    <button className="j-outline" onClick={() => next(false)}>
                      {t("Học lại", "Again")}
                    </button>
                    <button className="j-primary" onClick={() => next(true)}>
                      {t("Đã nhớ", "Remembered")}
                    </button>
                  </div>
                ) : (
                  <button className="j-primary" onClick={() => next(correct)}>
                    {t("Tiếp tục", "Continue")}
                  </button>
                )}
              </>
            ) : recall ? (
              <button className="j-primary" onClick={() => show(true)}>
                {t("Hiện đáp án", "Show answer")}
              </button>
            ) : (
              <form
                key={step}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (exam) next(correct);
                  else show(true);
                }}
              >
                {options.length ? (
                  <div className="j-options">
                    {options.map((choice, i) => (
                      <label key={i}>
                        <input
                          type="radio"
                          name="choice"
                          value={choice}
                          checked={choice === answer}
                          onChange={() => write(choice)}
                        />
                        {choice}
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    aria-label={t("Đáp án", "Answer")}
                    value={answer}
                    onChange={(e) => write(e.target.value)}
                  />
                )}
                <button className="j-primary" disabled={!answer.trim()}>
                  {t("Xác nhận", "Confirm")}
                </button>
              </form>
            )}
          </div>
        </>
      ) : (
        <div className="j-box">
          <h2>
            {!total
              ? t("Không có thẻ phù hợp", "No compatible cards")
              : exam
                ? t("Kết quả", "Score") +
                  " · " +
                  attempts.filter((i) => i.correct).length +
                  "/" +
                  total
                : t("Đã hoàn thành luyện tập", "Practice complete")}
          </h2>
          {attempts.map(({ card: c, errors }, i) => (
            <div className="j-result" key={i}>
              <b>{c.japanese}</b>
              <span>{c.meaning}</span>
              {errors > 0 && (
                <strong>
                  {t("Sai " + errors + " lần", errors + " incorrect")}
                </strong>
              )}
            </div>
          ))}
          <button className="j-primary" onClick={onBack}>
            {t("Hoàn tất", "Finish")}
          </button>
        </div>
      )}
    </section>
  );
}
