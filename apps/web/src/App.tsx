import { Activity, useEffect, useState } from "react";
import { useLocale } from "./locale.js";

import { request } from "./api/request.js";
import { AuthEntry, type Session } from "./features/auth/AuthEntry.js";
import { useSessionGuard } from "./features/auth/useSessionGuard.js";
import { Workspace } from "./app/Workspace.js";
import { useAction } from "./api/useAction.js";
import { copyToLibrary, loadCards } from "./features/decks/libraryApi.js";
export default function App() {
  const { t, locale } = useLocale();
  const [session, setSession] = useState<Session>(null);
  const [loading, setLoading] = useState(true);

  const action = useAction();
  const signIn = useAction();
  const { setError } = action;
  const [initialDeck, setInitialDeck] = useState<{
    userId: string;
    study?: boolean;
    value: Awaited<ReturnType<typeof copyToLibrary>>;
  }>();
  const [recovering, setRecovering] = useState(
    () => window.location.pathname === "/reset-password",
  );
  const { locked, unlock } = useSessionGuard(
    recovering ? undefined : session?.user.id,
  );
  useEffect(() => {
    if (!loading) return;
    let active = true;
    request<Session>("/api/auth/get-session")
      .then((value) => {
        if (active) setSession(value?.user.emailVerified ? value : null);
      })
      .catch(
        () =>
          active &&
          setError(
            t(
              "Không kết nối được máy chủ. Hãy kiểm tra API.",
              "Could not connect to the server. Check the API.",
            ),
          ),
      )
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [t, setError, loading]);
  if (loading)
    return (
      <main className="auth-page">
        <p role="status">{t("Đang tải…", "Loading…")}</p>
      </main>
    );

  return (
    <>
      {(!session || recovering || locked) && (
        <AuthEntry
          action={locked ? signIn : action}
          expired={locked}
          onReset={() => {
            unlock();
            setSession(null);
            setRecovering(false);
          }}
          onAuthenticated={async (current, id, linked) => {
            try {
              if (linked)
                setInitialDeck({
                  userId: current.user.id,
                  study: linked.study,
                  value: {
                    deck: linked.deck,
                    cards: await loadCards(linked.deck),
                  },
                });
              else if (id)
                setInitialDeck({
                  userId: current.user.id,
                  value: await copyToLibrary(id, locale),
                });
            } finally {
              if (locked) {
                setError("");
                if (current.user.id !== session?.user.id && !id && !linked)
                  setInitialDeck(undefined);
                unlock();
              }
              setSession(current);
              setRecovering(false);
            }
          }}
        />
      )}
      {session && !recovering && (
        <Activity mode={locked ? "hidden" : "visible"}>
          <Workspace
            key={session.user.id}
            session={session}
            action={action}
            initialStudy={
              initialDeck?.userId === session.user.id && initialDeck.study
            }
            initialDeck={
              initialDeck?.userId === session.user.id
                ? initialDeck.value
                : undefined
            }
            onLogout={() => {
              setInitialDeck(undefined);
              setSession(null);
            }}
            onRename={(name) =>
              setSession((current) =>
                current
                  ? { ...current, user: { ...current.user, name } }
                  : current,
              )
            }
          />
        </Activity>
      )}
    </>
  );
}
