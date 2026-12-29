import { useCallback, useEffect, useSyncExternalStore } from "react";
import { AllDays } from "./components/all-days";
import { DayPage } from "./components/day-page";
import { DayRail } from "./components/day-rail";
import { SetupScreen } from "./components/setup-screen";
import { TabBar } from "./components/tab-bar";
import { UnlockScreen } from "./components/unlock-screen";
import { stopChecker } from "./lib/checker";
import type { Journal } from "./lib/journal";
import type { Session } from "./lib/session";
import { useAutoLock } from "./use-auto-lock";
import { useRoute } from "./use-route";
import { useToday } from "./use-today";

export function JournalApp({ session }: { session: Session }) {
  const view = useSyncExternalStore(session.subscribe, session.snapshot);

  // Unlocking always lands on today's page.
  const lock = useCallback(() => {
    history.replaceState(null, "", location.pathname);
    session.lock();
  }, [session]);

  switch (view.phase) {
    case "loading":
      return null;
    case "open":
      return <OpenJournal journal={view.journal} lock={lock} />;
    case "setup":
      return <SetupScreen mode="first" save={(password, code) => session.setUp(password, code)} />;
    case "new-password":
      return <SetupScreen mode="recovered" save={(password, code) => session.choosePassword(password, code)} />;
    case "locked":
    case "unset":
      return (
        <UnlockScreen
          ready={view.phase === "locked"}
          passwordChanged={view.phase === "locked" && view.notice === "password-changed"}
          unlock={(kind, secret) => session.unlock(kind, secret)}
        />
      );
  }
}

function OpenJournal({ journal, lock }: { journal: Journal; lock: () => void }) {
  const { entries, sync, ready } = useSyncExternalStore(journal.subscribe, journal.snapshot);
  const today = useToday();
  const route = useRoute();
  const day = route.page === "day" && route.day <= today ? route.day : today;

  const lockIfSafe = useCallback(() => {
    if (journal.snapshot().sync !== "unsaved") lock();
  }, [journal, lock]);
  useAutoLock(lockIfSafe);
  useEffect(() => stopChecker, []);

  const askAndLock = () => {
    const lose = "The journal is offline and this browser can't keep your last words. Lock and lose them?";
    if (journal.snapshot().sync !== "unsaved" || window.confirm(lose)) lock();
  };

  useEffect(() => {
    const onVisibility = () => void (document.hidden ? journal.flush() : journal.sync());
    const onOnline = () => void journal.sync();
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!journal.hasUnsaved()) return;
      void journal.flush();
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [journal]);

  if (route.page === "days") {
    return (
      <>
        <AllDays entries={entries} today={today} onLock={askAndLock} />
        <TabBar current="days" onLock={askAndLock} />
      </>
    );
  }
  return (
    <div className="flex h-dvh flex-col md:h-auto md:min-h-dvh md:flex-row">
      <DayRail entries={entries} today={today} selected={day} />
      <DayPage
        key={day}
        day={day}
        today={today}
        entries={entries}
        sync={sync}
        ready={ready}
        journal={journal}
        onLock={askAndLock}
      />
    </div>
  );
}
