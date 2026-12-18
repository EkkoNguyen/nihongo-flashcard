import { useState, type FormEvent } from "react";
import { AuthFrame } from "./AuthFrame.js";
import { useLocale } from "../../locale.js";
import { Eye, EyeOff } from "lucide-react";

type Props = {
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
  const [confirmation, setConfirmation] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const mismatch = attempted && password !== confirmation;
  const submit = (event: FormEvent) => {
    if (password !== confirmation) {
      event.preventDefault();
      setAttempted(true);
      return;
    }
    setAttempted(false);
    onSubmit(event);
  };
  return (
    <AuthFrame onGuest={onGuest} illustration="register">
      <h1>{t("Đăng ký tài khoản", "Create an account")}</h1>
      <p className="muted">
        {t(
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
        <label>
          Email
          <input
            required
            type="email"
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            autoComplete="email"
          />
        </label>
        <label>
          {t("Mật khẩu", "Password")}
          <span className="password-field">
            <input
              required
              minLength={8}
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
        <button className="ref-primary full" disabled={busy}>
          {busy
            ? t("Đang xử lý…", "Working…")
            : t("Tạo tài khoản", "Create account")}
        </button>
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
    </AuthFrame>
  );
}
