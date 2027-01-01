import { useState, type FormEvent } from "react";
import { AuthFrame } from "./AuthFrame.js";
import { useLocale } from "../../locale.js";
import {
  Eye,
  EyeOff,
  LogIn,
  Mail,
  LockKeyhole,
  UserRoundPlus,
} from "lucide-react";

type Props = {
  expired?: boolean;
  email: string;
  password: string;
  error: string;
  busy: boolean;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onRegister: () => void;
  onGuest: () => void;
  onForgot: () => void;
};

export function LoginPage({
  expired,
  email,
  password,
  error,
  busy,
  onEmail,
  onPassword,
  onSubmit,
  onRegister,
  onGuest,
  onForgot,
}: Props) {
  const { t } = useLocale();
  const [showPassword, setShowPassword] = useState(false);
  return (
    <AuthFrame onGuest={onGuest}>
      <h1>{t("Đăng nhập vào Oboe Journey", "Sign in to Oboe Journey")}</h1>
      <p className="muted">
        {expired
          ? t(
              "Phiên đăng nhập đã kết thúc. Đăng nhập lại bằng cùng tài khoản để tiếp tục.",
              "Your session ended. Sign in again with the same account to continue.",
            )
          : t(
              "Tiếp tục hành trình học tiếng Nhật hiệu quả, vui vẻ và cá nhân hóa.",
              "Continue your personalized Japanese learning journey.",
            )}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <form className="form-stack" onSubmit={onSubmit}>
        <label>
          <span className="auth-field-title">
            <Mail size={19} aria-hidden="true" /> Email{" "}
            <span aria-hidden="true">*</span>
          </span>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => onEmail(event.target.value)}
            autoComplete="email"
            placeholder={t("Nhập email của bạn", "Enter your email")}
          />
        </label>
        <label>
          <span className="auth-field-title">
            <LockKeyhole size={19} aria-hidden="true" />{" "}
            {t("Mật khẩu", "Password")} <span aria-hidden="true">*</span>
          </span>
          <span className="password-field">
            <input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              aria-label={t("Mật khẩu", "Password")}
              onChange={(event) => onPassword(event.target.value)}
              autoComplete="current-password"
              placeholder={t("Nhập mật khẩu", "Enter your password")}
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
        </label>
        <button
          type="button"
          className="ref-link auth-forgot"
          onClick={onForgot}
        >
          {t("Quên mật khẩu?", "Forgot password?")}
        </button>
        <button className="ref-primary full" disabled={busy}>
          <LogIn size={20} aria-hidden="true" />
          {busy ? t("Đang xử lý…", "Working…") : t("Đăng nhập", "Sign in")}
        </button>
      </form>
      <p className="auth-divider">
        {t("Chưa có tài khoản?", "Don't have an account?")}
      </p>
      <button
        className="ref-outline full auth-alternative"
        onClick={onRegister}
      >
        <UserRoundPlus size={19} aria-hidden="true" /> {t("Đăng ký", "Sign up")}
      </button>
      <button className="ref-link auth-guest" onClick={onGuest}>
        {t("Tiếp tục học không đăng nhập", "Continue as a guest")}
      </button>
    </AuthFrame>
  );
}
