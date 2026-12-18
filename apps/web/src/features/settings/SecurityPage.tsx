import { useState, type FormEvent } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useLocale } from "../../locale.js";

export function SecurityPage({
  request,
}: {
  request: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
}) {
  const { t } = useLocale();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [revoke, setRevoke] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword !== confirmation) {
      setError(t("Mật khẩu xác nhận chưa khớp.", "Passwords do not match."));
      return;
    }
    setBusy(true);
    try {
      await request("/api/auth/change-password", "POST", {
        currentPassword,
        newPassword,
        revokeOtherSessions: revoke,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setMessage(t("Đã cập nhật mật khẩu.", "Password updated."));
    } catch {
      setError(
        t(
          "Không thể đổi mật khẩu. Kiểm tra mật khẩu hiện tại và thử lại.",
          "Could not change your password. Check your current password and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="content-section security-content">
      <h2>{t("Bảo mật tài khoản", "Account security")}</h2>
      <p className="muted">
        {t(
          "Quản lý mật khẩu và phiên đăng nhập của bạn.",
          "Manage your password and signed-in sessions.",
        )}
      </p>
      <div className="security-layout">
        <div>
          <div className="reference-panel security-panel">
            <div className="security-heading">
              <KeyRound />
              <div>
                <h3>{t("Đổi mật khẩu", "Change password")}</h3>
                <p className="muted">
                  {t(
                    "Xác nhận mật khẩu hiện tại để thay đổi.",
                    "Confirm your current password to make a change.",
                  )}
                </p>
              </div>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="security-success" role="status">
                {message}
              </p>
            )}
            <form className="form-stack" onSubmit={submit}>
              <label>
                {t("Mật khẩu hiện tại", "Current password")}
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </label>
              <label>
                {t("Mật khẩu mới", "New password")}
                <input
                  type="password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </label>
              <label>
                {t("Xác nhận mật khẩu mới", "Confirm new password")}
                <input
                  type="password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </label>
              <label className="security-checkbox">
                <input
                  type="checkbox"
                  checked={revoke}
                  onChange={(event) => setRevoke(event.target.checked)}
                />{" "}
                {t(
                  "Đăng xuất khỏi các thiết bị khác",
                  "Sign out other devices",
                )}
              </label>
              <button className="ref-primary" disabled={busy}>
                {t("Cập nhật mật khẩu", "Update password")}
              </button>
            </form>
          </div>
          <div className="reference-panel security-panel">
            <div className="security-heading">
              <ShieldCheck />
              <div>
                <h3>{t("Phiên đăng nhập", "Signed-in sessions")}</h3>
                <p className="muted">
                  {t(
                    "Đăng xuất các phiên khác nếu bạn không còn sử dụng thiết bị đó.",
                    "Sign out other sessions if you no longer use those devices.",
                  )}
                </p>
              </div>
            </div>
            <button
              className="ref-outline security-session-action"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                setError("");
                setMessage("");
                void request("/api/auth/revoke-other-sessions", "POST", {})
                  .then(() =>
                    setMessage(
                      t(
                        "Đã đăng xuất khỏi các thiết bị khác.",
                        "Other devices have been signed out.",
                      ),
                    ),
                  )
                  .catch(() =>
                    setError(
                      t(
                        "Không thể đăng xuất các thiết bị khác. Hãy thử lại.",
                        "Could not sign out other devices. Please try again.",
                      ),
                    ),
                  )
                  .finally(() => setBusy(false));
              }}
            >
              {t("Đăng xuất khỏi các thiết bị khác", "Sign out other devices")}
            </button>
          </div>
        </div>
        <aside className="reference-panel security-advice">
          <img src="/images/design/security-shield.webp" alt="" />
          <h3>{t("Bảo vệ tài khoản của bạn", "Protect your account")}</h3>
          <p>
            {t(
              "Chọn mật khẩu riêng cho tài khoản và không chia sẻ mật khẩu với người khác.",
              "Choose a unique password for your account and do not share it.",
            )}
          </p>
          <p>
            {t(
              "Nếu bạn nghi ngờ có người khác truy cập, hãy đổi mật khẩu và đăng xuất các thiết bị khác.",
              "If you suspect unauthorized access, change your password and sign out other devices.",
            )}
          </p>
        </aside>
      </div>
    </section>
  );
}
