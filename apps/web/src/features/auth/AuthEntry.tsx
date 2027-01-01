import { GuestComparison } from "./GuestComparison.js";
import { useLocale } from "../../locale.js";
import { ActivationPage } from "./ActivationPage.js";
import {
  activationKey,
  restoreIntent,
  saveIntent,
  clearIntent,
  activationLink,
  type Activated,
  type Intent,
  type Pending,
} from "./activation.js";
import { guestSnapshots } from "../study/guestProgressStore.js";
import { useEffect, useState, type FormEvent } from "react";
import { GuestHome } from "../home/GuestHome.js";
import { LoginPage } from "./LoginPage.js";
import { RegisterPage } from "./RegisterPage.js";
import { PasswordRecovery } from "./PasswordRecovery.js";

import { request } from "../../api/request.js";
import type { ActionState } from "../../api/useAction.js";
export type Session = {
  user: { id: string; name: string; email: string; emailVerified: boolean };
} | null;

export function AuthEntry({
  action,
  expired = false,
  onAuthenticated,
  onReset,
}: {
  action: ActionState;
  expired?: boolean;
  onAuthenticated: (
    session: NonNullable<Session>,
    deckId?: string,
    linked?: Activated["linked"],
  ) => Promise<void>;
  onReset: () => void;
}) {
  const { error, setError, busy, run } = action;
  const [authMode, setAuthMode] = useState<
    "sign-in" | "sign-up" | "forgot" | "reset"
  >(() =>
    typeof window !== "undefined" &&
    window.location.pathname === "/reset-password"
      ? "reset"
      : "sign-in",
  );
  const { t } = useLocale();
  const [intent, setIntent] = useState<Intent | null>(() =>
    expired || authMode === "reset" ? null : restoreIntent(),
  );
  const [retry, setRetry] = useState<{ email: string; until: string }>();
  const [initial, setInitial] = useState<Pending>();
  const [link, setLink] = useState(activationLink);
  const [stored, setStored] = useState(true);
  const [comparison, compare] = useState<Session>(null);
  const [linking, setLinking] = useState(false);
  const [preferred, setPreferred] = useState<string>();
  const [showGuest, setShowGuest] = useState(
    () =>
      !intent &&
      !link &&
      !expired &&
      (typeof window === "undefined" ||
        window.location.pathname !== "/reset-password"),
  );
  const [pendingDeckId, setPendingDeckId] = useState<string>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useEffect(() => {
    if (window.location.pathname === "/activate") {
      window.history.replaceState({}, "", "/");
      if (!intent)
        setError(
          t(
            "Hãy mở liên kết trong trình duyệt đã đăng ký hoặc nhập mã tại đó.",
            "Open this link or enter the code in the browser used for registration.",
          ),
        );
    }
  }, [intent, setError, t]);
  useEffect(() => {
    if (!intent || showGuest || !stored) return;
    function sync(event: StorageEvent) {
      if (event.key === activationKey && restoreIntent()?.id !== intent?.id)
        window.location.reload();
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [intent, showGuest, stored]);
  const authenticate = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (authMode === "sign-up") {
        const sessions = linking ? await guestSnapshots() : [];
        if (linking && !sessions.length)
          throw new Error(
            t("Không tìm thấy tiến độ khách.", "Guest progress unavailable."),
          );
        const pending = await request<Pending>(
          "/api/auth/sign-up/email",
          "POST",
          { name, email },
        ).catch((e: unknown) => {
          const until = (e as { retryAt?: string }).retryAt;
          if (until && Number.isFinite(Date.parse(until)))
            setRetry({ email: email.trim().toLowerCase(), until });
          throw e;
        });
        setRetry(undefined);
        const next = {
          id: pending.id,
          journeyId: sessions[0]?.journeyId,
          preferred: linking ? preferred : undefined,
          deckId: pendingDeckId,
        };
        setLink(undefined);
        setInitial(pending);
        setStored(saveIntent(next));
        setIntent(next);
        return;
      }
      await request("/api/auth/sign-in/email", "POST", { email, password });
      const currentSession = await request<Session>("/api/auth/get-session");
      setPassword("");
      if (currentSession?.user.emailVerified) {
        if (linking && !expired) compare(currentSession);
        else await onAuthenticated(currentSession, pendingDeckId);
      }
    });
  };
  if (comparison)
    return (
      <GuestComparison
        account={comparison}
        preferred={preferred}
        cancel={() => {
          compare(null);
          setLinking(false);
          setShowGuest(true);
          setEmail("");
          setName("");
          setError("");
        }}
        done={async (linked) => {
          await onAuthenticated(comparison, undefined, linked);
        }}
      />
    );
  if ((authMode === "forgot" || authMode === "reset") && !showGuest)
    return (
      <PasswordRecovery
        key={authMode}
        mode={authMode}
        request={request}
        onGuest={() => {
          setAuthMode("sign-in");
          setShowGuest(true);
          onReset();
          window.history.replaceState({}, "", "/");
        }}
        onLogin={() => {
          onReset();
          setAuthMode("sign-in");
          window.history.replaceState({}, "", "/");
        }}
        onForgot={() => setAuthMode("forgot")}
      />
    );
  if (showGuest)
    return (
      <GuestHome
        pendingActivation={!!intent}
        onLink={(deckId) => {
          setShowGuest(false);
          setError("");
          if (intent) return;
          setPreferred(deckId);
          setPendingDeckId(undefined);
          setLinking(true);
          setAuthMode("sign-up");
        }}
        onLogin={(deckId) => {
          setLinking(false);
          setError("");
          setAuthMode("sign-in");
          setPendingDeckId(deckId);
          setShowGuest(false);
        }}
        onRegister={(deckId) => {
          setLinking(false);
          setError("");
          setAuthMode("sign-up");
          setPendingDeckId(deckId);
          setShowGuest(false);
        }}
      />
    );

  if (intent)
    return (
      <ActivationPage
        key={intent.id}
        intent={intent}
        initial={initial}
        link={link}
        stored={stored}
        password={password}
        action={action}
        onGuest={() => {
          setError("");
          setPassword("");
          setInitial(undefined);
          setLink(undefined);
          setShowGuest(true);
        }}
        onResend={(next) => {
          const updated = { ...intent, id: next.id };
          setLink(undefined);
          setInitial(next);
          setStored(saveIntent(updated));
          setIntent(updated);
        }}
        onLeave={(login) => {
          clearIntent(intent.id);
          setIntent(null);
          setInitial(undefined);
          setLink(undefined);
          setPassword("");
          setError("");
          setLinking(!!intent.journeyId);
          setPreferred(intent.preferred);
          setPendingDeckId(intent.deckId);
          setAuthMode(login ? "sign-in" : "sign-up");
        }}
        onSuccess={async (result, archive) => {
          const current = await request<Session>("/api/auth/get-session");
          if (
            !current?.user.emailVerified ||
            current.user.id !== result.user.id
          )
            throw new Error(
              t(
                "Hãy đăng nhập lại để tiếp tục.",
                "Please sign in again to continue.",
              ),
            );
          // The server copy is authoritative even if local storage becomes unavailable.
          await archive?.().catch(() => undefined);
          clearIntent(intent.id);
          setPassword("");
          await onAuthenticated(current, intent.deckId, result.linked);
        }}
      />
    );
  const authProps = {
    email,
    password,
    error,
    busy,
    onEmail: (value: string) => {
      setError("");
      setEmail(value);
    },
    onPassword: setPassword,
    onSubmit: authenticate,
    onGuest: () => {
      setError("");
      setShowGuest(true);
    },
  };
  return authMode === "sign-in" ? (
    <LoginPage
      {...authProps}
      expired={expired}
      onForgot={() => setAuthMode("forgot")}
      onRegister={() => {
        setError("");
        setAuthMode("sign-up");
      }}
    />
  ) : (
    <RegisterPage
      {...authProps}
      retryUntil={
        retry?.email === email.trim().toLowerCase() ? retry.until : undefined
      }
      linking={linking}
      name={name}
      onName={setName}
      onLogin={() => {
        setPassword("");
        setError("");
        setAuthMode("sign-in");
      }}
    />
  );
}
