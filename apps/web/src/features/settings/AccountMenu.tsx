import { useEffect, useRef, useState } from "react";
import { CalendarDays, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useLocale } from "../../locale.js";

type AccountPage = "profile" | "security" | "schedule";

export function AccountMenu({
  name,
  email,
  busy,
  onNavigate,
  onLogout,
}: {
  name: string;
  email: string;
  busy: boolean;
  onNavigate: (page: AccountPage) => void;
  onLogout: () => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !container.current?.contains(event.target)
      )
        setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const navigate = (page: AccountPage) => {
    setOpen(false);
    onNavigate(page);
  };

  return (
    <div
      className="account-menu"
      ref={container}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        className="workspace-greeting"
        type="button"
        aria-label={t("Menu tài khoản", "Account menu")}
        aria-expanded={open}
        aria-controls={open ? "account-dropdown" : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">
          {name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((s) => s.charAt(0))
            .join("")
            .toUpperCase() || "O"}
        </span>
      </button>
      {open && (
        <div
          id="account-dropdown"
          className="account-dropdown"
          role="group"
          aria-label={t("Tài khoản", "Account")}
        >
          <div className="account-identity">
            <span className="account-identity-icon">
              <UserRound size={21} aria-hidden="true" />
            </span>
            <span>
              <strong>{name}</strong>
              <small>{email}</small>
            </span>
          </div>
          <div className="account-links">
            <button type="button" onClick={() => navigate("profile")}>
              <UserRound size={19} aria-hidden="true" />
              <span>{t("Hồ sơ và cài đặt", "Profile and settings")}</span>
            </button>
            <button type="button" onClick={() => navigate("security")}>
              <ShieldCheck size={19} aria-hidden="true" />
              <span>{t("Bảo mật", "Security")}</span>
            </button>
            <button type="button" onClick={() => navigate("schedule")}>
              <CalendarDays size={19} aria-hidden="true" />
              <span>{t("Lịch học và nhắc nhở", "Schedule and reminders")}</span>
            </button>
            <button
              type="button"
              className="account-signout"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
            >
              <LogOut size={19} aria-hidden="true" />
              <span>{t("Đăng xuất", "Sign out")}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
