import {
  Layers3,
  BookOpen,
  Users,
  Bell,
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
  | "learn"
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
  notifications,
  search,
}: {
  session: NonNullable<Session>;
  busy: boolean;
  view: View;
  setView: (view: View) => void;
  signOut: () => void;
  showCardForm: boolean;
  notifications: { id: string; label: string; onOpen: () => void }[];
  search: () => void;
}) {
  const { t } = useLocale();
  const items = [
    ["home", Home, t("Hôm nay", "Today")],
    ["learn", BookOpen, t("Học tập", "Study")],
    ["decks", Layers3, t("Thư viện", "Library")],
    ["explore", Users, t("Cộng đồng", "Community")],
    ["schedule", CalendarDays, t("Lịch học", "Schedule")],
    ["stats", BarChart3, t("Thống kê", "Statistics")],
  ] as const;
  return (
    <>
      <header className="workspace-header" inert={showCardForm || undefined}>
        <div className="workspace-logo">
          <img className="brand-icon" src="/favicon.svg?v=oboe-d" alt="" /> Oboe
          Journey
        </div>
        <div className="workspace-actions">
          <button
            className="j-tool"
            aria-label={t("Tìm trong thư viện", "Search library")}
            onClick={search}
          >
            <Search size={20} />
          </button>
          <details
            className="j-bell"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                e.currentTarget.open = false;
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.currentTarget.open = false;
                e.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary
              aria-label={t("Thông báo", "Notifications")}
              className="j-tool"
            >
              <Bell size={20} />
              {notifications.length > 0 && <i />}
            </summary>
            <div className="j-box">
              <h2>{t("Thông báo", "Notifications")}</h2>
              {!notifications.length && (
                <p>{t("Chưa có thông báo", "No notifications yet")}</p>
              )}
              {notifications.map((item) => (
                <button
                  key={item.id}
                  onClick={(e) => {
                    e.currentTarget.closest("details")?.removeAttribute("open");
                    item.onOpen();
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </details>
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
          {items.map(([key, Icon, label]) => {
            const current =
              key === view ||
              (view === "detail" && key === "decks") ||
              (view === "study" && key === "learn");
            return (
              <button
                key={key}
                type="button"
                aria-current={current ? "page" : undefined}
                onClick={() => setView(key)}
              >
                <Icon size={19} />
                <span>{label}</span>
              </button>
            );
          })}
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
