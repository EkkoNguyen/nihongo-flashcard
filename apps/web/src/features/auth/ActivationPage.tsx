import { useRef, useEffect, useState, type FormEvent } from "react";
import { MailCheck, X } from "lucide-react";
import { useLocale } from "../../locale.js";
import { LinkFrame } from "./LinkFrame.js";
import { request } from "../../api/request.js";
import type { ActionState } from "../../api/useAction.js";
import type { Pending, Intent, Activated } from "./activation.js";
import {
  archiveLinkedSessions,
  guestSnapshots,
} from "../study/guestProgressStore.js";
import "./activation.css";

const remaining = (until: string, now: number) =>
  Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
const clock = (n: number) =>
  [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, "0")).join(":");

export function ActivationPage({
  intent,
  initial,
  link,
  password,
  stored,
  action,
  onGuest,
  onLeave,
  onResend,
  onSuccess,
}: {
  intent: Intent;
  initial?: Pending;
  link?: string;
  password: string;
  stored: boolean;
  action: ActionState;
  onGuest: () => void;
  onLeave: (login: boolean) => void;
  onResend: (p: Pending) => void;
  onSuccess: (
    result: Activated,
    archive?: () => Promise<void>,
  ) => Promise<void>;
}) {
  const { t, locale } = useLocale();
  const { busy, error, setError, run } = action;
  const [data, setData] = useState(initial);
  const [code, setCode] = useState("");
  const [token, setToken] = useState(link);
  const [secret, setSecret] = useState("");
  const [repeat, setRepeat] = useState("");
  const [inactive, setInactive] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(
    initial ? Date.parse(initial.now) - Date.now() : 0,
  );
  const [retry, setRetry] = useState<string>();
  const [reload, refresh] = useState(0);
  const [loading, setLoading] = useState(!initial);
  const id = intent.id;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const element = dialog.current;
    if (!element || !data?.id || inactive || !open) return;
    if (!element.open) element.showModal();
    return () => element.close();
  }, [data?.id, inactive, open]);
  function dismiss() {
    if (busy) return;
    setOpen(false);
    setCode("");
    setSecret("");
    setRepeat("");
    setError("");
  }
  function accept(p: Pending) {
    setData(p);
    setNow(Date.now());
    setOffset(Date.parse(p.now) - Date.now());
  }
  useEffect(() => {
    if (initial) return;
    setLoading(true);
    setError("");
    let active = true;
    void request<Pending>("/api/activation/status", "POST", { id })
      .then(
        (p) => {
          if (active) accept(p);
        },
        (e) => {
          if (active) {
            setInactive(e.status === 409);
            setError(e.message);
          }
        },
      )
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, initial, setError, reload]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const time = now + offset;
  const cooldown = data ? remaining(retry ?? data.retryAt, time) : 0;
  const expires = data ? remaining(data.codeUntil, time) : 0;
  const expired = data && remaining(data.expiresAt, time) === 0;
  const locked =
    !!data && (expired || (!token && (!expires || data.attemptsLeft === 0)));
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!data || locked || busy) return;
    if (!password && secret !== repeat) {
      setError(t("Mật khẩu xác nhận chưa khớp.", "Passwords do not match."));
      return;
    }
    void run(async () => {
      let handoff;
      if (intent.journeyId) {
        const sessions = (await guestSnapshots()).filter(
          (s) => s.journeyId === intent.journeyId,
        );
        if (!sessions.length)
          throw new Error(
            t(
              "Không tìm thấy phiên khách ban đầu. Hãy kiểm tra lại trên thiết bị đăng ký.",
              "Original guest session unavailable. Check the device used to sign up.",
            ),
          );
        sessions.sort(
          (a, b) =>
            Number(b.deckId === intent.preferred) -
              Number(a.deckId === intent.preferred) ||
            Number(a.cursor === a.orderedCardIds.length) -
              Number(b.cursor === b.orderedCardIds.length),
        );
        handoff = { sessions, locale };
      }
      let result: Activated;
      try {
        result = await request<Activated>("/api/activation/complete", "POST", {
          id,
          ...(token ? { link: token } : { code }),
          password: password || secret,
          handoff,
        });
      } catch (e) {
        const failure = e as { status?: number; code?: string };
        if (failure.code === "INVALID_PROOF") {
          setCode("");
          if (token) setToken(undefined);
          const update = await request<Pending>(
            "/api/activation/status",
            "POST",
            { id },
          );
          accept({ ...update, preview: data.preview });
        }
        if (
          failure.status === 409 ||
          failure.status === 422 ||
          failure.code === "IMPORT_FAILED"
        )
          setInactive(true);
        throw e;
      }
      const linked = handoff?.sessions;
      await onSuccess(
        result,
        result.linked && linked
          ? () => archiveLinkedSessions(linked)
          : undefined,
      );
    });
  }
  function resend() {
    void run(async () => {
      try {
        const next = await request<Pending>("/api/activation/resend", "POST", {
          id,
        });
        onResend(next);
      } catch (e) {
        const failure = e as { retryAt?: string; status?: number };
        if (failure.retryAt) setRetry(failure.retryAt);
        if (failure.status === 409) setInactive(true);
        throw e;
      }
    });
  }
  function cancel() {
    void run(async () => {
      if (!inactive && !expired)
        try {
          await request("/api/activation/cancel", "POST", { id });
        } catch (e) {
          if ((e as { status: number }).status !== 409) throw e;
        }
      onLeave(false);
    });
  }
  return (
    <LinkFrame
      onGuest={() => {
        if (!busy) onGuest();
      }}
    >
      <h1>{t("Kích hoạt tài khoản", "Activate account")}</h1>
      {loading && (
        <p role="status">{t("Đang kiểm tra yêu cầu…", "Checking request…")}</p>
      )}
      {error && (!data || inactive || !open) && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!stored && (
        <p role="alert">
          {t(
            "Không thể lưu yêu cầu. Đừng tải lại trang trước khi kích hoạt.",
            "Cannot save the request. Keep this page open until activation.",
          )}
        </p>
      )}
      {data && !inactive && (
        <>
          <p>
            {t("Mở liên kết trong email gửi đến ", "Open the link sent to ")}
            <strong>{data.email}</strong>
            {t(
              " hoặc nhập mã 6 số để kích hoạt tài khoản.",
              " or enter your six-digit activation code.",
            )}
          </p>
          <div className="link-actions">
            <button
              type="button"
              className="ref-outline"
              onClick={cancel}
              disabled={busy}
            >
              {t("Quay lại", "Back")}
            </button>
            <button
              type="button"
              className="ref-primary"
              onClick={() => setOpen(true)}
            >
              {token
                ? t("Mở liên kết kích hoạt", "Open activation link")
                : t("Nhập mã kích hoạt", "Enter activation code")}
            </button>
          </div>
          <dialog
            ref={dialog}
            aria-labelledby="activation-heading"
            onCancel={(e) => {
              e.preventDefault();
              dismiss();
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) dismiss();
            }}
          >
            <form className="form-stack activation" onSubmit={submit}>
              <div className="activation-head">
                <h2 id="activation-heading">
                  {t("Kích hoạt tài khoản", "Activate account")}
                </h2>
                <button
                  type="button"
                  aria-label={t("Đóng", "Close")}
                  onClick={dismiss}
                  disabled={busy}
                >
                  <X size={20} />
                </button>
              </div>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              {!stored && (
                <p role="alert">
                  {t(
                    "Giữ trang này mở cho đến khi kích hoạt.",
                    "Keep this page open until activation.",
                  )}
                </p>
              )}
              <div className="activation-recipient">
                <MailCheck size={21} />
                <span>
                  {token
                    ? t("Kích hoạt bằng liên kết cho", "Activate by link for")
                    : t(
                        "Mã 6 số và liên kết đã gửi tới",
                        "Code and link sent to",
                      )}
                  <strong>{data.email}</strong>
                </span>
              </div>
              {intent.journeyId && (
                <p className="muted">
                  {t(
                    "Bạn sẽ tiếp tục từ thẻ đang học.",
                    "Continue from your current card after activation.",
                  )}
                </p>
              )}
              {!token && (
                <label>
                  {t("Mã kích hoạt", "Activation code")}
                  <input
                    className="activation-code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    placeholder="000000"
                    required
                    disabled={locked || busy}
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                  />
                </label>
              )}
              <small>
                {expired
                  ? t(
                      "Yêu cầu đã hết hạn. Hãy đăng ký lại.",
                      "Request expired. Please start again.",
                    )
                  : token
                    ? t(
                        "Chỉ xác nhận nếu chính bạn đã đăng ký.",
                        "Only confirm if you requested this account.",
                      )
                    : !data.attemptsLeft
                      ? t(
                          "Đã hết lượt nhập. Dùng liên kết hoặc gửi lại email.",
                          "No attempts left. Use the link or resend.",
                        )
                      : expires
                        ? t(
                            `Mã còn hiệu lực ${clock(expires)} · Còn ${data.attemptsLeft} lượt nhập`,
                            `Code valid for ${clock(expires)} · ${data.attemptsLeft} attempts left`,
                          )
                        : t(
                            "Mã đã hết hạn. Dùng liên kết hoặc gửi lại email.",
                            "Code expired. Use the link or resend.",
                          )}
              </small>
              {!password && !expired && (
                <>
                  <label>
                    {t("Đặt mật khẩu", "Set password")}
                    <input
                      type="password"
                      minLength={8}
                      maxLength={128}
                      autoComplete="new-password"
                      required
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                    />
                  </label>
                  <label>
                    {t("Xác nhận mật khẩu", "Confirm password")}
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value)}
                    />
                  </label>
                </>
              )}
              {!expired && (
                <>
                  <button
                    className="ref-primary full"
                    disabled={busy || locked || (!token && code.length !== 6)}
                  >
                    {t("Kích hoạt", "Activate")}
                  </button>
                  <button
                    className="ref-outline full"
                    type="button"
                    disabled={busy || cooldown > 0}
                    onClick={resend}
                  >
                    {cooldown
                      ? t(
                          `Gửi lại sau ${clock(cooldown)}`,
                          `Resend in ${clock(cooldown)}`,
                        )
                      : t("Gửi lại email", "Resend email")}
                  </button>
                </>
              )}
              {data.preview && (
                <details className="activation-preview">
                  <summary>{t("Xem email mẫu", "View sample email")}</summary>
                  <b data-testid="sample-code">{data.preview.code}</b>
                  <a href={data.preview.url}>
                    {t("Mở liên kết kích hoạt", "Open activation link")}
                  </a>
                  <small>
                    {t(
                      "Bản thử · Không gửi thư thật",
                      "Preview · No email sent",
                    )}
                  </small>
                </details>
              )}
            </form>
          </dialog>
        </>
      )}
      {inactive && (
        <button
          className="ref-primary full"
          disabled={busy}
          onClick={() => onLeave(true)}
        >
          {t("Đăng nhập", "Sign in")}
        </button>
      )}
      {!loading && !inactive && !data && (
        <button
          className="ref-primary full"
          disabled={busy}
          onClick={() => refresh((v) => v + 1)}
        >
          {t("Thử kết nối lại", "Retry connection")}
        </button>
      )}
      {!loading && (inactive || !data) && (
        <button className="ref-link" disabled={busy} onClick={cancel}>
          {t("Quay lại đăng ký", "Back to registration")}
        </button>
      )}
    </LinkFrame>
  );
}
