import { useEffect, useRef, useState } from "react";
import type { BaseDeck } from "@nihongo/shared";
import { useLocale } from "../../locale.js";
import { buildStudyQuestion } from "./studyQuestion.js";
import { createRandomId } from "../../randomId.js";
import {
  readStudyResume,
  writeStudyResume,
  type StudyResume,
  type RemoteStudySession,
} from "./studyResume.js";

import { modes, type Mode } from "./studyModes.js";

import { useStudyAudio } from "./useStudyAudio.js";
import type { ReviewRating as Rating } from "@nihongo/shared";
export type StudyProps = {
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
};
export function useStudySession({
  deck,
  onBack,
  onRate,
  onLoadQueue,
  resumeKey,
  remoteSession,
  initialMode,
}: StudyProps) {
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

  const audio = useStudyAudio(setError);
  const { japaneseVoice } = audio;
  const [listeningCards, setListeningCards] = useState<BaseDeck["cards"]>([]);
  const [queuedCards, setQueuedCards] = useState<BaseDeck["cards"]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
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
  const selectedMode = modes.find((item) => item.id === mode);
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
  const { choices, grammarChoices, kanjiChoices, correct, distinctMeanings } =
    buildStudyQuestion(deck, card, index, mode, choiceSeed, answer);

  const next = () => {
    audio.stop();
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
    audio.stop();
    onBack();
  };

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

  const unavailable = (id: Mode) =>
    deck.cards.length === 0 ||
    (id === "kanji" &&
      !deck.cards.some((card) => card.cardType === "kanji" && card.reading)) ||
    (id === "grammar" &&
      !deck.cards.some(
        (card) =>
          card.cardType === "grammar" &&
          /\{\{[^{}]+\}\}/.test(card.cloze ?? ""),
      )) ||
    ((id === "listening" || id === "multiple") &&
      distinctMeanings.length < 4) ||
    (id === "listening" && !audioAvailable);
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
    if (unavailable(initialMode)) {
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

  const changeMode = () => {
    audio.stop();
    setMode(null);
    setIndex(0);
    setReveal(false);
    setChecked(false);
    setAnswer("");
    setError("");
  };
  const pendingRating = pendingReview.current?.rating;
  return {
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
    mode,
    card,
    finish,
    studyCards,
    finishedRemotely,
    selectedMode,
    index,
    savingReview,
    reveal,
    setReveal,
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
  };
}
export type StudySession = ReturnType<typeof useStudySession>;
