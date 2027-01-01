import { useState, useEffect } from "react";
import { request } from "../../api/request.js";
import { useAction } from "../../api/useAction.js";
import { useLocale } from "../../locale.js";
import {
  archiveLinkedSessions,
  guestSnapshots,
} from "../study/guestProgressStore.js";
import { LinkFrame } from "./LinkFrame.js";
import type { Activated } from "./activation.js";
import type { Session } from "./AuthEntry.js";
type Preview = {
  total: number;
  rows: {
    title: string;
    deckId: string;
    sessionId: string;
    existing: boolean;
    imported: boolean;
    seen: number;
  }[];
};
type Sessions = Awaited<ReturnType<typeof guestSnapshots>>;
export function GuestComparison({
  account,
  preferred,
  done,
  cancel,
}: {
  account: NonNullable<Session>;
  preferred?: string;
  done: (linked?: Activated["linked"]) => Promise<void>;
  cancel: () => void;
}) {
  const { t, locale } = useLocale();
  const { error, setError, busy, run } = useAction();
  const [view, show] = useState<{ preview: Preview; sessions: Sessions }>();
  const [refresh, retry] = useState(0);
  const [choice, choose] = useState<"merge" | "keep">();
  const [confirmDiscard, ask] = useState(false);
  const user = account.user;
  const endpoint = "/api/study/guest-transfer";
  useEffect(() => {
    let active = true;
    setError("");
    show(undefined);
    choose(undefined);
    ask(false);
    async function compare() {
      const sessions = await guestSnapshots();
      sessions.sort(
        (a, b) =>
          Number(b.deckId === preferred) - Number(a.deckId === preferred),
      );
      const preview = sessions.length
        ? await request<Preview>(endpoint, "POST", {
            accountId: user.id,
            sessions,
            locale,
            action: "compare",
          })
        : { total: 0, rows: [] };
      if (active) show({ preview, sessions });
    }
    void compare().catch((e: unknown) => {
      if (active)
        setError(
          e instanceof Error
            ? e.message
            : t("Chưa thể so sánh tiến độ.", "Unable to compare progress."),
        );
    });
    return () => {
      active = false;
    };
  }, [user.id, preferred, refresh, locale, t, setError]);
  async function check() {
    const current = await request<Session>("/api/auth/get-session");
    if (!current?.user.emailVerified || current.user.id !== user.id)
      throw new Error(
        t(
          "Phiên đăng nhập đã thay đổi. Hãy tải lại trang.",
          "Session changed. Reload the page.",
        ),
      );
  }
  function leave() {
    if (busy) return;
    void run(async () => {
      await check();
      await request("/api/auth/sign-out", "POST", {});
      cancel();
    });
  }
  function confirm() {
    if (!view || !choice || busy) return;
    if (choice === "keep" && !confirmDiscard) {
      ask(true);
      return;
    }
    void run(async () => {
      await check();
      if (choice === "keep") {
        await archiveLinkedSessions(view.sessions, true);
        await done();
        return;
      }
      const result = await request<{
        accepted: string[];
        linked?: Activated["linked"];
      }>(endpoint, "POST", {
        action: "merge",
        accountId: user.id,
        sessions: view.sessions,
        locale,
      });
      await check();
      await archiveLinkedSessions(
        view.sessions.filter((s) => result.accepted.includes(s.sessionId)),
      );
      await done(result.linked);
    });
  }
  const rows = view?.preview.rows ?? [];
  const overlap = rows.filter((r) => r.existing).length;
  const fresh = rows.length - overlap;
  const total = view?.preview.total ?? 0;
  const metric = (n: number) => n + t(" bộ", n === 1 ? " deck" : " decks");
  return (
    <LinkFrame onGuest={leave}>
      <h1>{t("Tiến độ học của bạn", "Your learning progress")}</h1>
      <div className="transfer-account">
        <b aria-hidden="true">
          {user.name
            .split(/\s+/)
            .slice(0, 2)
            .map((x) => x.charAt(0))
            .join("")
            .toUpperCase()}
        </b>
        <div>
          <strong>{user.name}</strong>
          <small>{user.email}</small>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!view ? (
        error ? (
          <button
            className="ref-outline full"
            onClick={() => retry((i) => i + 1)}
          >
            {t("Thử lại", "Retry")}
          </button>
        ) : (
          <p role="status">{t("Đang so sánh…", "Comparing…")}</p>
        )
      ) : !rows.length ? (
        <p>
          {t(
            "Không còn phiên khách trên thiết bị này.",
            "There are no guest sessions left on this device.",
          )}
        </p>
      ) : (
        <>
          <div className="transfer-metrics">
            {[
              [t("Tài khoản", "Account"), total],
              [t("Trên máy", "Device"), rows.length],
              [t("Trùng nhau", "Shared"), overlap],
            ].map(([label, n]) => (
              <div key={label}>
                {label}
                <strong>{metric(Number(n))}</strong>
              </div>
            ))}
          </div>
          <details className="transfer-details">
            <summary>
              {t("Xem tiến độ trên máy", "View device progress")}
            </summary>
            {rows.map((r) => (
              <div key={r.sessionId}>
                <strong>{r.title}</strong>
                <small>
                  {r.seen +
                    t(
                      " thẻ đã xem",
                      r.seen === 1 ? " card viewed" : " cards viewed",
                    )}{" "}
                  ·{" "}
                  {r.imported
                    ? t("Đã liên kết", "Linked")
                    : r.existing
                      ? t("Giữ lịch ôn trên tài khoản", "Keep account schedule")
                      : t("Tiếp tục từ vị trí trên máy", "Resume from device")}
                </small>
              </div>
            ))}
          </details>
          {confirmDiscard ? (
            <div role="alert">
              <strong>
                {t(
                  "Xóa tiến độ khách trên thiết bị này?",
                  "Remove guest progress from this device?",
                )}
              </strong>
              <p>
                {t(
                  "Tài khoản và lịch ôn hiện tại vẫn được giữ nguyên.",
                  "Your account and schedule will stay unchanged.",
                )}
              </p>
            </div>
          ) : (
            <fieldset className="transfer-options" disabled={busy}>
              <legend>
                {t(
                  "Bạn muốn tiếp tục thế nào?",
                  "How would you like to continue?",
                )}
              </legend>
              <label>
                <input
                  type="radio"
                  name="progress"
                  checked={choice === "merge"}
                  onChange={() => choose("merge")}
                />
                <span>
                  {t("Hợp nhất tiến độ", "Merge progress")}
                  <small>
                    {fresh
                      ? t(
                          "Thêm bộ mới và tiếp tục đúng thẻ đang học.",
                          "Add new decks and resume where you left off.",
                        )
                      : ""}{" "}
                    {overlap > 0 &&
                      t(
                        "Bộ trùng giữ nguyên lịch ôn. Phiên khách chưa liên kết vẫn ở trên máy.",
                        "Keep existing schedules. Unlinked duplicates stay on this device.",
                      )}
                  </small>
                </span>
                <b>{metric(total + fresh)}</b>
              </label>
              <label>
                <input
                  type="radio"
                  name="progress"
                  checked={choice === "keep"}
                  onChange={() => choose("keep")}
                />
                <span>
                  {t("Giữ nguyên tài khoản", "Keep account progress")}
                  <small>
                    {t(
                      "Xóa tiến độ khách trên thiết bị này.",
                      "Remove guest progress from this device.",
                    )}
                  </small>
                </span>
                <b>{metric(total)}</b>
              </label>
            </fieldset>
          )}
        </>
      )}
      <div className="link-actions">
        <button
          className="ref-outline"
          disabled={busy}
          onClick={confirmDiscard ? () => ask(false) : leave}
        >
          {confirmDiscard
            ? t("Quay lại", "Back")
            : t("Hủy liên kết", "Cancel linking")}
        </button>
        {view && (
          <button
            className="ref-primary"
            disabled={busy || (!!rows.length && !choice)}
            onClick={
              rows.length
                ? confirm
                : () =>
                    void run(async () => {
                      await check();
                      await done();
                    })
            }
          >
            {confirmDiscard
              ? t("Xóa tiến độ khách", "Remove guest progress")
              : t("Xác nhận", "Confirm")}
          </button>
        )}
      </div>
    </LinkFrame>
  );
}
