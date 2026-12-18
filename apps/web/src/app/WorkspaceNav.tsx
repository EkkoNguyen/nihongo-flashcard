import {
  Layers3,
  ShieldCheck,
  UserRound,
  CalendarDays,
  BarChart3,
  Home,
  Search,
} from "lucide-react";
import { useLocale } from "../locale.js";
import { LanguagePicker } from "../LanguagePicker.js";
import { AccountMenu } from "../features/settings/AccountMenu.js";

import type { Session } from "../features/auth/AuthEntry.js";
export type View =
  | "home"
  | "decks"
  | "detail"
  | "study"
  | "security"
  | "explore"
  | "profile"
  | "schedule"
  | "stats";

export function WorkspaceNav({
  session,
  busy,
  view,
  setView,
  signOut,
  showCardForm,
}: {
  session: NonNullable<Session>;
  busy: boolean;
  view: View;
  setView: (view: View) => void;
  signOut: () => void;
  showCardForm: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      <header className="workspace-header" inert={showCardForm || undefined}>
        <div className="workspace-logo">
          <img className="brand-icon" src="/favicon.svg?v=oboe-d" alt="" /> Oboe
          Journey
        </div>
        <div className="workspace-actions">
          <LanguagePicker />
          <AccountMenu
            name={session.user.name}
            email={session.user.email}
            busy={busy}
            onNavigate={setView}
            onLogout={signOut}
          />
        </div>
      </header>
      <aside className="sidebar" inert={showCardForm || undefined}>
        <div className="brand">
          <img className="brand-icon" src="/favicon.svg?v=oboe-d" alt="" />
          <span>Oboe Journey</span>
        </div>
        <nav
          className="nav-list"
          aria-label={t("Điều hướng chính", "Main navigation")}
        >
          <button
            className={`nav-item${view === "home" ? " active" : ""}`}
            onClick={() => setView("home")}
          >
            <Home size={21} />
            <span className="desktop-nav-label">
              {t("Tổng quan", "Overview")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Tổng quan", "Overview")}
            </span>
          </button>
          <button
            className={`nav-item${["decks", "detail", "study"].includes(view) ? " active" : ""}`}
            onClick={() => {
              setView("decks");
            }}
          >
            <Layers3 size={18} />
            <span className="desktop-nav-label">
              {t("Bộ thẻ của tôi", "My decks")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Bộ thẻ", "Decks")}
            </span>
          </button>
          <button
            className={`nav-item${view === "explore" ? " active" : ""}`}
            onClick={() => setView("explore")}
          >
            <Search size={21} />
            <span className="desktop-nav-label">
              {t("Khám phá", "Discover")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Khám phá", "Discover")}
            </span>
          </button>
          <button
            className={`nav-item${view === "schedule" ? " active" : ""}`}
            onClick={() => setView("schedule")}
          >
            <CalendarDays size={18} />
            <span className="desktop-nav-label">
              {t("Lịch học", "Schedule")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Lịch", "Schedule")}
            </span>
          </button>
          <button
            className={`nav-item${view === "stats" ? " active" : ""}`}
            onClick={() => setView("stats")}
          >
            <BarChart3 size={18} />
            <span className="desktop-nav-label">
              {t("Thống kê", "Statistics")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Thống kê", "Statistics")}
            </span>
          </button>
          <button
            className={`nav-item nav-utility${view === "profile" ? " active" : ""}`}
            onClick={() => setView("profile")}
          >
            <UserRound size={18} />
            <span className="desktop-nav-label">
              {t("Hồ sơ và cài đặt", "Profile and settings")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Hồ sơ", "Profile")}
            </span>
          </button>
          <button
            className={`nav-item nav-utility${view === "security" ? " active" : ""}`}
            onClick={() => setView("security")}
          >
            <ShieldCheck size={18} />
            <span className="desktop-nav-label">
              {t("Bảo mật", "Security")}
            </span>
            <span className="mobile-nav-label" aria-hidden="true">
              {t("Bảo mật", "Security")}
            </span>
          </button>
        </nav>
        <img
          className="workspace-sidebar-art"
          src="/images/design/learner.webp"
          alt=""
        />
      </aside>
    </>
  );
}
