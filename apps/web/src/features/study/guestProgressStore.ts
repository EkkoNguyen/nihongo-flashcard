import {
  advanceGuest,
  GuestConflict,
  isGuestSession,
  type GuestAdvance,
  type GuestSession,
} from "./guestProgress.js";

import { baseDecks } from "@nihongo/shared";
const storeName = "progress";

function openGuestDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("oboe-journey-guest", 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Guest database blocked"));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

// Read the current revision inside the same transaction that writes the event
// and cursor. A successful request alone does not guarantee a committed write.
async function withSession<T>(
  deckId: string,
  mode: IDBTransactionMode,
  action: (
    current: GuestSession | null,
    store: IDBObjectStore,
    journeyId: string | undefined,
  ) => T,
): Promise<T> {
  const db = await openGuestDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result: T;
      let failure: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error);
      const journey = store.get("journeyId");
      const request = store.get(["session", deckId]);
      request.onsuccess = () => {
        try {
          const current: unknown = request.result;
          const journeyId: unknown = journey.result;
          if (
            journeyId !== undefined &&
            (typeof journeyId !== "string" || !journeyId)
          )
            throw new Error("Invalid guest identity");
          if (
            current !== undefined &&
            (!isGuestSession(current, deckId) ||
              current.journeyId !== journeyId)
          )
            throw new Error("Invalid guest session");
          result = action(current ?? null, store, journeyId);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

export function readGuest(deckId: string) {
  return withSession(deckId, "readonly", (current) => current);
}

export async function guestSnapshots() {
  const sessions = await Promise.all(
    baseDecks.map((deck) => readGuest(deck.id)),
  );
  return sessions.filter((s): s is GuestSession => s !== null);
}

export function startGuest(
  session: GuestSession,
  previous: GuestSession | null,
) {
  return withSession(
    session.deckId,
    "readwrite",
    (current, store, journeyId) => {
      if (
        current?.sessionId !== previous?.sessionId ||
        current?.revision !== previous?.revision
      )
        throw new GuestConflict();
      const next = { ...session, journeyId: journeyId ?? session.journeyId };
      if (!journeyId) store.add(next.journeyId, "journeyId");
      store.put(next, ["session", next.deckId]);
      return next;
    },
  );
}

export function saveGuestAdvance(event: GuestAdvance) {
  return withSession(event.deckId, "readwrite", (current, store) => {
    if (!current) throw new GuestConflict();
    const next = advanceGuest(current, event);
    if (next !== current) {
      store.add(
        { ...event, journeyId: current.journeyId, mode: current.mode },
        ["advance", event.eventId],
      );
      store.put(next, ["session", next.deckId]);
    }
    return next;
  });
}

// Only retire the exact revision the server accepted. A newer edit in a
// different tab must remain resumable, as must every unconfirmed session.
export async function archiveLinkedSessions(
  sessions: GuestSession[],
  discard = false,
) {
  await Promise.all(
    sessions.map((sent) =>
      withSession(sent.deckId, "readwrite", (current, store) => {
        if (
          !current ||
          current.journeyId !== sent.journeyId ||
          current.sessionId !== sent.sessionId ||
          current.revision !== sent.revision
        )
          return;
        if (!discard) store.put(current, ["linked", current.sessionId]);
        else {
          const cursor = store.openCursor(
            IDBKeyRange.bound(["advance"], ["advance", []]),
          );
          cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) return;
            if (entry.value?.sessionId === sent.sessionId) entry.delete();
            entry.continue();
          };
        }
        store.delete(["session", current.deckId]);
      }),
    ),
  );
}
