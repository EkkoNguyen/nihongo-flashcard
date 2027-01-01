import { useEffect, useRef, useState } from "react";
import type { BaseCard, StudyMode } from "@nihongo/shared";
import { createRandomId } from "../../randomId.js";
import {
  advanceGuest,
  createGuestSession,
  GuestConflict,
  type GuestSession,
} from "./guestProgress.js";
import {
  readGuest,
  saveGuestAdvance,
  startGuest,
} from "./guestProgressStore.js";

export function useGuestProgress(deckId: string, enabled: boolean) {
  const [session, setSession] = useState<GuestSession | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [storageError, setStorageError] = useState(false);
  const [lastSaved, setLastSaved] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void readGuest(deckId)
      .then(
        (saved) => {
          if (active) setSession(saved);
        },
        () => {
          if (active) setStorageError(true);
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [enabled, deckId]);

  const unfinished =
    session && session.cursor < session.orderedCardIds.length ? session : null;

  function continueInMemory() {
    if (unfinished)
      setLastSaved(
        `${unfinished.cursor + 1}/${unfinished.orderedCardIds.length}`,
      );
    setStorageError(true);
  }
  async function refresh() {
    if (storageError) return session;
    try {
      const current = await readGuest(deckId);
      setSession(current);
      return current;
    } catch {
      continueInMemory();
      return session;
    }
  }
  async function persist(
    local: GuestSession,
    write: () => Promise<GuestSession>,
  ) {
    if (busy.current || loading) return false;
    busy.current = true;
    setSaving(true);
    setConflict(false);
    try {
      setSession(storageError ? local : await write());
    } catch (error) {
      if (error instanceof GuestConflict) {
        await refresh();
        setConflict(true);
        return false;
      }
      // Keep the learner moving in this tab without claiming the write succeeded.
      continueInMemory();
      setSession(local);
    } finally {
      setSaving(false);
      busy.current = false;
    }
    return true;
  }
  function start(mode: StudyMode, cards: BaseCard[]) {
    const next = createGuestSession(
      session?.journeyId ?? createRandomId(),
      deckId,
      mode,
      cards,
    );
    return persist(next, () => startGuest(next, session));
  }
  function advance() {
    if (!unfinished) return false;
    const { sessionId, revision, cursor, orderedCardIds } = unfinished;
    const event = {
      deckId,
      sessionId,
      revision,
      eventId: createRandomId(),
      cardId: orderedCardIds[cursor],
      occurredAt: Date.now(),
    };
    return persist(advanceGuest(unfinished, event), () =>
      saveGuestAdvance(event),
    );
  }
  return {
    lastSaved,
    unfinished,
    loading,
    storageError,
    conflict,
    saving,
    start,
    advance,
    refresh,
  };
}
