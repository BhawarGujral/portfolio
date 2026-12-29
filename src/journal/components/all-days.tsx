import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { addMonths, dateOf, daysIn, longDay, monthOf, monthTitle, shortDay } from "../lib/dates";
import type { JournalView } from "../lib/journal";
import { excerpt, firstLine } from "../lib/text";
import { linkTo, TODAY } from "../use-route";
import { DayDot, LockButton, PillLink, SearchField, Wordmark } from "./parts";

type Props = { entries: JournalView["entries"]; today: string; onLock: () => void };

const PAGE_SIZE = 60;

/** Laptop: calendar beside a searchable list. Phone: one month on the dotted line. */
export function AllDays({ entries, today, onLock }: Props) {
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState(monthOf(today));
  const [shown, setShown] = useState(PAGE_SIZE);

  const written = useMemo(
    () => [...entries].filter(([, e]) => e.text.trim()).sort(([a], [b]) => (a < b ? 1 : -1)),
    [entries],
  );
  const search = query.trim();
  const found = useMemo(() => {
    const words = search.toLowerCase();
    return words
      ? written.filter(([day, e]) => `${longDay(day)} ${e.text}`.toLowerCase().includes(words))
      : written;
  }, [written, search]);

  const oldest = written.length ? monthOf(written[written.length - 1][0]) : monthOf(today);
  const newest = monthOf(today);
  // Always a month to go back to, so days before the first entry can be filled in.
  const canGoBack = month >= oldest;
  const canGoOn = month < newest;
  const monthButtons = (
    <div className="flex">
      <MonthButton label="Earlier month" disabled={!canGoBack} onClick={() => setMonth(addMonths(month, -1))}>
        <ChevronLeft className="size-5" />
      </MonthButton>
      <MonthButton label="Later month" disabled={!canGoOn} onClick={() => setMonth(addMonths(month, 1))}>
        <ChevronRight className="size-5" />
      </MonthButton>
    </div>
  );
  const isWritten = (day: string) => Boolean(entries.get(day)?.text.trim());

  const results = (
    <>
      <p className="mt-2 text-muted-foreground" aria-live="polite">
        {search ? `${found.length} ${found.length === 1 ? "entry" : "entries"} found` : "Newest first"}
      </p>
      <div className="flex flex-col">
        {found.slice(0, shown).map(([day, entry]) => (
          <a
            key={day}
            href={linkTo(day, today)}
            className="flex flex-col gap-1 border-t py-[18px] outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            <span className="text-lg leading-snug font-bold">{longDay(day)}</span>
            <span className="line-clamp-2 text-[17px] text-muted-foreground">{excerpt(entry.text, search)}</span>
          </a>
        ))}
        {found.length === 0 && (
          <p className="border-t py-[18px] text-[17px]">
            {search ? "No entry has those words. Try a shorter one." : "Nothing here yet. Your first entry will show up here."}
          </p>
        )}
        {found.length > shown && (
          <button
            type="button"
            className="min-h-11 cursor-pointer self-start underline underline-offset-2"
            onClick={() => setShown(shown + PAGE_SIZE)}
          >
            Show older entries
          </button>
        )}
      </div>
    </>
  );

  return (
    <main className="flex min-h-[calc(100dvh-72px)] flex-col px-6 pt-8 pb-6 md:min-h-dvh md:gap-9 md:px-[clamp(20px,4vw,48px)] md:pt-7 md:pb-14">
      <div className="hidden items-center justify-between gap-3 md:flex">
        <Wordmark />
        <div className="flex gap-2.5">
          <PillLink primary href={TODAY}>
            <Pencil aria-hidden="true" />
            Write today
          </PillLink>
          <LockButton onLock={onLock} />
        </div>
      </div>

      {/* laptop */}
      <div className="hidden gap-[clamp(32px,6vw,88px)] md:flex">
        <div className="flex w-[clamp(300px,34%,400px)] shrink-0 flex-col gap-8">
          <h1 className="text-5xl leading-[1.05] font-bold tracking-[-0.03em]">All days</h1>
          <Calendar month={month} today={today} isWritten={isWritten} buttons={monthButtons} />
          <Calendar month={addMonths(month, -1)} today={today} isWritten={isWritten} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <SearchField value={query} onChange={(event) => setQuery(event.target.value)} />
          {results}
        </div>
      </div>

      {/* phone */}
      <div className="flex flex-col gap-[18px] md:hidden">
        <div className="flex min-h-11 items-center justify-between">
          <h1 className="text-[34px] leading-[1.08] font-bold tracking-[-0.03em]">{monthTitle(month)}</h1>
          {monthButtons}
        </div>
        <SearchField value={query} onChange={(event) => setQuery(event.target.value)} />
        {search ? (
          results
        ) : (
          <div className="relative flex flex-col">
            <span className="absolute top-6 bottom-11 left-1.5 border-l-2 border-dashed border-brand" aria-hidden="true" />
            {daysIn(month)
              .filter((day) => day <= today)
              .reverse()
              .map((day) => (
                <a key={day} href={linkTo(day, today)} className="relative flex gap-4 py-[11px]">
                  <DayDot written={isWritten(day)} />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[17px] leading-tight font-semibold">{day === today ? "Today" : shortDay(day)}</span>
                    <span className="line-clamp-2 leading-[1.4] text-muted-foreground">
                      {isWritten(day) ? firstLine(entries.get(day)!.text) : "Add an entry"}
                    </span>
                  </span>
                </a>
              ))}
          </div>
        )}
      </div>
    </main>
  );
}

function MonthButton({ label, ...props }: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex size-11 cursor-pointer items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
      {...props}
    />
  );
}

function Calendar({
  month,
  today,
  isWritten,
  buttons,
}: {
  month: string;
  today: string;
  isWritten: (day: string) => boolean;
  buttons?: React.ReactNode;
}) {
  const days = daysIn(month);
  return (
    <section aria-label={monthTitle(month)} className="flex flex-col gap-3">
      <div className="flex min-h-7 items-center justify-between">
        <h2 className="text-xl font-bold">{monthTitle(month)}</h2>
        {buttons && <div className="-my-2">{buttons}</div>}
      </div>
      <div className="grid grid-cols-7 justify-items-center gap-1">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((name) => (
          <span key={name} className="text-sm text-muted-foreground" aria-hidden="true">
            {name}
          </span>
        ))}
        {days.map((day, i) => {
          const filled = isWritten(day);
          const className = cn(
            "flex size-11 max-w-full items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
            filled ? "bg-brand font-bold text-brand-foreground" : "text-muted-foreground",
            day <= today && !filled && "hover:bg-accent",
            day === today && "shadow-[0_0_0_2px_var(--background),0_0_0_4px_var(--foreground)]",
          );
          const style = i === 0 ? { gridColumnStart: dateOf(day).getDay() + 1 } : undefined;
          return day > today ? (
            <span key={day} className={className} style={style}>
              {i + 1}
            </span>
          ) : (
            <a
              key={day}
              href={linkTo(day, today)}
              className={className}
              style={style}
              aria-label={`${longDay(day)}, ${filled ? "has an entry" : "no entry yet"}`}
              aria-current={day === today ? "date" : undefined}
            >
              {i + 1}
            </a>
          );
        })}
      </div>
    </section>
  );
}
