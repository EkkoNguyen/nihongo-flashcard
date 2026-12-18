import { useState, type FormEvent } from "react";
import { CalendarDays, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useLocale } from "../../locale.js";
import { LanguagePicker } from "../../LanguagePicker.js";

export function ProfilePage({
  name,
  email,
  emailVerified,
  request,
  onUpdated,
  onSecurity,
  onSchedule,
  onLogout,
}: {
  name: string;
  email: string;
  emailVerified: boolean;
  request: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
  onUpdated: (name: string) => void;
  onSecurity: () => void;
  onSchedule: () => void;
  onLogout: () => void;
}) {
  const { t } = useLocale();
  const [displayName, setDisplayName] = useState(name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed || trimmed.length > 80) {
      setError(
        t(
          "Tên hiển thị phải có từ 1 đến 80 ký tự.",
          "Display name must be 1 to 80 characters.",
        ),
      );
      return;
    }
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      await request("/api/auth/update-user", "POST", { name: trimmed });
      setDisplayName(trimmed);
      onUpdated(trimmed);
      setSaved(true);
    } catch {
      setError(
        t(
          "Không thể cập nhật hồ sơ. Hãy thử lại.",
          "Could not update your profile. Please try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="content-section security-content">
      <p className="muted">
        {t(
          "Quản lý thông tin cá nhân và bảo mật tài khoản của bạn.",
          "Manage your profile and account security.",
        )}
      </p>
      <div className="profile-layout">
        <div className="profile-sections">
          <div className="reference-panel security-panel">
            <div className="security-heading">
              <UserRound />
              <div>
                <h3>{t("Thông tin cá nhân", "Personal information")}</h3>
                <p className="muted">
                  {t(
                    "Thông tin hiển thị trong Oboe Journey.",
                    "Your information displayed in Oboe Journey.",
                  )}
                </p>
              </div>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {saved && (
              <p className="security-success" role="status">
                {t("Đã lưu hồ sơ.", "Profile saved.")}
              </p>
            )}
            <form className="form-stack" onSubmit={submit}>
              <label>
                {t("Tên hiển thị", "Display name")}
                <input
                  value={displayName}
                  required
                  maxLength={80}
                  autoComplete="name"
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    setSaved(false);
                  }}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  readOnly
                  autoComplete="email"
                />
              </label>
              <p className="muted">
                {t(
                  "Email đăng nhập chưa thể thay đổi tại đây.",
                  "Your sign-in email cannot be changed here.",
                )}{" "}
                {emailVerified
                  ? t("Email đã được xác minh.", "Your email is verified.")
                  : t(
                      "Email chưa được xác minh.",
                      "Your email is not verified.",
                    )}
              </p>
              {!emailVerified && (
                <button
                  type="button"
                  className="ref-outline"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    setVerificationMessage("");
                    void request("/api/auth/send-verification-email", "POST", {
                      email,
                      callbackURL: window.location.origin,
                    })
                      .then(() =>
                        setVerificationMessage(
                          t(
                            "Nếu dịch vụ email đã sẵn sàng, hãy kiểm tra hộp thư để xác minh.",
                            "If email delivery is available, check your inbox for the verification link.",
                          ),
                        ),
                      )
                      .catch(() =>
                        setVerificationMessage(
                          t(
                            "Không thể gửi email xác minh. Hãy thử lại sau.",
                            "Could not send the verification email. Please try again later.",
                          ),
                        ),
                      )
                      .finally(() => setBusy(false));
                  }}
                >
                  {t("Gửi email xác minh", "Send verification email")}
                </button>
              )}
              {verificationMessage && (
                <p role="status">{verificationMessage}</p>
              )}
              <button className="ref-primary" disabled={busy}>
                {t("Lưu thay đổi", "Save changes")}
              </button>
            </form>
          </div>
          <div className="reference-panel security-panel">
            <h3>{t("Ngôn ngữ giao diện", "Interface language")}</h3>
            <p className="muted">
              {t(
                "Lựa chọn được lưu trên trình duyệt này.",
                "Your choice is saved in this browser.",
              )}
            </p>
            <LanguagePicker />
          </div>
          <div className="reference-panel security-panel">
            <div className="security-heading">
              <ShieldCheck />
              <div>
                <h3>{t("Bảo mật tài khoản", "Account security")}</h3>
                <p className="muted">
                  {t(
                    "Đổi mật khẩu và quản lý phiên đăng nhập.",
                    "Change your password and manage your sessions.",
                  )}
                </p>
              </div>
            </div>
            <div className="security-actions">
              <button
                type="button"
                className="ref-outline"
                onClick={onSecurity}
              >
                {t("Mở cài đặt bảo mật", "Open security settings")}
              </button>
              <button type="button" className="ref-outline" onClick={onLogout}>
                <LogOut size={18} aria-hidden="true" />
                {t("Đăng xuất", "Sign out")}
              </button>
            </div>
          </div>
        </div>
        <aside
          className="reference-panel profile-summary"
          aria-label={t("Tóm tắt tài khoản", "Account summary")}
        >
          <img
            src="/images/design/profile-reading.webp"
            alt=""
            width="768"
            height="512"
          />
          <div className="profile-identity">
            <span className="profile-avatar">
              <UserRound aria-hidden="true" />
            </span>
            <div>
              <strong>{name}</strong>
              <small>{email}</small>
            </div>
          </div>
          <p className="profile-verification">
            {emailVerified
              ? t("Email đã được xác minh", "Email verified")
              : t("Email chưa được xác minh", "Email not verified")}
          </p>
          <button
            type="button"
            className="profile-shortcut"
            onClick={onSchedule}
          >
            <CalendarDays />{" "}
            {t("Lịch học và nhắc nhở", "Schedule and reminders")}{" "}
            <span aria-hidden="true">›</span>
          </button>
          <button
            type="button"
            className="profile-shortcut"
            onClick={onSecurity}
          >
            <ShieldCheck /> {t("Bảo mật tài khoản", "Account security")}{" "}
            <span aria-hidden="true">›</span>
          </button>
        </aside>
      </div>
    </section>
  );
}
