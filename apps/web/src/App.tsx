import { useEffect, useState, type FormEvent } from "react";
import {
  BookOpen,
  Layers3,
  Plus,
  ChevronLeft,
  Pencil,
  Trash2,
  ShieldCheck,
  UserRound,
  CalendarDays,
  BarChart3,
  Home,
  Search,
} from "lucide-react";
import {
  parseVocabularyInput,
  type Deck,
  type VocabularyCard,
} from "@nihongo/shared";
import { GuestHome } from "./GuestHome.js";
import { GuestStudy, type Mode } from "./GuestStudy.js";
import { LoginPage } from "./LoginPage.js";
import { RegisterPage } from "./RegisterPage.js";
import { SecurityPage } from "./SecurityPage.js";
import { PasswordRecovery } from "./PasswordRecovery.js";
import { AudioInput } from "./AudioInput.js";
import { ProfilePage } from "./ProfilePage.js";
import { DeckOverview } from "./DeckOverview.js";
import { useLocale } from "./locale.js";
import { LanguagePicker } from "./LanguagePicker.js";
import { AccountMenu } from "./AccountMenu.js";
import { ProgressPage } from "./ProgressPage.js";
import { StudyReminder } from "./StudyReminder.js";
import { ImportCards } from "./ImportCards.js";
import type { RemoteStudySession } from "./studyResume.js";

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
const copyPath = (id: string) =>
  id.startsWith("community:")
    ? `/api/public-decks/${encodeURIComponent(id.slice("community:".length))}/copy`
    : `/api/base-decks/${encodeURIComponent(id)}/copy`;

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const en =
    typeof document !== "undefined" && document.documentElement.lang === "en";
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      en
        ? "Could not connect to the server. Check the API."
        : "Không kết nối được máy chủ. Hãy kiểm tra API.",
    );
  }
  if (!response.ok) {
    const authError =
      path === "/api/auth/sign-up/email" && response.status === 422
        ? ((await response.json().catch(() => null)) as {
            code?: unknown;
          } | null)
        : null;
    throw Object.assign(
      new Error(
        authError?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
          ? en
            ? "This email already has an account. Sign in or reset your password."
            : "Email này đã có tài khoản. Hãy đăng nhập hoặc đặt lại mật khẩu."
          : response.status === 401
            ? path.startsWith("/api/auth/sign-in")
              ? en
                ? "Incorrect email or password."
                : "Email hoặc mật khẩu chưa đúng."
              : en
                ? "Your session has expired. Please sign in again."
                : "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại."
            : en
              ? "Could not complete the action. Please try again."
              : "Không thể hoàn thành thao tác. Vui lòng thử lại.",
      ),
      { status: response.status },
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

type Session = {
  user: { id: string; name: string; email: string; emailVerified: boolean };
} | null;
type View =
  | "home"
  | "decks"
  | "detail"
  | "study"
  | "security"
  | "explore"
  | "profile"
  | "schedule"
  | "stats";
type CardForm = {
  cardType?: "vocabulary" | "kanji" | "grammar";
  cloze?: string;
  tags?: string[];
  distractors?: string[];
  japanese: string;
  meaning: string;
  reading: string;
  example?: string;
  translation?: string;
  notes?: string;
};
const emptyCard: CardForm = {
  cardType: "vocabulary",
  cloze: "",
  japanese: "",
  meaning: "",
  reading: "",
  example: "",
  translation: "",
  notes: "",
};

export default function App() {
  const { t, locale } = useLocale();
  const [session, setSession] = useState<Session>(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState<
    "sign-in" | "sign-up" | "forgot" | "reset"
  >(() =>
    typeof window !== "undefined" &&
    window.location.pathname === "/reset-password"
      ? "reset"
      : "sign-in",
  );
  const [showGuest, setShowGuest] = useState(
    () =>
      typeof window === "undefined" ||
      window.location.pathname !== "/reset-password",
  );
  const [pendingDeckId, setPendingDeckId] = useState<string>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selected, setSelected] = useState<Deck | null>(null);
  const [cards, setCards] = useState<VocabularyCard[]>([]);
  const [view, setView] = useState<View>("decks");
  const [initialStudyMode, setInitialStudyMode] = useState<Mode>();
  const [deckTitle, setDeckTitle] = useState("");
  const [deckLevel, setDeckLevel] = useState<
    NonNullable<Deck["jlptLevel"]> | ""
  >("");
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const [cardForm, setCardForm] = useState<CardForm>(emptyCard);
  const [editingCard, setEditingCard] = useState<VocabularyCard | null>(null);
  const [showDeckForm, setShowDeckForm] = useState(false);
  const [showPublish, setShowPublish] = useState(false);
  const [shareAuthor, setShareAuthor] = useState(false);
  const [showCardForm, setShowCardForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [tagText, setTagText] = useState("");
  const [distractorText, setDistractorText] = useState("");

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);
  useEffect(() => {
    request<Session>("/api/auth/get-session")
      .then(setSession)
      .catch(() =>
        setError(
          t(
            "Không kết nối được máy chủ. Hãy kiểm tra API.",
            "Could not connect to the server. Check the API.",
          ),
        ),
      )
      .finally(() => setLoading(false));
  }, [t]);
  useEffect(() => {
    if (session)
      request<Deck[]>("/api/decks")
        .then(setDecks)
        .catch((e: Error) => setError(e.message));
  }, [session]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("Đã xảy ra lỗi.", "An error occurred."),
      );
    } finally {
      setBusy(false);
    }
  };
  const signOut = () =>
    void run(async () => {
      await request("/api/auth/sign-out", "POST", {});
      setSession(null);
      setShowGuest(true);
      setDecks([]);
      setView("decks");
    });
  const authenticate = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await request(
        `/api/auth/${authMode}/email`,
        "POST",
        authMode === "sign-up"
          ? { name, email, password }
          : { email, password },
      );
      const currentSession = await request<Session>("/api/auth/get-session");
      setSession(currentSession);
      if (pendingDeckId && currentSession) {
        const deck = await request<Deck>(
          copyPath(pendingDeckId),
          "POST",
          pendingDeckId.startsWith("community:") ? undefined : { locale },
        );
        const copiedCards = await request<VocabularyCard[]>(
          `/api/decks/${deck.id}/cards`,
        );
        setSelected(deck);
        setCards(copiedCards);
        setView("detail");
        setPendingDeckId(undefined);
      }
      setPassword("");
    });
  };
  const openDeck = (deck: Deck) =>
    void run(async () => {
      setInitialStudyMode(undefined);
      const data = await request<VocabularyCard[]>(
        `/api/decks/${deck.id}/cards`,
      );
      setSelected(deck);
      setCards(data);
      setView("detail");
    });
  const copyDeck = (deckId: string, study: boolean) =>
    void run(async () => {
      setInitialStudyMode(undefined);
      const deck = await request<Deck>(
        copyPath(deckId),
        "POST",
        deckId.startsWith("community:") ? undefined : { locale },
      );
      const copiedCards = await request<VocabularyCard[]>(
        `/api/decks/${deck.id}/cards`,
      );
      setDecks((previous) => [deck, ...previous]);
      setSelected(deck);
      setCards(copiedCards);
      setView(study ? "study" : "detail");
    });
  const changeVisibility = (
    deck: Deck,
    visibility: "public" | "private",
    showAuthor = false,
  ) =>
    void run(async () => {
      const updated = await request<Deck>(
        `/api/decks/${deck.id}/visibility`,
        "PATCH",
        { visibility, showAuthor },
      );
      setSelected(updated);
      setDecks((items) =>
        items.map((item) => (item.id === updated.id ? updated : item)),
      );
      setShowPublish(false);
    });
  const saveDeck = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const deck = await request<Deck>(
        editingDeck ? `/api/decks/${editingDeck.id}` : "/api/decks",
        editingDeck ? "PATCH" : "POST",
        { title: deckTitle, jlptLevel: deckLevel || null },
      );
      setDecks((previous) =>
        editingDeck
          ? previous.map((item) => (item.id === deck.id ? deck : item))
          : [deck, ...previous],
      );
      if (selected?.id === deck.id) setSelected(deck);
      setShowDeckForm(false);
      setEditingDeck(null);
      setDeckTitle("");
      setDeckLevel("");
    });
  };
  const saveCard = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const tags = [
      ...new Set(
        tagText
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ];
    if (tags.length > 20 || tags.some((tag) => tag.length > 40)) {
      setError(
        t(
          "Tối đa 20 tags, mỗi tag không quá 40 ký tự.",
          "Use at most 20 tags, each no longer than 40 characters.",
        ),
      );
      return;
    }
    const distractors =
      cardForm.cardType === "grammar"
        ? distractorText
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean)
        : [];
    if (distractors.length && distractors.length !== 3) {
      setError(
        t(
          "Nhập ba phương án sai, mỗi phương án trên một dòng.",
          "Enter three incorrect choices, one per line.",
        ),
      );
      return;
    }
    if (!parseVocabularyInput({ ...cardForm, tags, distractors })) {
      setError(
        t(
          "Kiểm tra nội dung thẻ. Câu điền khuyết cần một đáp án trong {{ }} và các phương án sai phải khác nhau.",
          "Check the card. Cloze sentences need one answer in {{ }} and distinct incorrect choices.",
        ),
      );
      return;
    }
    const addAnother =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "another";
    void run(async () => {
      const path = `/api/decks/${selected.id}/cards`;
      const card = await request<VocabularyCard>(
        editingCard ? `${path}/${editingCard.id}` : path,
        editingCard ? "PATCH" : "POST",
        { ...cardForm, tags, distractors },
      );
      setCards((previous) =>
        editingCard
          ? previous.map((item) => (item.id === card.id ? card : item))
          : [...previous, card],
      );
      setEditingCard(card);
      if (audioFile) {
        const data = new FormData();
        data.append("file", audioFile);
        const response = await fetch(`${baseUrl}${path}/${card.id}/audio`, {
          method: "POST",
          credentials: "include",
          body: data,
        });
        if (!response.ok)
          throw new Error(
            t(
              "Thẻ đã được lưu nhưng không thể lưu audio. Hãy thử lại.",
              "The card was saved, but audio could not be saved. Please try again.",
            ),
          );
        setCards((previous) =>
          previous.map((item) =>
            item.id === card.id ? { ...item, hasAudio: true } : item,
          ),
        );
      }
      if (imageFile) {
        const data = new FormData();
        data.append("file", imageFile);
        const response = await fetch(`${baseUrl}${path}/${card.id}/image`, {
          method: "POST",
          credentials: "include",
          body: data,
        });
        if (!response.ok)
          throw new Error(
            t(
              "Thẻ đã được lưu nhưng không thể lưu hình ảnh. Hãy chọn PNG, JPEG hoặc WebP tối đa 5 MB rồi thử lại.",
              "The card was saved, but the image could not be saved. Choose a PNG, JPEG or WebP up to 5 MB and try again.",
            ),
          );
        setCards((previous) =>
          previous.map((item) =>
            item.id === card.id ? { ...item, hasImage: true } : item,
          ),
        );
      }
      setShowCardForm(addAnother);
      setEditingCard(null);
      setCardForm(emptyCard);
      setAudioFile(null);
      setImageFile(null);
      setTagText("");
      setDistractorText("");
    });
  };
  const removeDeck = (deck: Deck) => {
    if (
      !window.confirm(
        t(
          `Xóa bộ thẻ “${deck.title}” cùng các thẻ bên trong?`,
          `Delete “${deck.title}” and all its cards?`,
        ),
      )
    )
      return;
    void run(async () => {
      await request(`/api/decks/${deck.id}`, "DELETE");
      setDecks((previous) => previous.filter((item) => item.id !== deck.id));
      setSelected(null);
      setView("decks");
    });
  };
  const removeCard = (card: VocabularyCard) => {
    if (
      !selected ||
      !window.confirm(
        t(`Xóa thẻ “${card.japanese}”?`, `Delete “${card.japanese}”?`),
      )
    )
      return;
    void run(async () => {
      await request(`/api/decks/${selected.id}/cards/${card.id}`, "DELETE");
      setCards((previous) => previous.filter((item) => item.id !== card.id));
    });
  };

  if (loading)
    return (
      <main className="auth-page">
        <p role="status">{t("Đang tải…", "Loading…")}</p>
      </main>
    );
  if ((authMode === "forgot" || authMode === "reset") && !showGuest)
    return (
      <PasswordRecovery
        key={authMode}
        mode={authMode}
        request={request}
        onGuest={() => {
          setAuthMode("sign-in");
          setShowGuest(true);
          window.history.replaceState({}, "", "/");
        }}
        onLogin={() => {
          setSession(null);
          setAuthMode("sign-in");
          window.history.replaceState({}, "", "/");
        }}
        onForgot={() => setAuthMode("forgot")}
      />
    );
  if (!session && showGuest)
    return (
      <GuestHome
        onLogin={(deckId) => {
          setError("");
          setAuthMode("sign-in");
          setPendingDeckId(deckId);
          setShowGuest(false);
        }}
        onRegister={(deckId) => {
          setError("");
          setAuthMode("sign-up");
          setPendingDeckId(deckId);
          setShowGuest(false);
        }}
      />
    );
  if (!session) {
    const authProps = {
      email,
      password,
      error,
      busy,
      onEmail: setEmail,
      onPassword: setPassword,
      onSubmit: authenticate,
      onGuest: () => {
        setError("");
        setShowGuest(true);
      },
    };
    return authMode === "sign-in" ? (
      <LoginPage
        {...authProps}
        onForgot={() => setAuthMode("forgot")}
        onRegister={() => {
          setError("");
          setAuthMode("sign-up");
        }}
      />
    ) : (
      <RegisterPage
        {...authProps}
        name={name}
        onName={setName}
        onLogin={() => {
          setError("");
          setAuthMode("sign-in");
        }}
      />
    );
  }

  return (
    <div className="app-shell">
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
              setSelected(null);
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
      <main className="main-content" inert={showCardForm || undefined}>
        {view !== "home" &&
          view !== "explore" &&
          view !== "study" &&
          view !== "detail" && (
            <header className="topbar">
              <div>
                <p className="eyebrow">Oboe Journey</p>
                <h1>
                  {view === "schedule"
                    ? t("Lịch học", "Schedule")
                    : view === "stats"
                      ? t("Thống kê học tập", "Learning statistics")
                      : view === "profile"
                        ? t("Hồ sơ và cài đặt", "Profile and settings")
                        : view === "security"
                          ? t("Bảo mật tài khoản", "Account security")
                          : view === "decks"
                            ? t("Bộ thẻ của tôi", "My decks")
                            : selected?.title}
                </h1>
              </div>
            </header>
          )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {(view === "home" || view === "explore") && (
          <GuestHome
            key={view}
            embedded
            initialSection={view === "home" ? "home" : "discover"}
            onNavigate={(section) =>
              setView(section === "home" ? "home" : "explore")
            }
            onLogin={() => {}}
            onLibrary={() => setView("decks")}
            onSave={(deckId) => copyDeck(deckId, false)}
            onStudy={(deckId) => copyDeck(deckId, true)}
            busy={busy}
          />
        )}
        {view !== "study" && view !== "schedule" && (
          <StudyReminder
            request={request}
            refreshKey={view}
            onOpen={() => setView("schedule")}
          />
        )}
        {view === "security" && <SecurityPage request={request} />}
        {(view === "schedule" || view === "stats") && (
          <ProgressPage
            kind={view}
            decks={decks}
            request={request}
            onOpenDeck={openDeck}
          />
        )}
        {view === "profile" && (
          <ProfilePage
            name={session.user.name}
            email={session.user.email}
            emailVerified={session.user.emailVerified}
            request={request}
            onUpdated={(name) =>
              setSession((current) =>
                current
                  ? { ...current, user: { ...current.user, name } }
                  : current,
              )
            }
            onSecurity={() => setView("security")}
            onSchedule={() => setView("schedule")}
            onLogout={signOut}
          />
        )}
        {view === "decks" && (
          <DeckOverview
            decks={decks}
            request={request}
            onDiscover={() => setView("explore")}
            onCreate={() => {
              setEditingDeck(null);
              setDeckTitle("");
              setDeckLevel("");
              setShowDeckForm(true);
            }}
            onOpen={openDeck}
            onStudy={(deck, mode) =>
              void run(async () => {
                const data = await request<VocabularyCard[]>(
                  `/api/decks/${deck.id}/cards`,
                );
                setSelected(deck);
                setCards(data);
                setInitialStudyMode(mode);
                setView("study");
              })
            }
            onImport={(deck) =>
              void run(async () => {
                const data = await request<VocabularyCard[]>(
                  `/api/decks/${deck.id}/cards`,
                );
                setSelected(deck);
                setCards(data);
                setView("detail");
                setShowImport(true);
              })
            }
            onEdit={(deck) => {
              setEditingDeck(deck);
              setDeckTitle(deck.title);
              setDeckLevel(deck.jlptLevel ?? "");
              setShowDeckForm(true);
            }}
            onDelete={removeDeck}
          />
        )}
        {view === "detail" && selected && (
          <section className="content-section">
            <button className="back-button" onClick={() => setView("decks")}>
              <ChevronLeft size={18} /> {t("Bộ thẻ của tôi", "My decks")}
            </button>
            <div className="section-heading">
              <div>
                <h2>{selected.title}</h2>
                <p className="muted">
                  {cards.length} {t("thẻ từ vựng", "cards")}
                </p>
              </div>
              <div className="actions">
                <button
                  className="button secondary"
                  onClick={() => {
                    setEditingCard(null);
                    setCardForm(emptyCard);
                    setTagText("");
                    setDistractorText("");
                    setImageFile(null);
                    setAudioFile(null);
                    setShowCardForm(true);
                  }}
                >
                  <Plus size={18} /> {t("Thêm thẻ", "Add card")}
                </button>
                <button
                  className="button primary"
                  disabled={!cards.length}
                  onClick={() => {
                    setView("study");
                  }}
                >
                  {t("Ôn tập", "Study")}
                </button>
                <button
                  className="button secondary"
                  onClick={() => setShowImport(true)}
                >
                  {t("Nhập CSV", "Import CSV")}
                </button>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    if (selected.visibility !== "public") {
                      setError("");
                      setShareAuthor(false);
                      setShowPublish(true);
                      return;
                    }
                    if (
                      !window.confirm(
                        t(
                          "Ngừng công khai bộ thẻ này? Các bản sao đã tải sẽ vẫn thuộc người tải.",
                          "Unpublish this deck? Downloaded copies remain with their owners.",
                        ),
                      )
                    )
                      return;
                    changeVisibility(selected, "private");
                  }}
                >
                  {selected.visibility === "public"
                    ? t("Ngừng công khai", "Unpublish")
                    : t("Công khai bộ thẻ", "Publish deck")}
                </button>
              </div>
            </div>
            {cards.length === 0 ? (
              <div className="empty-state">
                <BookOpen size={28} />
                <h3>{t("Chưa có thẻ nào", "No cards yet")}</h3>
                <p>
                  {t(
                    "Thêm từ vựng đầu tiên để bắt đầu ôn tập.",
                    "Add your first card to start studying.",
                  )}
                </p>
                <button
                  className="button secondary"
                  onClick={() => setShowCardForm(true)}
                >
                  {t("Thêm thẻ", "Add card")}
                </button>
              </div>
            ) : (
              <div className="word-list">
                {cards.map((card) => (
                  <article className="word-row" key={card.id}>
                    <div>
                      <strong className="japanese">{card.japanese}</strong>
                      {card.reading && (
                        <span className="reading">{card.reading}</span>
                      )}
                    </div>
                    <p>{card.meaning}</p>
                    <div className="card-actions">
                      <button
                        className="icon-button"
                        aria-label={t(
                          `Sửa ${card.japanese}`,
                          `Edit ${card.japanese}`,
                        )}
                        onClick={() => {
                          setEditingCard(card);
                          setCardForm(card);
                          setTagText((card.tags ?? []).join(", "));
                          setDistractorText(
                            (card.distractors ?? []).join("\n"),
                          );
                          setImageFile(null);
                          setAudioFile(null);
                          setShowCardForm(true);
                        }}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        className="icon-button danger"
                        aria-label={t(
                          `Xóa ${card.japanese}`,
                          `Delete ${card.japanese}`,
                        )}
                        onClick={() => removeCard(card)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {view === "study" && selected && (
          <GuestStudy
            initialMode={initialStudyMode}
            deck={{
              id: selected.id,
              title: selected.title,
              description: "",
              icon: "",
              cards: cards.map((card) => ({
                ...card,
                imageUrl: card.hasImage
                  ? `${baseUrl}/api/decks/${card.deckId}/cards/${card.id}/image`
                  : undefined,
                audioUrl: card.hasAudio
                  ? `${baseUrl}/api/decks/${card.deckId}/cards/${card.id}/audio`
                  : undefined,
              })),
            }}
            onBack={() => {
              setInitialStudyMode(undefined);
              setView("detail");
            }}
            resumeKey={`kotoba.study.${session.user.id}.${selected.id}`}
            remoteSession={{
              load: () =>
                request<RemoteStudySession | null>(
                  `/api/decks/${selected.id}/session`,
                ),
              start: (mode, cards) =>
                request<RemoteStudySession>(
                  `/api/decks/${selected.id}/session`,
                  "POST",
                  { mode, cards },
                ),
              pending: async (value) => {
                await request(
                  `/api/decks/${selected.id}/session/pending`,
                  "POST",
                  value,
                );
              },
            }}
            onLoadQueue={(mode, extra) =>
              request<string[]>(
                `/api/decks/${selected.id}/queue?mode=${encodeURIComponent(mode)}${extra ? "&extra=true" : ""}`,
              )
            }
            onRate={async (cardId, mode, rating, eventId, durationMs) => {
              await request(
                `/api/decks/${selected.id}/cards/${cardId}/reviews`,
                "POST",
                { mode, rating, eventId, durationMs },
              );
            }}
          />
        )}
      </main>
      {showImport && selected && (
        <ImportCards
          deckId={selected.id}
          request={request}
          onClose={() => setShowImport(false)}
          onImported={async () => {
            const nextCards = await request<VocabularyCard[]>(
              `/api/decks/${selected.id}/cards`,
            );
            setCards(nextCards);
          }}
        />
      )}
      {showPublish && selected && (
        <div className="modal-backdrop">
          <section
            className="modal publish-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !busy) setShowPublish(false);
            }}
          >
            <h2 id="publish-title">{t("Chia sẻ bộ thẻ", "Share deck")}</h2>
            <p>
              {t(
                "Từ, nghĩa, cách đọc, ví dụ, ghi chú và tags sẽ hiển thị công khai. Audio và hình ảnh cá nhân không được chia sẻ. Bộ thẻ cần có 1–200 thẻ.",
                "Words, meanings, readings, examples, notes and tags will be public. Personal audio and images are not shared. The deck must contain 1–200 cards.",
              )}
            </p>
            <label className="publish-author">
              <input
                type="checkbox"
                checked={shareAuthor}
                onChange={(event) => setShareAuthor(event.target.checked)}
              />{" "}
              <span>
                {t(
                  "Hiển thị tên hồ sơ của tôi với tư cách tác giả",
                  "Show my profile name as the author",
                )}
              </span>
            </label>
            <p className="muted">
              {t(
                "Nếu không chọn, bộ thẻ sẽ hiển thị là ẩn danh.",
                "If unchecked, the deck is shown anonymously.",
              )}
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="actions">
              <button
                type="button"
                className="ref-outline"
                onClick={() => setShowPublish(false)}
                disabled={busy}
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                type="button"
                className="ref-primary"
                onClick={() =>
                  changeVisibility(selected, "public", shareAuthor)
                }
                disabled={busy}
              >
                {t("Công khai bộ thẻ", "Publish deck")}
              </button>
            </div>
          </section>
        </div>
      )}
      {showDeckForm && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="deck-form-title"
          >
            <h2 id="deck-form-title">
              {editingDeck
                ? t("Sửa bộ thẻ", "Edit deck")
                : t("Tạo bộ thẻ", "Create deck")}
            </h2>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <form className="form-stack" onSubmit={saveDeck}>
              <label>
                {t("Tên bộ thẻ", "Deck name")}
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={deckTitle}
                  onChange={(e) => setDeckTitle(e.target.value)}
                />
              </label>
              <label>
                {t("Trình độ JLPT (không bắt buộc)", "JLPT level (optional)")}
                <select
                  value={deckLevel}
                  onChange={(event) =>
                    setDeckLevel(event.target.value as typeof deckLevel)
                  }
                >
                  <option value="">
                    {t("Chưa phân loại", "Not specified")}
                  </option>
                  {["N5", "N4", "N3", "N2", "N1"].map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
              </label>
              <div className="actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setShowDeckForm(false)}
                >
                  {t("Hủy", "Cancel")}
                </button>
                <button className="button primary" disabled={busy}>
                  {t("Lưu bộ thẻ", "Save deck")}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {showCardForm && (
        <div className="modal-backdrop card-editor-backdrop">
          <section
            className="modal card-editor-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="card-form-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !busy) setShowCardForm(false);
            }}
          >
            <h2 id="card-form-title">
              {editingCard
                ? t("Chỉnh sửa thẻ", "Edit card")
                : t("Tạo thẻ mới", "Create card")}
            </h2>
            <p className="muted">
              {t(
                `Thêm hoặc chỉnh sửa thẻ trong bộ ${selected?.title}.`,
                `Add or edit cards in ${selected?.title}.`,
              )}
            </p>
            <div className="card-editor-context">
              <Layers3 size={20} />
              <span>
                {t("Bộ thẻ", "Deck")}: <strong>{selected?.title}</strong>
              </span>
              <span>
                {cards.length} {t("thẻ", "cards")}
              </span>
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="card-editor-grid">
              <form className="form-stack" onSubmit={saveCard}>
                <label>
                  {t("Loại thẻ", "Card type")}
                  <select
                    value={cardForm.cardType ?? "vocabulary"}
                    onChange={(e) =>
                      setCardForm({
                        ...cardForm,
                        cardType: e.target.value as NonNullable<
                          CardForm["cardType"]
                        >,
                      })
                    }
                  >
                    <option value="vocabulary">
                      {t("Từ vựng", "Vocabulary")}
                    </option>
                    <option value="kanji">Kanji</option>
                    <option value="grammar">{t("Ngữ pháp", "Grammar")}</option>
                  </select>
                </label>
                {cardForm.cardType === "grammar" && (
                  <label>
                    {t(
                      "Câu điền khuyết (đặt đáp án trong {{ }})",
                      "Cloze sentence (put the answer inside {{ }})",
                    )}
                    <input
                      maxLength={2000}
                      placeholder={t(
                        "Ví dụ: 毎日{{勉強}}します。",
                        "Example: 毎日{{勉強}}します。",
                      )}
                      value={cardForm.cloze ?? ""}
                      onChange={(e) =>
                        setCardForm({ ...cardForm, cloze: e.target.value })
                      }
                    />
                    <small>
                      {t(
                        "Ví dụ: 毎日{{勉強}}します。 Để trống nếu chưa cần luyện điền khuyết.",
                        "Example: 毎日{{勉強}}します。 Leave blank if cloze practice is not needed.",
                      )}
                    </small>
                  </label>
                )}
                {cardForm.cardType === "grammar" && (
                  <label>
                    {t(
                      "Ba phương án sai (mỗi dòng một phương án, không bắt buộc)",
                      "Three incorrect choices (one per line, optional)",
                    )}
                    <textarea
                      rows={3}
                      maxLength={603}
                      value={distractorText}
                      onChange={(event) =>
                        setDistractorText(event.target.value)
                      }
                    />
                    <small>
                      {t(
                        "Thêm ba phương án để luyện trắc nghiệm; để trống để luyện bằng cách nhập đáp án.",
                        "Add three choices for multiple choice; leave blank for typed answers.",
                      )}
                    </small>
                  </label>
                )}
                <label>
                  {t("Từ tiếng Nhật", "Japanese word")}
                  <input
                    autoFocus
                    required
                    maxLength={200}
                    value={cardForm.japanese}
                    onChange={(e) =>
                      setCardForm({ ...cardForm, japanese: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t("Cách đọc", "Reading")}{" "}
                  <span className="muted">
                    {t("(không bắt buộc)", "(optional)")}
                  </span>
                  <input
                    maxLength={200}
                    value={cardForm.reading}
                    onChange={(e) =>
                      setCardForm({ ...cardForm, reading: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t("Nghĩa", "Meaning")}
                  <input
                    required
                    maxLength={1000}
                    value={cardForm.meaning}
                    onChange={(e) =>
                      setCardForm({ ...cardForm, meaning: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t("Ví dụ tiếng Nhật", "Japanese example")}
                  <input
                    maxLength={2000}
                    value={cardForm.example ?? ""}
                    onChange={(e) =>
                      setCardForm({ ...cardForm, example: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t("Dịch nghĩa ví dụ", "Example translation")}
                  <input
                    maxLength={2000}
                    value={cardForm.translation ?? ""}
                    onChange={(e) =>
                      setCardForm({ ...cardForm, translation: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t("Ghi chú", "Notes")}
                  <input
                    maxLength={2000}
                    value={cardForm.notes ?? ""}
                    onChange={(e) =>
                      setCardForm({ ...cardForm, notes: e.target.value })
                    }
                  />
                </label>
                <label>
                  {t(
                    "Thẻ (tags), ngăn cách bằng dấu phẩy",
                    "Tags, separated by commas",
                  )}
                  <input
                    value={tagText}
                    maxLength={819}
                    onChange={(event) => setTagText(event.target.value)}
                    placeholder={t(
                      "Ví dụ: danh từ, học tập",
                      "For example: noun, study",
                    )}
                  />
                </label>
                <label>
                  {t(
                    "Hình ảnh (PNG, JPEG hoặc WebP, tối đa 5 MB)",
                    "Image (PNG, JPEG or WebP, up to 5 MB)",
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) =>
                      setImageFile(event.target.files?.[0] ?? null)
                    }
                  />
                </label>
                {editingCard?.hasImage && selected && (
                  <div>
                    <img
                      className="card-image-preview"
                      src={`${baseUrl}/api/decks/${selected.id}/cards/${editingCard.id}/image`}
                      alt={t("Hình ảnh của thẻ", "Card image")}
                    />
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => {
                        if (
                          !window.confirm(
                            t(
                              "Xóa hình ảnh của thẻ này?",
                              "Delete this card's image?",
                            ),
                          )
                        )
                          return;
                        void run(async () => {
                          await request(
                            `/api/decks/${selected.id}/cards/${editingCard.id}/image`,
                            "DELETE",
                          );
                          setEditingCard({ ...editingCard, hasImage: false });
                          setCards((previous) =>
                            previous.map((item) =>
                              item.id === editingCard.id
                                ? { ...item, hasImage: false }
                                : item,
                            ),
                          );
                        });
                      }}
                    >
                      {t("Xóa hình ảnh", "Delete image")}
                    </button>
                  </div>
                )}
                <AudioInput
                  file={audioFile}
                  onChange={setAudioFile}
                  existingUrl={
                    editingCard?.hasAudio && selected
                      ? `${baseUrl}/api/decks/${selected.id}/cards/${editingCard.id}/audio`
                      : undefined
                  }
                  onDeleteExisting={
                    editingCard?.hasAudio && selected
                      ? () => {
                          if (
                            !window.confirm(
                              t(
                                "Xóa audio của thẻ này?",
                                "Delete this card's audio?",
                              ),
                            )
                          )
                            return;
                          void run(async () => {
                            await request(
                              `/api/decks/${selected.id}/cards/${editingCard.id}/audio`,
                              "DELETE",
                            );
                            setEditingCard({ ...editingCard, hasAudio: false });
                            setCards((previous) =>
                              previous.map((item) =>
                                item.id === editingCard.id
                                  ? { ...item, hasAudio: false }
                                  : item,
                              ),
                            );
                          });
                        }
                      : undefined
                  }
                />
                <div className="actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setShowCardForm(false)}
                  >
                    {t("Hủy", "Cancel")}
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy}
                    value="another"
                  >
                    {t("Lưu và thêm thẻ mới", "Save and add another")}
                  </button>
                  <button className="button primary" disabled={busy}>
                    {t("Lưu thẻ", "Save card")}
                  </button>
                </div>
              </form>
              <aside
                className="card-editor-preview"
                aria-label={t("Xem trước thẻ", "Card preview")}
              >
                <h3>{t("Xem trước thẻ", "Card preview")}</h3>
                <p>{t("Mặt trước", "Front")}</p>
                <div className="preview-face">
                  <strong>
                    {cardForm.japanese || t("Từ tiếng Nhật", "Japanese word")}
                  </strong>
                  <span>{cardForm.reading}</span>
                </div>
                <p>{t("Mặt sau", "Back")}</p>
                <div className="preview-face">
                  <strong>{cardForm.meaning || t("Nghĩa", "Meaning")}</strong>
                  {(imagePreview || (editingCard?.hasImage && selected)) && (
                    <img
                      className="card-image-preview"
                      src={
                        imagePreview ||
                        `${baseUrl}/api/decks/${selected!.id}/cards/${editingCard!.id}/image`
                      }
                      alt={t("Xem trước hình ảnh", "Image preview")}
                    />
                  )}
                  <span>{cardForm.example}</span>
                  <span>{cardForm.translation}</span>
                  <span>{cardForm.notes}</span>
                  <span>{tagText}</span>
                </div>
              </aside>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
