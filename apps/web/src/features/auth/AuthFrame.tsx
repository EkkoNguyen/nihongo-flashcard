import type { ReactNode } from "react";
import {
  BookOpen,
  Home,
  Layers3,
  Search,
  CalendarDays,
  BarChart3,
  GraduationCap,
} from "lucide-react";
import "../../guest.css";
import { useLocale } from "../../locale.js";
import { LanguagePicker } from "../../LanguagePicker.js";

export function AuthFrame({
  children,
  onGuest,
  illustration = "login",
}: {
  children: ReactNode;
  onGuest: () => void;
  illustration?:
    | "login"
    | "register"
    | "recovery-request"
    | "recovery-envelope"
    | "recovery-lock";
}) {
  const { t } = useLocale();
  return (
    <div className="reference-app">
      <header className="reference-top">
        <a className="reference-logo" href="/">
          <img className="brand-icon" src="/favicon.svg?v=oboe-d" alt="" /> Oboe
          Journey
        </a>
        <div className="reference-top-actions">
          <LanguagePicker />
          <button className="top-login" onClick={onGuest}>
            {t("Tiếp tục học", "Continue learning")}
          </button>
        </div>
      </header>
      <aside className="reference-sidebar">
        <nav aria-label={t("Điều hướng chính", "Main navigation")}>
          {[Home, Layers3, Search, CalendarDays, BarChart3].map(
            (Icon, index) => (
              <button key={index} onClick={onGuest}>
                <Icon size={23} />
                {
                  [
                    t("Tổng quan", "Overview"),
                    t("Bộ thẻ", "Decks"),
                    t("Khám phá", "Discover"),
                    t("Lịch học", "Schedule"),
                    t("Thống kê", "Statistics"),
                  ][index]
                }
              </button>
            ),
          )}
        </nav>
        <img
          src="/images/design/learner.webp"
          alt=""
          className="reference-learner"
        />
      </aside>
      <main className="reference-main">
        <div className="auth-reference-layout">
          <section className="reference-panel auth-reference-form">
            {children}
          </section>
          <aside className="auth-reference-art">
            <img
              src={
                illustration === "login"
                  ? "/images/design/study-art.webp"
                  : illustration === "register"
                    ? "/images/design/register-reading.webp"
                    : `/images/design/${illustration}.webp`
              }
              alt=""
              width="768"
              height="512"
              decoding="async"
            />
            {(illustration === "login" || illustration === "register") && (
              <div className="auth-benefits">
                <span>
                  <BarChart3 aria-hidden="true" />
                  {t("Học theo lộ trình cá nhân", "Learn at your own pace")}
                </span>
                <span>
                  <BookOpen aria-hidden="true" />
                  {t(
                    "Luyện từ vựng với thẻ ghi nhớ",
                    "Practice with flashcards",
                  )}
                </span>
                <span>
                  <GraduationCap aria-hidden="true" />
                  {t(
                    "Duy trì thói quen học hằng ngày",
                    "Build a daily study habit",
                  )}
                </span>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
