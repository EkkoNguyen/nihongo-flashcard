import { useEffect, useState } from "react";
import { type Deck, type VocabularyCard } from "@nihongo/shared";
import { GuestHome } from "../features/home/GuestHome.js";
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
  const { busy, error, run, setError } = action;
  const { t, locale } = useLocale();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selected, setSelected] = useState<Deck | null>(
    initialDeck?.deck ?? null,
  );
  const [cards, setCards] = useState<VocabularyCard[]>(
    initialDeck?.cards ?? [],
  );
  const [view, setView] = useState<View>(
    initialDeck ? (initialStudy ? "study" : "detail") : "decks",
  );
  const [initialStudyMode, setInitialStudyMode] = useState<Mode>();

  const [deckEditor, setDeckEditor] = useState<Deck | null>();
  const [cardEditor, setCardEditor] = useState<VocabularyCard | null>();
  const showCardForm = cardEditor !== undefined;
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    let active = true;
    request<Deck[]>("/api/decks")
      .then((value) => {
        if (active) setDecks(value);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [setError]);
  const signOut = () =>
    void run(async () => {
      await request("/api/auth/sign-out", "POST", {});
      onLogout();
    });
  const openDeck = (
    deck: Deck,
    destination: "detail" | "study" | "import" = "detail",
    mode?: Mode,
  ) =>
    void run(async () => {
      const data = await loadCards(deck);
      setSelected(deck);
      setCards(data);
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
  return (
    <div className="app-shell">
      <WorkspaceNav
        session={session}
        view={view}
        setView={setView}
        signOut={signOut}
        busy={busy}
        showCardForm={showCardForm}
      />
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
            savedSources={
              new Set(
                decks.flatMap((d) => (d.copiedFrom ? [d.copiedFrom] : [])),
              )
            }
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
            onUpdated={onRename}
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
            onCreate={() => setDeckEditor(null)}
            onOpen={openDeck}
            onStudy={(deck, mode) => openDeck(deck, "study", mode)}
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
            selected={selected}
            cards={cards}
            userId={session.user.id}
            initialStudyMode={initialStudyMode}
            onBack={() => {
              setInitialStudyMode(undefined);
              setView("detail");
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
