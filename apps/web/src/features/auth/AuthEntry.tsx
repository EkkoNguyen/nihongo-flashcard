import { useState, type FormEvent } from "react";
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
  onAuthenticated,
  onReset,
}: {
  action: ActionState;
  onAuthenticated: (
    session: NonNullable<Session>,
    deckId?: string,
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
  const [showGuest, setShowGuest] = useState(
    () =>
      typeof window === "undefined" ||
      window.location.pathname !== "/reset-password",
  );
  const [pendingDeckId, setPendingDeckId] = useState<string>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const authenticate = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await request(
        `/api/auth/${authMode}/email`,
        "POST",
        authMode === "sign-up"
          ? { name, email, password }
          : { email, password },
      );
      const currentSession = await request<Session>("/api/auth/get-session");
      setPassword("");
      if (currentSession) await onAuthenticated(currentSession, pendingDeckId);
    });
  };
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
        onLogin={(deckId) => {
          setError("");
          setAuthMode("sign-in");
          setPendingDeckId(deckId);
          setShowGuest(false);
        }}
        onRegister={(deckId) => {
          setError("");
          setAuthMode("sign-up");
          setPendingDeckId(deckId);
          setShowGuest(false);
        }}
      />
    );

  const authProps = {
    email,
    password,
    error,
    busy,
    onEmail: setEmail,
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
      onForgot={() => setAuthMode("forgot")}
      onRegister={() => {
        setError("");
        setAuthMode("sign-up");
      }}
    />
  ) : (
    <RegisterPage
      {...authProps}
      name={name}
      onName={setName}
      onLogin={() => {
        setError("");
        setAuthMode("sign-in");
      }}
    />
  );
}
