import { useEffect, useState } from "react";
import { useLocale } from "./locale.js";

import { request } from "./api/request.js";
import { AuthEntry, type Session } from "./features/auth/AuthEntry.js";
import { Workspace } from "./app/Workspace.js";
import { useAction } from "./api/useAction.js";
import { copyToLibrary } from "./features/decks/libraryApi.js";
export default function App() {
  const { t, locale } = useLocale();
  const [session, setSession] = useState<Session>(null);
  const [loading, setLoading] = useState(true);

  const action = useAction();
  const { setError } = action;
  const [initialDeck, setInitialDeck] = useState<{
    userId: string;
    value: Awaited<ReturnType<typeof copyToLibrary>>;
  }>();
  const [recovering, setRecovering] = useState(
    () => window.location.pathname === "/reset-password",
  );
  useEffect(() => {
    let active = true;
    request<Session>("/api/auth/get-session")
      .then((value) => {
        if (active) setSession(value);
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
  }, [t, setError]);
  if (loading)
    return (
      <main className="auth-page">
        <p role="status">{t("Đang tải…", "Loading…")}</p>
      </main>
    );

  if (!session || recovering)
    return (
      <AuthEntry
        action={action}
        onReset={() => {
          setSession(null);
          setRecovering(false);
        }}
        onAuthenticated={async (current, id) => {
          try {
            if (id)
              setInitialDeck({
                userId: current.user.id,
                value: await copyToLibrary(id, locale),
              });
          } finally {
            setSession(current);
            setRecovering(false);
          }
        }}
      />
    );
  return (
    <Workspace
      key={session.user.id}
      session={session}
      action={action}
      initialDeck={
        initialDeck?.userId === session.user.id ? initialDeck.value : undefined
      }
      onLogout={() => {
        setInitialDeck(undefined);
        setSession(null);
      }}
      onRename={(name) =>
        setSession((current) =>
          current ? { ...current, user: { ...current.user, name } } : current,
        )
      }
    />
  );
}
