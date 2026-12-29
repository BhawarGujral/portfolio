// A day is always "2026-12-22" in the writer's own time zone.

const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Noon, so daylight saving can't push it into a neighbouring day. */
export const dateOf = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
export const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && dayOf(dateOf(text)) === text;
export const addDays = (day: string, count: number) => {
  const date = dateOf(day);
  date.setDate(date.getDate() + count);
  return dayOf(date);
};

export const monthOf = (day: string) => day.slice(0, 7);
export const addMonths = (month: string, count: number) => {
  const [y, m] = month.split("-").map(Number);
  return monthOf(dayOf(new Date(y, m - 1 + count, 1, 12)));
};
export const daysIn = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${month}-${pad(i + 1)}`);
};

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", options);
  return (day: string) => formatter.format(dateOf(day));
};
export const weekday = format({ weekday: "long" });
const shortWeekday = format({ weekday: "short" });
const monthName = format({ month: "long" });
const thisYear = (day: string) => day.slice(0, 4) === String(new Date().getFullYear());

/** "December 22", or "December 22, 2025" for another year. */
export const monthAndDay = (day: string) =>
  `${monthName(day)} ${dateOf(day).getDate()}${thisYear(day) ? "" : `, ${day.slice(0, 4)}`}`;
/** "Tuesday, December 22" */
export const longDay = (day: string) => `${weekday(day)}, ${monthAndDay(day)}`;
/** "Mon 21" */
export const shortDay = (day: string) => `${shortWeekday(day)} ${dateOf(day).getDate()}`;
/** "Thursday 17", or "Thursday, November 5" once the month differs. */
export const nearbyDay = (day: string, from: string) =>
  monthOf(day) === monthOf(from) ? `${weekday(day)} ${dateOf(day).getDate()}` : longDay(day);
/** "December", or "December 2025" for another year. */
export const monthTitle = (month: string) =>
  `${monthName(`${month}-01`)}${thisYear(month) ? "" : ` ${month.slice(0, 4)}`}`;
export const clock = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
