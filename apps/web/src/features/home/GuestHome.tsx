import { useState, useEffect } from "react";
import { guestSnapshots } from "../study/guestProgressStore.js";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Home,
  Layers3,
  LogIn,
  Play,
  Search,
  X,
} from "lucide-react";
import { localizedBaseDecks } from "@nihongo/shared";
import { GuestStudy } from "../study/GuestStudy.js";
import { CommunityDecks } from "../community/CommunityDecks.js";
import { StudyCopyPrompt } from "../study/StudyCopyPrompt.js";
import { ProgressPage } from "../statistics/ProgressPage.js";
import "../../guest.css";
import { useLocale } from "../../locale.js";
import { LanguagePicker } from "../../LanguagePicker.js";

const guestRequest = async <T,>(path: string): Promise<T> => {
  const settings = {
    goal: 20,
    newLimit: 10,
    days: [0, 1, 2, 3, 4, 5, 6],
    timezone: "Asia/Ho_Chi_Minh",
    inAppReminder: false,
    emailReminder: false,
    reminderTime: "20:00",
    deckPreferences: [],
  };
  if (path === "/api/reviews") return [] as T;
  if (path === "/api/study-settings") return settings as T;
  if (path === "/api/study-plan")
    return {
      goal: settings.goal,
      completed: 0,
      newLimit: settings.newLimit,
      newToday: 0,
      timezone: settings.timezone,
      decks: [],
    } as T;
  throw new Error("Guest data is read-only");
};

type Section = "home" | "discover" | "schedule" | "stats";

export function GuestHome({
  localOnly = false,
  onLink,
  pendingActivation,
  onLogin,
  onRegister,
  onLibrary,
  onSave,
  savedSources,
  onStudy,
  busy = false,
  onProgress,
  error,
  initialSection = "home",
  embedded = false,
  onNavigate,
}: {
  localOnly?: boolean;
  onLogin: (deckId?: string) => void;
  onLink?: (deckId?: string) => void;
  pendingActivation?: boolean;
  onRegister?: (deckId?: string) => void;
  onLibrary?: () => void;
  onSave?: (deckId: string) => void;
  savedSources?: ReadonlySet<string>;
  onStudy?: (deckId: string) => void;
  busy?: boolean;
  onProgress?: (section: "schedule" | "stats") => void;
  error?: string;
  initialSection?: Section;
  embedded?: boolean;
  onNavigate?: (section: "home" | "discover") => void;
}) {
  const { t, locale } = useLocale();
  const [section, setSection] = useState<Section>(initialSection);
  const [selectedId, setSelectedId] = useState("n5");
  const baseDecks = localizedBaseDecks(locale);
  const [study, setStudy] = useState(false);
  const [hasProgress, setHasProgress] = useState(false);
  useEffect(() => {
    if (embedded || study || section !== "home") return;
    let active = true;
    void guestSnapshots().then(
      (items) => {
        if (active) setHasProgress(items.length > 0);
      },
      () => {
        if (active) setHasProgress(false);
      },
    );
    return () => {
      active = false;
    };
  }, [embedded, study, section]);
  const [studyPrompt, setStudyPrompt] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [loginForDeck, setLoginForDeck] = useState(false);
  const ContentElement = embedded ? "div" : "main";
  const navigateSection = (value: "home" | "discover") => {
    if (embedded && onNavigate) onNavigate(value);
    else setSection(value);
  };
  const decks = baseDecks;
  const selected =
    decks.find((deck) => deck.id === selectedId) ?? decks[0] ?? baseDecks[0];
  const navigation = [
    { id: "home" as const, title: t("Tổng quan", "Overview"), icon: Home },
    {
      id: "library" as const,
      title: t("Bộ thẻ của tôi", "My decks"),
      icon: Layers3,
    },
    { id: "discover" as const, title: t("Khám phá", "Discover"), icon: Search },
    {
      id: "schedule" as const,
      title: t("Lịch học", "Schedule"),
      icon: CalendarDays,
    },
    {
      id: "stats" as const,
      title: t("Thống kê", "Statistics"),
      icon: BarChart3,
    },
  ].filter(({ id }) => !localOnly || id === "home" || id === "discover");

  return (
    <div className={embedded ? "embedded-discovery" : "reference-app"}>
      {!embedded && (
        <>
          <header className="reference-top">
            <a className="reference-logo" href="/">
              <img className="brand-icon" src="/favicon.svg?v=oboe-d" alt="" />{" "}
              Oboe Journey
            </a>
            <div className="reference-top-actions">
              <LanguagePicker />
              {!localOnly && (
                <button
                  className="top-login"
                  onClick={() => (onLibrary ? onLibrary() : onLogin())}
                >
                  <LogIn size={19} />{" "}
                  {onLibrary
                    ? t("Bộ thẻ của tôi", "My decks")
                    : t("Đăng nhập", "Sign in")}
                </button>
              )}
            </div>
          </header>
          <aside className="reference-sidebar">
            <nav aria-label={t("Điều hướng chính", "Main navigation")}>
              {navigation.map(({ id, title, icon: Icon }) => (
                <button
                  key={id}
                  className={section === id && !study ? "selected" : ""}
                  onClick={() => {
                    if (id === "library") {
                      if (onLibrary) onLibrary();
                      else {
                        setLoginForDeck(false);
                        setShowLogin(true);
                      }
                      return;
                    }
                    if (onProgress && (id === "schedule" || id === "stats")) {
                      onProgress(id);
                      return;
                    }
                    setSection(id);
                    setStudy(false);
                  }}
                >
                  <Icon size={23} />
                  {title}
                </button>
              ))}
            </nav>
            <img
              src="/images/design/learner.webp"
              alt=""
              className="reference-learner"
            />
          </aside>
        </>
      )}
      <ContentElement
        className={embedded ? "embedded-discovery-main" : "reference-main"}
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {study ? (
          <GuestStudy
            key={selected.id}
            deck={selected}
            guestProgress={!embedded}
            onLink={onLink ? () => onLink(selected.id) : undefined}
            pendingActivation={pendingActivation}
            onBack={() => setStudy(false)}
          />
        ) : section === "discover" ? (
          <CommunityDecks
            localOnly={localOnly}
            guestProgress={!embedded}
            onLogin={onLogin}
            onSave={onSave}
            savedSources={savedSources}
            onStudy={onStudy}
            onLibrary={onLibrary}
            busy={busy}
          />
        ) : section === "schedule" || section === "stats" ? (
          <section className="guest-progress">
            <h1>
              {section === "schedule"
                ? t("Lịch học", "Schedule")
                : t("Thống kê học tập", "Learning statistics")}
            </h1>
            <ProgressPage
              kind={section}
              decks={[]}
              request={guestRequest}
              onOpenDeck={() => {}}
              guest
              onLogin={() => onLogin()}
              onStudyGuest={() => {
                setSection("home");
                setStudy(true);
              }}
            />
          </section>
        ) : (
          <div className="reference-layout">
            <div className="reference-content">
              <h1>
                {section === "home"
                  ? t(
                      "Học tiếng Nhật theo cách của bạn",
                      "Learn Japanese your way",
                    )
                  : t("Khám phá bộ thẻ", "Discover decks")}
              </h1>
              <p className="reference-subtitle">
                {section === "home"
                  ? t(
                      "Học từ vựng, chữ viết và ngữ pháp qua các bộ thẻ được chọn lọc.",
                      "Learn vocabulary, writing and grammar with curated decks.",
                    )
                  : t(
                      "Tìm và học các bộ thẻ cơ bản có sẵn.",
                      "Find and study the available starter decks.",
                    )}
              </p>
              {section === "home" && (
                <div className="reference-actions">
                  <button
                    className="ref-primary"
                    onClick={() => navigateSection("discover")}
                  >
                    <Layers3 size={20} />{" "}
                    {t("Khám phá bộ thẻ", "Discover decks")}{" "}
                    <ChevronRight size={19} />
                  </button>
                  {onLink && (hasProgress || pendingActivation) && (
                    <button className="ref-outline" onClick={() => onLink()}>
                      {pendingActivation
                        ? t("Nhập mã kích hoạt", "Enter activation code")
                        : t("Liên kết email", "Link email")}
                    </button>
                  )}
                </div>
              )}
              {section === "home" && (
                <div className="guest-banner">
                  <BookOpen size={38} />
                  <div>
                    <h2>
                      {t(
                        "Bắt đầu bài học đầu tiên của bạn!",
                        "Start your first lesson!",
                      )}
                    </h2>
                    <p>
                      {localOnly
                        ? t(
                            "Bản học khách lưu tiến độ trên trình duyệt này. Bạn có thể quay lại để học tiếp.",
                            "Guest progress is saved in this browser. Return here to continue studying.",
                          )
                        : onLibrary
                          ? t(
                              "Chọn một bộ thẻ có sẵn và bắt đầu luyện tập.",
                              "Choose a starter deck and begin practicing.",
                            )
                          : t(
                              "Bạn có thể học ngay mà không cần đăng nhập.",
                              "You can start learning without signing in.",
                            )}
                    </p>
                    <span>
                      {t(
                        "Chọn một bộ thẻ › Nhấn Học ngay › Bắt đầu học",
                        "Choose a deck › Select Study now › Start learning",
                      )}
                    </span>
                  </div>
                  <img
                    className="guest-banner-art"
                    src="/images/design/guest-first-lesson.webp"
                    alt=""
                  />
                </div>
              )}
              <div className="base-heading">
                <Layers3 size={27} />
                <div>
                  <h2>
                    {section === "home"
                      ? t("Các bộ thẻ cơ bản nổi bật", "Featured starter decks")
                      : t("Bộ thẻ có sẵn", "Available decks")}{" "}
                    <small>
                      ({decks.length} {t("bộ thẻ", "decks")})
                    </small>
                  </h2>
                  <p>
                    {t(
                      "Chọn bộ thẻ để xem nội dung và bắt đầu luyện tập.",
                      "Choose a deck to preview its cards and start practicing.",
                    )}
                  </p>
                </div>
              </div>
              <div className="base-list">
                {decks.map((deck) => (
                  <article
                    key={deck.id}
                    className={`base-row ${selected.id === deck.id ? "current" : ""}`}
                  >
                    <button
                      className="base-select"
                      onClick={() => setSelectedId(deck.id)}
                    >
                      <span className={`base-icon deck-icon-${deck.id}`}>
                        {deck.id === "n5" ? <BookOpen size={24} /> : deck.icon}
                      </span>
                      <span>
                        <strong>{deck.title}</strong>
                        <small>
                          {deck.cards.length} {t("thẻ", "cards")} |{" "}
                          {deck.description}
                        </small>
                      </span>
                    </button>
                    <button
                      className="ref-teal"
                      disabled={busy}
                      onClick={() => {
                        setSelectedId(deck.id);
                        if (onStudy) setStudyPrompt(true);
                        else setStudy(true);
                      }}
                    >
                      <Play size={16} fill="currentColor" />{" "}
                      {t("Học ngay", "Study now")}
                    </button>
                  </article>
                ))}
                {!decks.length && (
                  <p>
                    {t(
                      "Không tìm thấy bộ thẻ cơ bản phù hợp.",
                      "No matching starter decks found.",
                    )}
                  </p>
                )}
              </div>
            </div>
            <aside className="reference-panel deck-preview">
              {decks.length ? (
                <>
                  <img
                    className="deck-preview-art"
                    src="/images/design/guest-vocabulary.webp"
                    alt=""
                  />
                  <div className={`preview-icon deck-icon-${selected.id}`}>
                    {selected.id === "n5" ? (
                      <BookOpen size={24} />
                    ) : (
                      selected.icon
                    )}
                  </div>
                  <h2>{selected.title}</h2>
                  <p>
                    {selected.cards.length}{" "}
                    {t("thẻ | Bộ thẻ cơ bản", "cards | Starter deck")}
                  </p>
                  <hr />
                  <h3>{t("Giới thiệu", "About")}</h3>
                  <p>{selected.description}</p>
                  <h3>{t("Một số thẻ trong bộ", "Sample cards")}</h3>
                  <div className="preview-list">
                    {selected.cards.slice(0, 3).map((card) => (
                      <div key={card.japanese}>
                        <strong>{card.japanese}</strong>
                        <span>
                          {card.reading} · {card.meaning}
                        </span>
                      </div>
                    ))}
                  </div>
                  <button
                    className="ref-primary full"
                    disabled={busy}
                    onClick={() =>
                      onStudy ? setStudyPrompt(true) : setStudy(true)
                    }
                  >
                    <Play size={19} /> {t("Học ngay", "Study now")}{" "}
                    <ChevronRight size={20} />
                  </button>
                  {!localOnly && (
                    <button
                      className="ref-outline full"
                      onClick={() => {
                        if (onSave) onSave(selected.id);
                        else {
                          setLoginForDeck(true);
                          setShowLogin(true);
                        }
                      }}
                    >
                      {t("Lưu vào thư viện", "Save to library")}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <h2>
                    {t(
                      "Không có bộ thẻ cơ bản phù hợp",
                      "No matching starter deck",
                    )}
                  </h2>
                  <p>
                    {t(
                      "Hãy thử thay đổi bộ lọc hoặc tìm kiếm.",
                      "Try changing your filters or search.",
                    )}
                  </p>
                </>
              )}
            </aside>
          </div>
        )}
      </ContentElement>
      {studyPrompt && onStudy && onLibrary && (
        <StudyCopyPrompt
          onClose={() => setStudyPrompt(false)}
          onLibrary={() => {
            setStudyPrompt(false);
            onLibrary();
          }}
          onPractice={() => {
            setStudyPrompt(false);
            setStudy(true);
          }}
          onSaveAndStudy={() => {
            setStudyPrompt(false);
            onStudy(selected.id);
          }}
        />
      )}
      {showLogin && (
        <div className="modal-backdrop" onClick={() => setShowLogin(false)}>
          <section
            className="modal login-prompt"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-login-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === "Escape") setShowLogin(false);
            }}
          >
            <button
              aria-label={t("Đóng", "Close")}
              className="guest-close"
              onClick={() => setShowLogin(false)}
            >
              <X />
            </button>
            <img
              className="login-prompt-art"
              src="/images/design/save-folder.webp"
              alt=""
            />
            <h2 id="guest-login-title">
              {loginForDeck
                ? t("Lưu bộ thẻ vào thư viện", "Save deck to your library")
                : t("Bộ thẻ của tôi", "My decks")}
            </h2>
            <p>
              {loginForDeck
                ? t(
                    "Đăng nhập để lưu một bản sao bộ thẻ vào thư viện của bạn.",
                    "Sign in to save a copy of this deck to your library.",
                  )
                : t(
                    "Đăng nhập để quản lý bộ thẻ và lưu tiến độ của bạn.",
                    "Sign in to manage your decks and save your progress.",
                  )}
            </p>
            <button
              className="ref-primary full"
              onClick={() => onLogin(loginForDeck ? selected.id : undefined)}
            >
              {t("Đăng nhập", "Sign in")}
            </button>
            {onRegister && (
              <button
                className="ref-outline full"
                disabled={busy}
                onClick={() =>
                  onRegister(loginForDeck ? selected.id : undefined)
                }
              >
                {t("Tạo tài khoản", "Create account")}
              </button>
            )}
            <button
              className="ref-outline full"
              onClick={() => setShowLogin(false)}
            >
              {t("Tiếp tục học không đăng nhập", "Continue as a guest")}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
