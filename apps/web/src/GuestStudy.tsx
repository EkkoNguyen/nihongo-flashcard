import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Headphones,
  Keyboard,
  ListChecks,
  Play,
  RotateCcw,
  Tag,
  Target,
  Volume2,
  X,
} from "lucide-react";
import type { BaseDeck } from "@nihongo/shared";
import { WritingPad } from "./WritingPad.js";
import { useLocale } from "./locale.js";
import { createRandomId } from "./randomId.js";
import {
  readStudyResume,
  writeStudyResume,
  type StudyResume,
  type RemoteStudySession,
} from "./studyResume.js";

export type Mode =
  | "meaning"
  | "word"
  | "typing"
  | "multiple"
  | "listening"
  | "kanji"
  | "grammar";
type Rating = "again" | "hard" | "good" | "easy";
const modes: { id: Mode; title: string; description: string }[] = [
  {
    id: "kanji",
    title: "Luyện kanji",
    description: "Nhìn chữ Hán và nhập cách đọc.",
  },
  {
    id: "grammar",
    title: "Luyện ngữ pháp",
    description: "Điền từ còn thiếu trong câu.",
  },
  {
    id: "meaning",
    title: "Nhớ nghĩa",
    description: "Nhìn từ tiếng Nhật và nhớ nghĩa.",
  },
  {
    id: "word",
    title: "Nhớ từ",
    description: "Nhìn nghĩa và nhớ từ tiếng Nhật.",
  },
  {
    id: "listening",
    title: "Nghe",
    description: "Nghe cách đọc và chọn nghĩa đúng.",
  },
  {
    id: "typing",
    title: "Gõ đáp án",
    description: "Nhập từ hoặc cách đọc tiếng Nhật.",
  },
  {
    id: "multiple",
    title: "Trắc nghiệm",
    description: "Chọn nghĩa đúng từ nhiều lựa chọn.",
  },
];
const modeOrder: Mode[] = [
  "word",
  "meaning",
  "listening",
  "typing",
  "multiple",
  "kanji",
  "grammar",
];
modes.sort((a, b) => modeOrder.indexOf(a.id) - modeOrder.indexOf(b.id));
export function ModeGlyph({ mode }: { mode: Mode }) {
  if (mode === "word") return <BookOpen />;
  if (mode === "meaning") return <Tag />;
  if (mode === "listening") return <Headphones />;
  if (mode === "typing") return <Keyboard />;
  if (mode === "multiple") return <ListChecks />;
  if (mode === "grammar") return <Target />;
  return <span aria-hidden="true">漢</span>;
}
const englishModes: Record<Mode, { title: string; description: string }> = {
  kanji: {
    title: "Kanji practice",
    description: "Look at the kanji and enter its reading.",
  },
  grammar: {
    title: "Grammar practice",
    description: "Fill in the missing word.",
  },
  meaning: {
    title: "Recall meaning",
    description: "Look at the Japanese word and recall its meaning.",
  },
  word: {
    title: "Recall word",
    description: "Look at the meaning and recall the Japanese word.",
  },
  listening: {
    title: "Listening",
    description: "Listen to the reading and choose the meaning.",
  },
  typing: {
    title: "Type answer",
    description: "Type the Japanese word or reading.",
  },
  multiple: {
    title: "Multiple choice",
    description: "Choose the correct meaning from several options.",
  },
};

export function GuestStudy({
  deck,
  onBack,
  onRate,
  onLoadQueue,
  resumeKey,
  remoteSession,
  initialMode,
}: {
  deck: BaseDeck;
  onBack: () => void;
  onRate?: (
    cardId: string,
    mode: Mode,
    rating: Rating,
    eventId: string,
    durationMs?: number,
  ) => Promise<void>;
  onLoadQueue?: (mode: Mode, extra?: boolean) => Promise<string[]>;
  resumeKey?: string;
  initialMode?: Mode;
  remoteSession?: {
    load: () => Promise<RemoteStudySession | null>;
    start: (mode: Mode, cards: string[]) => Promise<RemoteStudySession>;
    pending: (value: {
      sessionId: string;
      cardId: string;
      eventId: string;
      rating: Rating;
      durationMs?: number;
    }) => Promise<void>;
  };
}) {
  const { t } = useLocale();
  const [mode, setMode] = useState<Mode | null>(null);
  const [choiceSeed] = useState(
    () => crypto.getRandomValues(new Uint32Array(1))[0],
  );
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const [rate, setRate] = useState(1);
  const [japaneseVoice, setJapaneseVoice] =
    useState<SpeechSynthesisVoice | null>(null);
  const [listeningCards, setListeningCards] = useState<BaseDeck["cards"]>([]);
  const [queuedCards, setQueuedCards] = useState<BaseDeck["cards"]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const audioPlayer = useRef<HTMLAudioElement | null>(null);
  const pendingReview = useRef<{
    id: string;
    rating: Rating;
    durationMs?: number;
  } | null>(null);
  const elapsed = useRef(0);
  const started = useRef<number | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [finishedRemotely, setFinishedRemotely] = useState(false);
  const [savedSession, setSavedSession] = useState<StudyResume | null>(() =>
    resumeKey ? readStudyResume(resumeKey) : null,
  );
  const [storageError, setStorageError] = useState(false);
  const remote = useRef(remoteSession);
  const currentRemote = useRef<RemoteStudySession | null>(null);
  const [loadingSession, setLoadingSession] = useState(Boolean(remoteSession));
  const [sessionLoadError, setSessionLoadError] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const sessionLoadVersion = useRef(0);
  const saveSession = (value: StudyResume | null) => {
    if (!resumeKey) return;
    setSavedSession(value);
    if (writeStudyResume(resumeKey, value)) {
      setStorageError(false);
    } else setStorageError(true);
  };
  const fetchSession = async () => {
    if (!remote.current) return;
    const version = ++sessionLoadVersion.current;
    setLoadingSession(true);
    setSessionLoadError(false);
    try {
      const result = await remote.current.load();
      if (sessionLoadVersion.current !== version) return;
      currentRemote.current = result;
      if (result) {
        saveSession({
          mode: result.mode,
          remaining: result.remaining.map((entry) => entry.cardId),
          ...(result.pending
            ? {
                pending: {
                  id: result.pending.eventId,
                  rating: result.pending.rating,
                  durationMs: result.pending.durationMs,
                },
              }
            : {}),
        });
      } else {
        if (savedSession)
          setSessionNotice(
            t(
              "Phiên trước không còn thẻ chưa hoàn tất. Hãy kiểm tra thống kê trước khi bắt đầu phiên mới.",
              "The previous session has no remaining cards. Check your statistics before starting another session.",
            ),
          );
        saveSession(null);
      }
    } catch {
      if (sessionLoadVersion.current === version) setSessionLoadError(true);
    } finally {
      if (sessionLoadVersion.current === version) setLoadingSession(false);
    }
  };
  useEffect(() => {
    void fetchSession();
    return () => {
      sessionLoadVersion.current += 1;
    };
  }, []);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const updateVoices = () =>
      setJapaneseVoice(
        synth
          .getVoices()
          .find((voice) => voice.lang.toLowerCase().startsWith("ja")) ?? null,
      );
    updateVoices();
    synth.addEventListener("voiceschanged", updateVoices);
    return () => synth.removeEventListener("voiceschanged", updateVoices);
  }, []);
  useEffect(
    () => () => {
      audioPlayer.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    [],
  );
  const selectedMode = modes.find((item) => item.id === mode);
  const speechAvailable =
    typeof window !== "undefined" && "speechSynthesis" in window;
  const audioAvailable =
    Boolean(japaneseVoice) || deck.cards.some((item) => item.audioUrl);
  const studyCards = onLoadQueue
    ? queuedCards
    : mode === "listening"
      ? listeningCards
      : deck.cards;
  const card = studyCards[index];
  useEffect(() => {
    elapsed.current = 0;
    started.current =
      mode && card && !document.hidden ? performance.now() : null;
    const visibility = () => {
      if (document.hidden && started.current !== null) {
        elapsed.current += performance.now() - started.current;
        started.current = null;
      } else if (!document.hidden && mode && card && started.current === null)
        started.current = performance.now();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      started.current = null;
    };
  }, [mode, index, card?.id]);
  const distinctMeanings = [...new Set(deck.cards.map((item) => item.meaning))];
  const choicePosition =
    [...`${card?.id ?? card?.japanese ?? ""}:${index}:${mode}`].reduce(
      (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619),
      choiceSeed,
    ) >>> 0;
  const choices = card
    ? distinctMeanings.filter((meaning) => meaning !== card.meaning).slice(0, 3)
    : [];
  if (card) choices.splice(choicePosition % 4, 0, card.meaning);

  const playAudio = () => {
    if (!card) return;
    if (card.audioUrl) {
      audioPlayer.current?.pause();
      const player = new Audio(card.audioUrl);
      player.crossOrigin = "use-credentials";
      player.playbackRate = rate;
      audioPlayer.current = player;
      setError("");
      void player
        .play()
        .catch(() =>
          setError(
            t(
              "Không thể phát âm thanh. Hãy thử lại.",
              "Could not play audio. Please try again.",
            ),
          ),
        );
      return;
    }
    if (!speechAvailable) return;
    if (!japaneseVoice) {
      setError(
        t(
          "Thiết bị chưa có giọng đọc tiếng Nhật.",
          "This device has no Japanese voice available.",
        ),
      );
      return;
    }
    setError("");
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(card.japanese);
    speech.voice = japaneseVoice;
    speech.lang = "ja-JP";
    speech.rate = rate;
    window.speechSynthesis.speak(speech);
  };
  const next = () => {
    audioPlayer.current?.pause();
    if (speechAvailable) window.speechSynthesis.cancel();
    setIndex((value) => value + 1);
    setReveal(false);
    setChecked(false);
    setAnswer("");
    setError("");
    pendingReview.current = null;
  };
  const rateCard = async (rating: Rating) => {
    if (!onRate || !card?.id || !mode || savingReview) return;
    if (pendingReview.current && pendingReview.current.rating !== rating) {
      setError(
        t(
          "Hãy thử lưu lại mức đánh giá đã chọn.",
          "Retry saving the selected rating.",
        ),
      );
      return;
    }
    const remoteEntry = currentRemote.current?.remaining.find(
      (entry) => entry.cardId === card.id,
    );
    if (currentRemote.current && !remoteEntry) {
      setError(
        t(
          "Phiên học đã thay đổi. Hãy mở lại bộ thẻ.",
          "The session has changed. Please reopen the deck.",
        ),
      );
      return;
    }
    let eventId: string;
    try {
      eventId =
        pendingReview.current?.id ?? remoteEntry?.eventId ?? createRandomId();
    } catch {
      setError(
        t(
          "Không thể tạo mã an toàn để lưu lượt ôn.",
          "Could not create a secure review ID.",
        ),
      );
      return;
    }
    const pending = pendingReview.current ?? {
      id: eventId,
      rating,
      durationMs: Math.min(
        1800000,
        Math.max(
          0,
          Math.round(
            elapsed.current +
              (started.current === null
                ? 0
                : performance.now() - started.current),
          ),
        ),
      ),
    };
    pendingReview.current = pending;
    if (resumeKey)
      saveSession({
        mode,
        remaining: studyCards
          .slice(index)
          .flatMap((item) => (item.id ? [item.id] : [])),
        pending,
      });
    setSavingReview(true);
    setError("");
    try {
      let reconciled: RemoteStudySession | null | undefined;
      if (remote.current && currentRemote.current)
        await remote.current.pending({
          sessionId: currentRemote.current.sessionId,
          cardId: card.id,
          eventId: pending.id,
          rating: pending.rating,
          durationMs: pending.durationMs,
        });
      await onRate(
        card.id,
        mode,
        pending.rating,
        pending.id,
        pending.durationMs,
      );
      if (remote.current && currentRemote.current) {
        const sessionId = currentRemote.current.sessionId;
        const updated = await remote.current.load();
        if (updated && updated.sessionId !== sessionId)
          throw new Error("SESSION_CHANGED");
        currentRemote.current = updated;
        reconciled = updated;
      }
      if (resumeKey) {
        const expected = studyCards
          .slice(index + 1)
          .flatMap((item) => (item.id ? [item.id] : []));
        const remaining =
          reconciled === undefined
            ? expected
            : (reconciled?.remaining.map((entry) => entry.cardId) ?? []);
        saveSession(remaining.length ? { mode, remaining } : null);
        if (
          reconciled !== undefined &&
          JSON.stringify(remaining) !== JSON.stringify(expected)
        ) {
          const byId = new Map(deck.cards.map((item) => [item.id, item]));
          setQueuedCards(
            remaining.flatMap((id) => {
              const item = byId.get(id);
              return item ? [item] : [];
            }),
          );
          setIndex(0);
          setReveal(false);
          setChecked(false);
          setAnswer("");
          pendingReview.current = null;
          if (!remaining.length) setFinishedRemotely(true);
          return;
        }
      }
      next();
    } catch {
      setError(
        t(
          "Không thể lưu đánh giá. Hãy thử lại cùng mức đánh giá.",
          "Could not save your rating. Retry with the same rating.",
        ),
      );
    } finally {
      setSavingReview(false);
    }
  };
  const finish = () => {
    audioPlayer.current?.pause();
    if (speechAvailable) window.speechSynthesis.cancel();
    onBack();
  };
  const clozeAnswer = card?.cloze?.match(/\{\{([^{}]+)\}\}/)?.[1].trim() ?? "";
  const grammarChoices =
    card?.distractors?.length === 3 ? [...card.distractors] : [];
  if (grammarChoices.length)
    grammarChoices.splice(choicePosition % 4, 0, clozeAnswer);
  const otherReadings = [
    ...new Map(
      deck.cards
        .filter(
          (item) =>
            item.cardType === "kanji" &&
            item.reading &&
            item.reading.normalize("NFKC") !== card?.reading?.normalize("NFKC"),
        )
        .map((item) => [item.reading.normalize("NFKC"), item.reading]),
    ).values(),
  ].slice(0, 3);
  const kanjiChoices =
    card?.reading && otherReadings.length === 3 ? [...otherReadings] : [];
  if (kanjiChoices.length)
    kanjiChoices.splice(choicePosition % 4, 0, card!.reading);
  const correct =
    mode === "grammar"
      ? clozeAnswer.normalize("NFKC") === answer.trim().normalize("NFKC")
      : mode === "kanji"
        ? Boolean(
            card?.reading &&
            card.reading.normalize("NFKC") === answer.trim().normalize("NFKC"),
          )
        : mode === "typing"
          ? [card?.japanese, card?.reading].some(
              (value) =>
                value?.normalize("NFKC") === answer.trim().normalize("NFKC"),
            )
          : card?.meaning === answer;

  const startMode = async (selected: Mode, extra = false) => {
    setError("");
    setSessionNotice("");
    setFinishedRemotely(false);
    pendingReview.current = null;
    let eligible =
      selected === "kanji"
        ? deck.cards.filter((item) => item.cardType === "kanji" && item.reading)
        : selected === "grammar"
          ? deck.cards.filter(
              (item) =>
                item.cardType === "grammar" &&
                /\{\{[^{}]+\}\}/.test(item.cloze ?? ""),
            )
          : selected === "listening" && !japaneseVoice
            ? deck.cards.filter((item) => item.audioUrl)
            : deck.cards;
    if (onLoadQueue) {
      setLoadingQueue(true);
      try {
        const ids = await onLoadQueue(selected, extra);
        const byId = new Map(eligible.map((item) => [item.id, item]));
        eligible = ids.flatMap((id) => {
          const item = byId.get(id);
          return item ? [item] : [];
        });
        if (remote.current && eligible.length)
          currentRemote.current = await remote.current.start(
            selected,
            eligible.flatMap((item) => (item.id ? [item.id] : [])),
          );
        setQueuedCards(eligible);
      } catch {
        setError(
          t(
            "Không thể tải danh sách ôn tập. Hãy thử lại.",
            "Could not load reviews. Please try again.",
          ),
        );
        return;
      } finally {
        setLoadingQueue(false);
      }
    }
    if (selected === "listening") setListeningCards(eligible);
    setIndex(0);
    setReveal(false);
    setChecked(false);
    setAnswer("");
    if (resumeKey && eligible.length)
      saveSession({
        mode: selected,
        remaining: eligible.flatMap((item) => (item.id ? [item.id] : [])),
      });
    setMode(selected);
  };

  const initialModeHandled = useRef(false);
  useEffect(() => {
    if (
      !initialMode ||
      loadingSession ||
      sessionLoadError ||
      initialModeHandled.current
    )
      return;
    initialModeHandled.current = true;
    if (savedSession) {
      setSessionNotice(
        t(
          "Bạn có phiên chưa hoàn tất. Hãy tiếp tục phiên hoặc xác nhận bắt đầu chế độ mới.",
          "You have an unfinished session. Resume it or confirm starting a new mode.",
        ),
      );
      return;
    }
    const unavailable =
      deck.cards.length === 0 ||
      (initialMode === "kanji" &&
        !deck.cards.some(
          (card) => card.cardType === "kanji" && card.reading,
        )) ||
      (initialMode === "grammar" &&
        !deck.cards.some(
          (card) =>
            card.cardType === "grammar" &&
            /\{\{[^{}]+\}\}/.test(card.cloze ?? ""),
        )) ||
      ((initialMode === "listening" || initialMode === "multiple") &&
        distinctMeanings.length < 4) ||
      (initialMode === "listening" && !audioAvailable);
    if (unavailable) {
      setSessionNotice(
        t(
          "Chế độ đã chọn chưa khả dụng. Hãy xem điều kiện bên dưới hoặc chọn chế độ khác.",
          "The selected mode is unavailable. Check its requirements below or choose another mode.",
        ),
      );
      return;
    }
    void startMode(initialMode);
  }, [initialMode, loadingSession, sessionLoadError, savedSession]);

  const resumeSession = () => {
    if (!savedSession) return;
    const byId = new Map(deck.cards.map((item) => [item.id, item]));
    const remaining = savedSession.remaining.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
    if (!remaining.length) {
      saveSession(null);
      setError(
        t(
          "Các thẻ trong phiên trước không còn tồn tại.",
          "The cards from the previous session no longer exist.",
        ),
      );
      return;
    }
    if (
      savedSession.mode === "listening" &&
      !japaneseVoice &&
      remaining.some((item) => !item.audioUrl)
    ) {
      setError(
        t(
          "Thiết bị này chưa có giọng tiếng Nhật cho các thẻ trong phiên nghe. Hãy cài giọng đọc hoặc quay lại thiết bị trước.",
          "This device has no Japanese voice for the listening session. Install one or return to the previous device.",
        ),
      );
      return;
    }
    pendingReview.current =
      remaining[0].id === savedSession.remaining[0]
        ? (savedSession.pending ?? null)
        : null;
    setQueuedCards(remaining);
    setIndex(0);
    setReveal(false);
    setChecked(false);
    setAnswer("");
    setError("");
    setMode(savedSession.mode);
  };

  if (!mode)
    return (
      <section className="reference-study">
        <button className="ref-link" onClick={onBack}>
          <ArrowLeft size={18} /> {t("Quay lại bộ thẻ", "Back to deck")}
        </button>
        <h1>{t("Học với bộ thẻ", "Study deck")}</h1>
        <p>
          {deck.title} · {deck.cards.length} {t("thẻ", "cards")}
        </p>
        {!onRate && (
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
                      {t("Phiên học chưa hoàn tất", "Unfinished session")}
                    </strong>
                    <p>
                      {t(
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
                  disabled={loadingSession || sessionLoadError}
                >
                  {t("Tiếp tục phiên học", "Resume session")}
                </button>
              </div>
            )}
            {storageError && (
              <p role="alert" className="error">
                {remote.current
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
                  deck.cards.length === 0 ||
                  (item.id === "kanji" &&
                    !deck.cards.some(
                      (card) => card.cardType === "kanji" && card.reading,
                    )) ||
                  (item.id === "grammar" &&
                    !deck.cards.some(
                      (card) =>
                        card.cardType === "grammar" &&
                        /\{\{[^{}]+\}\}/.test(card.cloze ?? ""),
                    )) ||
                  ((item.id === "listening" || item.id === "multiple") &&
                    distinctMeanings.length < 4) ||
                  (item.id === "listening" && !audioAvailable)
                }
                onClick={() => {
                  if (
                    savedSession &&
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
                      ? t(
                          " Bộ thẻ chưa có thẻ nào.",
                          " This deck has no cards.",
                        )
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
                    {deck.cards.length}{" "}
                    {t("thẻ trong bộ", "cards in this deck")}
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
  if (!card)
    return (
      <section className="reference-study">
        <div className="reference-panel study-finish">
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
              setMode(null);
              setIndex(0);
            }}
          >
            {t("Chọn chế độ khác", "Choose another mode")}
          </button>
        </div>
      </section>
    );
  const isRecall = mode === "meaning" || mode === "word";
  return (
    <section className="reference-study">
      <button
        className="ref-link"
        disabled={savingReview || Boolean(pendingReview.current)}
        onClick={() => {
          if (
            !resumeKey &&
            !window.confirm(
              t(
                "Chọn chế độ khác sẽ kết thúc lượt học thử hiện tại. Tiếp tục?",
                "Choosing another mode will end this practice session. Continue?",
              ),
            )
          )
            return;
          audioPlayer.current?.pause();
          if (speechAvailable) window.speechSynthesis.cancel();
          setMode(null);
          setIndex(0);
          setReveal(false);
          setChecked(false);
          setAnswer("");
          setError("");
        }}
      >
        <ArrowLeft size={18} /> {t("Chọn chế độ khác", "Choose another mode")}
      </button>
      <div className="study-head">
        <div>
          <h1>{t("Học với bộ thẻ", "Study deck")}</h1>
          <p>
            {deck.title} ·{" "}
            {selectedMode &&
              t(selectedMode.title, englishModes[selectedMode.id].title)}
          </p>
        </div>
        <button
          className="ref-outline"
          onClick={finish}
          disabled={savingReview}
        >
          <X size={18} /> {t("Thoát", "Exit")}
        </button>
      </div>
      {!onRate && (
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
              {index + 1} / {studyCards.length}
            </span>
            <div>
              <i
                style={{ width: `${((index + 1) / studyCards.length) * 100}%` }}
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
                    {isRecall && (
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
                    <p>
                      {card.japanese}{" "}
                      {card.reading && <span>· {card.reading}</span>}
                    </p>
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
                    {card.example && (
                      <p>
                        <strong>{t("Ví dụ: ", "Example: ")}</strong>
                        {card.example}
                      </p>
                    )}
                    {card.translation && (
                      <p>
                        <strong>{t("Dịch: ", "Translation: ")}</strong>
                        {card.translation}
                      </p>
                    )}
                    {card.notes && (
                      <p>
                        <strong>{t("Ghi chú: ", "Notes: ")}</strong>
                        {card.notes}
                      </p>
                    )}
                    {storageError && (
                      <p role="alert" className="error">
                        {remote.current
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
                    {onRate ? (
                      <div
                        className="review-ratings"
                        aria-label={t(
                          "Đánh giá mức độ ghi nhớ",
                          "Rate your recall",
                        )}
                      >
                        <p>
                          {t("Đánh giá mức độ ghi nhớ", "Rate your recall")}
                        </p>
                        {pendingReview.current && (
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
                              )[pendingReview.current.rating]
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
                        ).map(([rating, label]) => (
                          <button
                            type="button"
                            className={`ref-outline rating-${rating}`}
                            key={rating}
                            disabled={
                              savingReview ||
                              Boolean(
                                pendingReview.current &&
                                pendingReview.current.rating !== rating,
                              )
                            }
                            onClick={() => void rateCard(rating)}
                          >
                            {label}
                          </button>
                        ))}
                        {error && (
                          <p role="alert" className="error">
                            {error}
                          </p>
                        )}
                      </div>
                    ) : (
                      <button className="ref-primary full" onClick={next}>
                        {t("Thẻ tiếp theo", "Next card")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
