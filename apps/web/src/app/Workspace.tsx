import { useEffect, useState, useRef, useMemo } from "react";
import { type Deck, type VocabularyCard } from "@nihongo/shared";
import { CommunityDecks } from "../features/community/CommunityDecks.js";
import { Today } from "../features/home/Today.js";
import { Learning } from "../features/home/Learning.js";
import { Timetable } from "../features/schedule/Timetable.js";
import {
  journey,
  type HistoryItem,
  type StudyPlan,
  type Preferences,
  type Launch,
  actionFor,
} from "../features/home/journey.js";
import type { Mode } from "../features/study/studyModes.js";
import { SecurityPage } from "../features/settings/SecurityPage.js";
import { ProfilePage } from "../features/settings/ProfilePage.js";
import { DeckOverview } from "../features/decks/DeckOverview.js";
import { useLocale } from "../locale.js";
import { ProgressPage } from "../features/statistics/ProgressPage.js";
import { StudyReminder } from "../features/schedule/StudyReminder.js";
import { ImportCards } from "../features/decks/ImportCards.js";

import { request } from "../api/request.js";
import { WorkspaceNav, type View } from "./WorkspaceNav.js";
import type { ActionState } from "../api/useAction.js";
import type { Session } from "../features/auth/AuthEntry.js";
import { DeckDetail } from "../features/decks/DeckDetail.js";
import { DeckEditor } from "../features/decks/DeckEditor.js";
import { CardEditor } from "../features/decks/CardEditor.js";
import { LibraryStudy } from "../features/study/LibraryStudy.js";
import { copyToLibrary, loadCards } from "../features/decks/libraryApi.js";
export function Workspace({
  session,
  action,
  onLogout,
  onRename,
  initialDeck,
  initialStudy,
}: {
  session: NonNullable<Session>;
  action: ActionState;
  onLogout: () => void;
  onRename: (name: string) => void;
  initialStudy?: boolean;
  initialDeck?: Awaited<ReturnType<typeof copyToLibrary>>;
}) {
  const { busy, error, run } = action;
  const { t, locale } = useLocale();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selected, setSelected] = useState<Deck | null>(
    initialDeck?.deck ?? null,
  );
  const [cards, setCards] = useState<VocabularyCard[]>(
    initialDeck?.cards ?? [],
  );
  const [view, setView] = useState<View>(
    initialDeck ? (initialStudy ? "study" : "detail") : "home",
  );
  const [launch, setLaunch] = useState<Launch>();
  const [focusSearch, setFocusSearch] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [plan, setPlan] = useState<StudyPlan>();
  const [now, setNow] = useState(() => new Date());
  const [attempt, retry] = useState(0);
  const [loadError, failed] = useState(false);
  const data = useMemo(
    () => (plan ? journey(decks, history, plan, now) : undefined),
    [decks, history, plan, now],
  );
  const change = async (deck: Deck, preferences: Preferences) => {
    const updated = await request<Preferences>(
      "/api/decks/" + deck.id + "/preferences",
      "PATCH",
      preferences,
    );
    setDecks((items) =>
      items.map((d) => (d.id === deck.id ? { ...d, ...updated } : d)),
    );
    retry((v) => v + 1);
  };
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 60000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  const currentDay = data?.today;
  const previousDay = useRef(currentDay);
  useEffect(() => {
    if (previousDay.current && previousDay.current !== currentDay)
      retry((v) => v + 1);
    previousDay.current = currentDay;
  }, [currentDay]);
  const [initialStudyMode, setInitialStudyMode] = useState<Mode>();

  const [deckEditor, setDeckEditor] = useState<Deck | null>();
  const [cardEditor, setCardEditor] = useState<VocabularyCard | null>();
  const showCardForm = cardEditor !== undefined;
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    let active = true;
    if (
      !["decks", "home", "learn", "schedule", "stats", "explore"].includes(view)
    )
      return;
    failed(false);
    void Promise.all([
      request<Deck[]>("/api/decks"),
      request<HistoryItem[]>("/api/reviews"),
      request<StudyPlan>("/api/study-plan"),
    ])
      .then(([items, reviews, plan]) => {
        if (!active) return;
        setDecks(items);
        setHistory(reviews);
        setPlan(plan);
        setNow(new Date());
      })
      .catch(() => {
        if (active) failed(true);
      });
    return () => {
      active = false;
    };
  }, [view, attempt]);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (view !== "decks") setFocusSearch(false);
  }, [view]);
  const signOut = () =>
    void run(async () => {
      await request("/api/auth/sign-out", "POST", {});
      onLogout();
    });
  const openDeck = (
    deck: Deck,
    destination: "detail" | "study" | "import" = "detail",
    mode?: Mode,
    options?: Launch,
  ) =>
    void run(async () => {
      const data = await loadCards(deck);
      setSelected(deck);
      setCards(data);
      setLaunch(options);
      setInitialStudyMode(mode);
      setView(destination === "study" ? "study" : "detail");
      setShowImport(destination === "import");
    });
  const copyDeck = (id: string, study: boolean) =>
    void run(async () => {
      const { deck, cards } = await copyToLibrary(id, locale);
      setDecks((items) => [deck, ...items]);
      setSelected(deck);
      setCards(cards);
      setLaunch(undefined);
      setInitialStudyMode(undefined);
      setView(study ? "study" : "detail");
    });
  const updateDeck = (deck: Deck) => {
    setDecks((items) =>
      items.some((item) => item.id === deck.id)
        ? items.map((item) =>
            item.id === deck.id ? { ...item, ...deck } : item,
          )
        : [deck, ...items],
    );
    if (selected?.id === deck.id) setSelected(deck);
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
  const start = (deck: Deck, option: Launch) =>
    openDeck(deck, "study", option.mode, option);
  const notifications = (data?.list ?? [])
    .filter((i) => i.due && (!i.deck.archived || i.deck.keepReviews))
    .map((item) => ({
      id: item.deck.id,
      label:
        item.deck.title + " · " + item.due + t(" thẻ đến hạn", " due cards"),
      onOpen: () => start(item.deck, actionFor(item)),
    }));
  const hub = data && {
    data,
    go: setView,
    start,
    create: () => setDeckEditor(null),
  };
  return (
    <div className="app-shell journey" data-screen={view}>
      <WorkspaceNav
        notifications={notifications}
        search={() => {
          setFocusSearch(true);
          setView("decks");
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLInputElement>(".j-filters input")
              ?.focus(),
          );
        }}
        session={session}
        view={view}
        setView={setView}
        signOut={signOut}
        busy={busy}
        showCardForm={showCardForm}
      />
      <main className="main-content" inert={showCardForm || undefined}>
        {view !== "home" &&
          view !== "learn" &&
          view !== "decks" &&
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
        {loadError && (
          <div role="alert" className="j-box">
            {t(
              "Không thể cập nhật dữ liệu học.",
              "Could not refresh your study data.",
            )}{" "}
            <button className="j-link" onClick={() => retry((v) => v + 1)}>
              {t("Thử lại", "Retry")}
            </button>
          </div>
        )}
        {!data && !loadError && ["home", "learn", "decks"].includes(view) && (
          <p role="status">{t("Đang tải…", "Loading…")}</p>
        )}
        {hub && view === "home" && <Today {...hub} />}
        {hub && view === "learn" && <Learning {...hub} />}
        {data && view === "schedule" && (
          <Timetable
            data={data}
            start={start}
            change={change}
            openLibrary={() => setView("decks")}
          />
        )}
        {view === "explore" && (
          <CommunityDecks
            onLogin={() => setView("profile")}
            onLibrary={() => setView("decks")}
            onSave={(id) => copyDeck(id, false)}
            savedSources={
              new Set(
                decks.flatMap((d) => (d.copiedFrom ? [d.copiedFrom] : [])),
              )
            }
            onStudy={(id) => copyDeck(id, true)}
            busy={busy}
          />
        )}
        {view !== "study" && view !== "schedule" && (
          <StudyReminder
            decks={decks}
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
            onUpdated={onRename}
            onSecurity={() => setView("security")}
            onSchedule={() => setView("schedule")}
            onLogout={signOut}
          />
        )}
        {view === "decks" && data && (
          <DeckOverview
            data={data}
            focusSearch={focusSearch}
            change={change}
            onLearn={() => setView("learn")}
            onDiscover={() => setView("explore")}
            onCreate={() => setDeckEditor(null)}
            onOpen={openDeck}
            onImport={(deck) => openDeck(deck, "import")}
            onEdit={setDeckEditor}
            onDelete={removeDeck}
          />
        )}
        {view === "detail" && selected && (
          <DeckDetail
            selected={selected}
            cards={cards}
            setCards={setCards}
            action={action}
            onBack={() => setView("decks")}
            onStudy={() => setView("study")}
            onImport={() => setShowImport(true)}
            onEdit={setCardEditor}
            onUpdated={updateDeck}
          />
        )}
        {view === "study" && selected && (
          <LibraryStudy
            launch={launch}
            selected={selected}
            cards={cards}
            userId={session.user.id}
            initialStudyMode={initialStudyMode}
            onBack={() => {
              setInitialStudyMode(undefined);
              setView(launch ? "learn" : "detail");
              setLaunch(undefined);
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
            setCards(await loadCards(selected));
          }}
        />
      )}

      {deckEditor !== undefined && (
        <DeckEditor
          action={action}
          editingDeck={deckEditor}
          onClose={() => setDeckEditor(undefined)}
          onSaved={(deck) => {
            updateDeck(deck);
            setView("decks");
            retry((v) => v + 1);
            setDeckEditor(undefined);
          }}
        />
      )}
      {cardEditor !== undefined && selected && (
        <CardEditor
          action={action}
          initialCard={cardEditor}
          selected={selected}
          cards={cards}
          setCards={setCards}
          onClose={() => setCardEditor(undefined)}
        />
      )}
    </div>
  );
}
