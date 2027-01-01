import { useEffect, useState } from "react";
import { request } from "../../api/request.js";
import type { Session } from "./AuthEntry.js";

// An open tab can outlive its server session. Network loss alone cannot
// establish revocation, so retry when connectivity returns.
export function useSessionGuard(owner: string | undefined) {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!owner || locked) return;
    let active = true;
    let checking = false;
    const check = async () => {
      if (checking || !active || document.hidden) return;
      checking = true;
      try {
        const current = await request<Session>("/api/auth/get-session");
        if (active && current?.user.id !== owner) setLocked(true);
      } catch (error) {
        if (
          active &&
          error instanceof Error &&
          "status" in error &&
          error.status === 401
        )
          setLocked(true);
      } finally {
        checking = false;
      }
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void check();
    };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    window.addEventListener("pageshow", restored);
    window.addEventListener("session-check", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("session-check", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [owner, locked]);
  return { locked, unlock: () => setLocked(false) };
}
