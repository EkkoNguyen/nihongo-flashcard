import { useEffect, useState, type FormEvent } from "react";
import { AuthFrame } from "./AuthFrame.js";
import { useLocale } from "../../locale.js";

type Request = <T>(path: string, method?: string, body?: unknown) => Promise<T>;

export function PasswordRecovery({
  mode,
  request,
  onLogin,
  onGuest,
  onForgot,
}: {
  mode: "forgot" | "reset";
  request: Request;
  onLogin: () => void;
  onGuest: () => void;
  onForgot: () => void;
}) {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [token] = useState(() =>
    new URL(window.location.href).searchParams.get("token"),
  );
  const [available, setAvailable] = useState<boolean | null>(null);
  const [done, setDone] = useState(false);
  const [invalidLink, setInvalidLink] = useState(mode === "reset" && !token);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode === "forgot") {
      request<{ available: boolean }>("/api/password-reset-availability")
        .then((result) => setAvailable(result.available))
        .catch(() => setAvailable(false));
    }
    if (mode === "reset")
      window.history.replaceState({}, "", "/reset-password");
  }, [mode, request]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (mode === "reset" && password !== confirmation) {
      setError(t("Mật khẩu xác nhận chưa khớp.", "Passwords do not match."));
      return;
    }
    setBusy(true);
    try {
      if (mode === "forgot")
        await request("/api/auth/request-password-reset", "POST", {
          email,
          redirectTo: `${window.location.origin}/reset-password`,
        });
      else
        await request("/api/auth/reset-password", "POST", {
          newPassword: password,
          token,
        });
      setDone(true);
      setPassword("");
      setConfirmation("");
    } catch (cause) {
      if (
        mode === "reset" &&
        typeof cause === "object" &&
        cause !== null &&
        "status" in cause &&
        cause.status === 400
      ) {
        setInvalidLink(true);
        setError(
          t(
            "Liên kết không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới.",
            "This link is invalid or has expired. Request a new one.",
          ),
        );
      } else {
        setError(
          t(
            "Không thể hoàn thành yêu cầu. Hãy thử lại.",
            "Could not complete the request. Please try again.",
          ),
        );
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthFrame
      onGuest={onGuest}
      illustration={
        mode === "reset"
          ? "recovery-lock"
          : done
            ? "recovery-envelope"
            : "recovery-request"
      }
    >
      <h1>
        {mode === "forgot"
          ? t("Quên mật khẩu", "Forgot password")
          : t("Đặt mật khẩu mới", "Set a new password")}
      </h1>
      {done ? (
        <>
          <p role="status">
            {mode === "forgot"
              ? t(
                  "Nếu email này được đăng ký, chúng tôi sẽ gửi hướng dẫn đặt lại mật khẩu.",
                  "If this email is registered, we will send password reset instructions.",
                )
              : t(
                  "Mật khẩu đã được cập nhật. Hãy đăng nhập lại.",
                  "Your password has been updated. Please sign in again.",
                )}
          </p>
          <button className="ref-outline" onClick={onLogin}>
            {t("Quay lại đăng nhập", "Back to sign in")}
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            {mode === "forgot"
              ? t(
                  "Nhập email bạn đã dùng để đăng ký.",
                  "Enter the email you used to sign up.",
                )
              : invalidLink
                ? t(
                    "Liên kết không hợp lệ hoặc đã hết hạn.",
                    "This link is invalid or has expired.",
                  )
                : t(
                    "Nhập mật khẩu mới cho tài khoản của bạn.",
                    "Enter a new password for your account.",
                  )}
          </p>
          {mode === "forgot" && available === false && (
            <p className="error" role="status">
              {t(
                "Chức năng khôi phục chưa được cấu hình email.",
                "Password recovery email is not configured.",
              )}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!(mode === "reset" && invalidLink) && (
            <form className="form-stack" onSubmit={submit}>
              {mode === "forgot" ? (
                <label>
                  Email
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
              ) : (
                <>
                  <label>
                    {t("Mật khẩu mới", "New password")}
                    <input
                      required
                      minLength={8}
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  </label>
                  <label>
                    {t("Xác nhận mật khẩu mới", "Confirm new password")}
                    <input
                      required
                      minLength={8}
                      type="password"
                      autoComplete="new-password"
                      value={confirmation}
                      onChange={(event) => setConfirmation(event.target.value)}
                    />
                  </label>
                </>
              )}
              <button
                className="ref-primary full"
                disabled={
                  busy ||
                  (mode === "forgot" && !available) ||
                  (mode === "reset" && !token)
                }
              >
                {busy
                  ? t("Đang xử lý…", "Working…")
                  : mode === "forgot"
                    ? t("Gửi liên kết", "Send link")
                    : t("Đặt lại mật khẩu", "Reset password")}
              </button>
            </form>
          )}
          {mode === "reset" && invalidLink && (
            <button type="button" className="text-button" onClick={onForgot}>
              {t("Yêu cầu liên kết mới", "Request a new link")}
            </button>
          )}
          <button className="ref-link" onClick={onLogin}>
            {t("Quay lại đăng nhập", "Back to sign in")}
          </button>
        </>
      )}
    </AuthFrame>
  );
}
