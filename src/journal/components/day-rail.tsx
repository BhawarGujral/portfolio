import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, shortDay } from "../lib/dates";
import type { JournalView } from "../lib/journal";
import { firstLine } from "../lib/text";
import { ALL_DAYS, linkTo } from "../use-route";
import { DayDot, PillLink, Wordmark } from "./parts";

const DAYS_SHOWN = 7;

/** The last week as stops on a dotted line. Laptop only; the phone has tabs. */
export function DayRail({
  entries,
  today,
  selected,
}: {
  entries: JournalView["entries"];
  today: string;
  selected: string;
}) {
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, -i));
  return (
    <aside className="hidden w-[304px] shrink-0 flex-col gap-6 border-r py-7 pr-5 pl-7 md:flex">
      <div className="pl-3">
        <Wordmark />
      </div>
      <nav aria-label="Recent days" className="relative flex flex-col gap-0.5">
        <span className="absolute top-6 bottom-10 left-[18px] border-l-2 border-dashed border-brand" aria-hidden="true" />
        {days.map((day) => {
          const text = entries.get(day)?.text.trim() ?? "";
          return (
            <a
              key={day}
              href={linkTo(day, today)}
              aria-current={day === selected ? "page" : undefined}
              className={cn(
                "relative flex gap-4 rounded-[14px] px-3 py-[11px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60",
                day === selected ? "bg-accent" : "hover:bg-accent/50",
              )}
            >
              <DayDot written={text !== ""} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="leading-tight font-semibold">{day === today ? "Today" : shortDay(day)}</span>
                <span className="truncate text-[15px] leading-snug text-muted-foreground">
                  {text ? firstLine(text) : day === today ? "Nothing written yet" : "Add an entry"}
                </span>
              </span>
            </a>
          );
        })}
      </nav>
      <div className="pl-3">
        <PillLink href={ALL_DAYS}>
          <CalendarDays aria-hidden="true" />
          All days
        </PillLink>
      </div>
    </aside>
  );
}
