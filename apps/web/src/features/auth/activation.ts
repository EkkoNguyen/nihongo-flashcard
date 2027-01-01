import type { Deck } from "@nihongo/shared";
export type Pending = {
  id: string;
  email: string;
  codeUntil: string;
  retryAt: string;
  expiresAt: string;
  now: string;
  attemptsLeft: number;
  preview?: { code: string; url: string };
};
export type Intent = {
  id: string;
  deckId?: string;
  journeyId?: string;
  preferred?: string;
};
export type Activated = {
  user: { id: string };
  linked?: { deck: Deck; study: boolean };
};
export const activationKey = "oboe-journey.activation.v1";
export function restoreIntent(): Intent | null {
  try {
    const data = JSON.parse(localStorage.getItem(activationKey) ?? "null");
    if (typeof data?.id !== "string" || !/^[a-f0-9]{64}$/.test(data.id))
      return null;
    return data;
  } catch {
    return null;
  }
}
export function saveIntent(value: Intent) {
  try {
    localStorage.setItem(activationKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function clearIntent(id: string) {
  try {
    if (restoreIntent()?.id === id) localStorage.removeItem(activationKey);
  } catch {
    /* Guest data stays independent of activation state. */
  }
}
export function activationLink() {
  return typeof window !== "undefined" &&
    window.location.pathname === "/activate"
    ? /^#activate=([a-f0-9]{64})$/.exec(window.location.hash)?.[1]
    : undefined;
}
