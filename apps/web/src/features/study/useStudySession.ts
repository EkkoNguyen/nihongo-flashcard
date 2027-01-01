import { afterReview, type Repeat } from "./reinforcement.js";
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
import { guestCards } from "./guestProgress.js";
import { useGuestProgress } from "./useGuestProgress.js";
import type { ReviewRating as Rating } from "@nihongo/shared";
export type StudyProps = {
  deck: BaseDeck;
  guestProgress?: boolean;
  onLink?: () => void;
  pendingActivation?: boolean;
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
  autoResume?: boolean;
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
  guestProgress = false,
  onBack,
  onRate,
  onLoadQueue,
  resumeKey,
  remoteSession,
  initialMode,
  autoResume,
}: StudyProps) {
  const { t } = useLocale();
  const guest = useGuestProgress(deck.id, guestProgress);
  const [replacementConfirmed, setReplacementConfirmed] = useState(false);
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
  const studyCards =
    guestProgress && guest.unfinished && mode
      ? (guestCards(guest.unfinished, deck) ?? [])
      : onLoadQueue || guestProgress
        ? queuedCards
        : mode === "listening"
          ? listeningCards
          : deck.cards;
  const [practice, setPractice] = useState<Repeat<BaseDeck["cards"][number]>[]>(
    [],
  );
  const current = studyCards[index];
  const repeat = practice
    .filter((item) => !current || !item.wait)
    .map((item) => item.card);
  const card = repeat.length ? undefined : current;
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

  const next = async () => {
    if (guest.saving) return;
    audio.stop();
    if (guestProgress && !(await guest.advance())) {
      changeMode();
      return;
    }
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
      setPractice((items) =>
        afterReview(items, card, rating, studyCards.length - index - 1),
      );
      void next();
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
    if (guestProgress) {
      setReplacementConfirmed(false);
      if (!eligible.length || !(await guest.start(selected, eligible))) return;
      setQueuedCards(eligible);
    } else if (onLoadQueue) {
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
      if (autoResume) {
        void resumeSession();
        return;
      }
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
    if (!autoResume) void startMode(initialMode);
  }, [initialMode, loadingSession, sessionLoadError, savedSession]);

  const resumeSession = async () => {
    if (guestProgress) {
      setReplacementConfirmed(false);
      const current = await guest.refresh();
      if (!current || current.cursor === current.orderedCardIds.length) {
        setSessionNotice(
          t("Phiên này đã kết thúc.", "This session has ended."),
        );
        return;
      }
      const cards = guestCards(current, deck);
      if (!cards) {
        setError(
          t(
            "Bộ thẻ đã thay đổi. Hãy chọn chế độ để bắt đầu phiên mới.",
            "This deck has changed. Choose a mode to start a new session.",
          ),
        );
        return;
      }
      if (
        unavailable(current.mode) ||
        (current.mode === "listening" &&
          !japaneseVoice &&
          cards.slice(current.cursor).some((card) => !card.audioUrl))
      ) {
        setError(
          t(
            "Thiết bị này chưa hỗ trợ chế độ đã lưu. Phiên học vẫn được giữ lại.",
            "This device cannot run the saved mode. Your session is still available.",
          ),
        );
        return;
      }
      audio.stop();
      setQueuedCards(cards);
      setIndex(current.cursor);
      setReveal(false);
      setChecked(false);
      setAnswer("");
      setError("");
      setMode(current.mode);
      return;
    }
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

  const changeMode = (confirmed = false) => {
    setReplacementConfirmed(guestProgress && confirmed);
    audio.stop();
    setPractice([]);
    setMode(null);
    setIndex(0);
    setReveal(false);
    setChecked(false);
    setAnswer("");
    setError("");
  };
  const pendingRating = pendingReview.current?.rating;
  const savedGuest = guest.unfinished;
  const offset = Math.max(
    0,
    (currentRemote.current?.originalTotal ?? studyCards.length) -
      studyCards.length,
  );
  const guestWarning = guest.storageError
    ? guest.lastSaved
      ? t(
          `Trình duyệt không thể lưu tiến độ mới. Vị trí đã lưu gần nhất là thẻ ${guest.lastSaved}.`,
          `This browser cannot save new progress. Last saved position is card ${guest.lastSaved}.`,
        )
      : t(
          "Trình duyệt không thể lưu tiến độ mới. Bạn vẫn có thể học trong tab này.",
          "This browser cannot save new progress. You can keep studying in this tab.",
        )
    : null;
  return {
    guestProgress,
    offset,
    guestWarning,
    replacementConfirmed,
    sessionNotice: guest.conflict
      ? t(
          "Phiên đã thay đổi ở tab khác. Đã tải lại tiến độ mới nhất.",
          "Another tab changed this session. The latest progress has been loaded.",
        )
      : sessionNotice,
    loadingSession: loadingSession || guest.loading,
    sessionLoadError,
    fetchSession,
    savedSession: savedGuest
      ? {
          mode: savedGuest.mode,
          remaining: savedGuest.orderedCardIds.slice(savedGuest.cursor),
        }
      : savedSession,
    resumeSession,
    storageError: storageError || guest.storageError,
    error,
    loadingQueue: loadingQueue || guest.saving,
    distinctMeanings,
    audioAvailable,
    startMode,
    unavailable,
    mode,
    card,
    repeat,
    finishPractice: () =>
      setPractice((items) =>
        current ? items.filter((item) => item.wait > 0) : [],
      ),
    finish,
    studyCards,
    finishedRemotely,
    selectedMode,
    index,
    savingReview: savingReview || guest.saving,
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
