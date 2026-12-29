import { useEffect } from "react";

const AFTER_MS = 15 * 60 * 1000;

/** Locks after 15 minutes without typing. Uses the clock, so a sleeping laptop counts too. */
export function useAutoLock(lock: () => void) {
  useEffect(() => {
    let last = Date.now();
    const typed = () => void (last = Date.now());
    const check = () => {
      if (Date.now() - last >= AFTER_MS) lock();
    };
    const timer = setInterval(check, 5_000);
    // On-screen keyboards don't always send key presses, but they always change the text.
    document.addEventListener("keydown", typed);
    document.addEventListener("input", typed);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("keydown", typed);
      document.removeEventListener("input", typed);
      document.removeEventListener("visibilitychange", check);
    };
  }, [lock]);
}
