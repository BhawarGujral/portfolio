import { useSyncExternalStore } from "react";
import { isDay } from "./lib/dates";

/** "#/days" is the list of all days, "#/2026-12-18" one day, anything else today. */
export type Route = { page: "days" } | { page: "day"; day: string } | { page: "today" };

const subscribe = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
};

export function useRoute(): Route {
  const name = useSyncExternalStore(subscribe, () => location.hash).replace(/^#\/?/, "");
  if (name === "days") return { page: "days" };
  return isDay(name) ? { page: "day", day: name } : { page: "today" };
}

export const TODAY = "#/";
export const ALL_DAYS = "#/days";
export const linkTo = (day: string, today: string) => (day === today ? TODAY : `#/${day}`);
