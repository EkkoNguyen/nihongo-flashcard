import { useEffect, useState, type FormEvent } from "react";
import { LinkFrame, LinkSummary } from "./LinkFrame.js";
import { useLocale } from "../../locale.js";
import { Eye, EyeOff } from "lucide-react";

type Props = {
  linking?: boolean;
  retryUntil?: string;
  name: string;
  email: string;
  password: string;
  error: string;
  busy: boolean;
  onName: (value: string) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onLogin: () => void;
  onGuest: () => void;
};

export function RegisterPage({
  linking,
  retryUntil,
  name,
  email,
  password,
  error,
  busy,
  onName,
  onEmail,
  onPassword,
  onSubmit,
  onLogin,
  onGuest,
}: Props) {
  const { t } = useLocale();
  const [enterDetails, setEnterDetails] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const mismatch = attempted && password !== confirmation;
  const [now, tick] = useState(Date.now);
  const wait = retryUntil
    ? Math.max(0, Math.ceil((Date.parse(retryUntil) - now) / 1000))
    : 0;
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    tick(Date.now());
    const interval = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [waiting, retryUntil]);
  const submit = (event: FormEvent) => {
    if (waiting) {
      event.preventDefault();
      return;
    }
    if (password !== confirmation) {
      event.preventDefault();
      setAttempted(true);
      return;
    }
    setAttempted(false);
    onSubmit(event);
  };
  const address = (
    <label>
      Email
      <input
        required
        type="email"
        maxLength={254}
        value={email}
        onChange={(event) => onEmail(event.target.value)}
        autoComplete="email"
      />
    </label>
  );
  if (linking && !enterDetails)
    return (
      <LinkFrame onGuest={onGuest}>
        <h1>{t("Liên kết email", "Link email")}</h1>
        <p>
          {t(
            "Lưu tiến độ trên thiết bị này để tiếp tục học khi đổi máy.",
            "Save your progress to continue learning on another device.",
          )}
        </p>
        <LinkSummary />
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            setEnterDetails(true);
          }}
        >
          {address}
          <button className="ref-primary full">
            {t("Tiếp tục", "Continue")}
          </button>
        </form>
        <button type="button" className="ref-outline full" onClick={onLogin}>
          {t(
            "Đăng nhập bằng tài khoản đã có",
            "Sign in to an existing account",
          )}
        </button>
        <button type="button" className="ref-link" onClick={onGuest}>
          {t("Tiếp tục với tư cách khách", "Continue as a guest")}
        </button>
      </LinkFrame>
    );
  return (
    <LinkFrame onGuest={onGuest}>
      <h1>
        {linking
          ? t("Liên kết email mới", "Link a new email")
          : t("Đăng ký tài khoản", "Create an account")}
      </h1>
      <p className="muted">
        {linking
          ? t(
              "Khi kích hoạt, các bộ thẻ mẫu đã học và vị trí học trên trình duyệt này sẽ được chuyển vào tài khoản mới.",
              "Activation will copy your starter decks and study positions from this browser to the new account.",
            )
          : t(
              "Tạo tài khoản để lưu bộ thẻ của bạn.",
              "Create an account to save your decks.",
            )}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <form className="form-stack" onSubmit={submit}>
        <label>
          {t("Tên của bạn", "Your name")}
          <input
            required
            maxLength={100}
            value={name}
            onChange={(event) => onName(event.target.value)}
            autoComplete="name"
          />
        </label>
        {linking ? <strong className="link-identity">{email}</strong> : address}
        <label>
          {t("Mật khẩu", "Password")}
          <span className="password-field">
            <input
              required
              minLength={8}
              maxLength={128}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => onPassword(event.target.value)}
              autoComplete="new-password"
              aria-label={t("Mật khẩu", "Password")}
              aria-describedby="register-password-hint"
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={
                showPassword
                  ? t("Ẩn mật khẩu", "Hide password")
                  : t("Hiện mật khẩu", "Show password")
              }
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </span>
          <span id="register-password-hint" className="field-hint">
            {t("Tối thiểu 8 ký tự.", "At least 8 characters.")}
          </span>
        </label>
        <label>
          {t("Xác nhận mật khẩu", "Confirm password")}
          <span className="password-field">
            <input
              required
              type={showConfirmation ? "text" : "password"}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
              aria-invalid={mismatch || undefined}
              aria-describedby={mismatch ? "confirmation-error" : undefined}
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={
                showConfirmation
                  ? t("Ẩn mật khẩu xác nhận", "Hide password confirmation")
                  : t("Hiện mật khẩu xác nhận", "Show password confirmation")
              }
              aria-pressed={showConfirmation}
              onClick={() => setShowConfirmation(!showConfirmation)}
            >
              {showConfirmation ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </span>
        </label>
        {mismatch && (
          <p id="confirmation-error" className="field-error" role="alert">
            {t("Mật khẩu xác nhận chưa khớp.", "Passwords do not match.")}
          </p>
        )}
        <div className="link-actions">
          {linking && (
            <button
              type="button"
              className="ref-outline"
              disabled={busy}
              onClick={() => {
                onPassword("");
                setConfirmation("");
                setAttempted(false);
                setEnterDetails(false);
              }}
            >
              {t("Quay lại", "Back")}
            </button>
          )}
          <button className="ref-primary full" disabled={busy || waiting}>
            {waiting
              ? t("Thử lại sau " + wait + " giây", "Retry in " + wait + "s")
              : busy
                ? t("Đang xử lý…", "Working…")
                : linking
                  ? t("Gửi mã kích hoạt", "Send activation code")
                  : t("Tạo tài khoản", "Create account")}
          </button>
        </div>
      </form>
      <p>
        {t("Đã có tài khoản?", "Already have an account?")}{" "}
        <button className="text-button" onClick={onLogin}>
          {t("Đăng nhập", "Sign in")}
        </button>
      </p>
      <button className="ref-link" onClick={onGuest}>
        {t("Tiếp tục học không đăng nhập", "Continue as a guest")}
      </button>
    </LinkFrame>
  );
}
