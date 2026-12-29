import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, SpellCheck } from "lucide-react";
import { clock, dayOf, monthAndDay, monthOf, monthTitle, nearbyDay } from "../lib/dates";
import type { Entry, Journal, JournalView, SyncState } from "../lib/journal";
import { countWords } from "../lib/text";
import { ALL_DAYS, linkTo } from "../use-route";
import { useSlipCheck } from "../use-slip-check";
import { BackLink, DayHeading, LockButton, Pill, QuietButton } from "./parts";
import { SlipCheckPage } from "./slip-check";
import { TabBar } from "./tab-bar";

const MAX_LENGTH = 200_000;

type Props = {
  day: string;
  today: string;
  entries: JournalView["entries"];
  sync: SyncState;
  ready: boolean;
  journal: Journal;
  onLock: () => void;
};

/** One day: today opens for writing, a past day opens for reading. */
export function DayPage({ day, today, entries, sync, ready, journal, onLock }: Props) {
  const entry = entries.get(day);
  const text = entry?.text ?? "";
  const isToday = day === today;
  const [editing, setEditing] = useState(false);
  // A missed day opens for writing, and stays open while its first words are typed.
  const [startedEmpty, setStartedEmpty] = useState(false);
  const empty = ready && !text.trim();
  if (empty && !startedEmpty) setStartedEmpty(true);
  const writing = isToday || editing || startedEmpty;
  const canToggle = !isToday && text.trim() !== "";
  const check = useSlipCheck(day, text, journal);
  const canCheck = writing && text.trim() !== "";
  const offline = sync === "offline" || sync === "unsaved";

  const toggle = canToggle && (
    <QuietButton
      onClick={() => {
        setEditing(!writing);
        setStartedEmpty(false);
      }}
      className="font-semibold"
    >
      <Pencil className="size-5" aria-hidden="true" />
      {writing ? "Done" : "Edit"}
    </QuietButton>
  );
  const status = <Status entry={entry} day={day} writing={writing} sync={sync} ready={ready} isToday={isToday} />;

  if (check.phase !== "off") {
    return <SlipCheckPage day={day} text={text} check={check} status={status} offline={offline} onLock={onLock} />;
  }

  return (
    <>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-[18px] px-6 pt-8 pb-4 md:gap-8 md:px-[clamp(20px,4vw,48px)] md:pt-7 md:pb-10">
        <div className="hidden min-h-11 items-center justify-between gap-3 md:flex">
          <div className="text-muted-foreground">{status}</div>
          <div className="flex gap-2.5">
            {canCheck && (
              <Pill onClick={check.start}>
                <SpellCheck aria-hidden="true" />
                Check for slips
              </Pill>
            )}
            {canToggle && (
              <Pill
                onClick={() => {
                  setEditing(!writing);
                  setStartedEmpty(false);
                }}
              >
                <Pencil aria-hidden="true" />
                {writing ? "Done" : "Edit"}
              </Pill>
            )}
            <LockButton onLock={onLock} />
          </div>
        </div>

        {!isToday && (
          <div className="-mt-4 flex shrink-0 items-center justify-between md:hidden">
            <BackLink href={ALL_DAYS}>{monthTitle(monthOf(day))}</BackLink>
            {toggle}
          </div>
        )}

        <article className="mx-auto flex min-h-0 w-full max-w-[680px] flex-1 flex-col gap-[18px] md:gap-7">
          <DayHeading day={day} />
          {(writing || offline) && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 text-[15px] text-muted-foreground md:hidden">
              {status}
              {canCheck && (
                <QuietButton onClick={check.start} className="-my-2 text-base font-semibold text-foreground">
                  <SpellCheck className="size-5" aria-hidden="true" />
                  Check for slips
                </QuietButton>
              )}
            </div>
          )}
          {writing ? (
            <Editor text={text} ready={ready || text !== ""} isToday={isToday} write={(next) => journal.write(day, next)} />
          ) : (
            <div className="flex min-h-0 flex-col gap-6 overflow-y-auto text-lg leading-[1.7] md:overflow-visible md:text-xl md:leading-[1.7]">
              {text
                .trim()
                .split(/\n{2,}/)
                .map((paragraph, i) => (
                  <p key={i} className="break-words whitespace-pre-line">
                    {paragraph}
                  </p>
                ))}
            </div>
          )}
          {!isToday && <Neighbours day={day} today={today} entries={entries} />}
        </article>
      </main>
      <TabBar current={isToday ? "today" : "days"} onLock={onLock} />
    </>
  );
}

function Editor({
  text,
  ready,
  isToday,
  write,
}: {
  text: string;
  ready: boolean;
  isToday: boolean;
  write: (text: string) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  // Start at the end, ready to go on writing. Not on phones: the keyboard would cover the page.
  useEffect(() => {
    const el = box.current;
    if (!el || !ready || !matchMedia("(hover: hover)").matches) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [ready]);

  return (
    <textarea
      ref={box}
      aria-label={isToday ? "Today's entry" : "This day's entry"}
      value={text}
      onChange={(event) => write(event.target.value)}
      disabled={!ready}
      maxLength={MAX_LENGTH}
      placeholder={!ready ? "Opening…" : isToday ? "Start writing" : "What do you remember about this day?"}
      className="min-h-0 w-full flex-1 resize-none bg-transparent text-lg leading-[1.7] outline-none [field-sizing:content] placeholder:text-muted-foreground max-md:overflow-y-auto md:min-h-[480px] md:text-xl md:leading-[1.7]"
    />
  );
}

function Status({
  entry,
  day,
  writing,
  sync,
  ready,
  isToday,
}: {
  entry: Entry | undefined;
  day: string;
  writing: boolean;
  sync: SyncState;
  ready: boolean;
  isToday: boolean;
}) {
  if (sync === "offline" || sync === "unsaved") {
    return (
      <p role="status" className="rounded-[14px] bg-accent px-4 py-3 text-[15px] leading-[1.45] text-foreground">
        {sync === "unsaved" ? (
          "Not saved yet: the journal is offline. Keep this page open."
        ) : (
          <>
            Kept safely on this <span className="md:hidden">phone</span>
            <span className="max-md:hidden">device</span>. It will sync when the journal is back online.
          </>
        )}
      </p>
    );
  }
  if (!ready) return <p>Opening…</p>;
  if (!entry?.text.trim()) return <p>{isToday ? "Nothing written yet" : "Nothing written that day"}</p>;
  if (writing) {
    const words = countWords(entry.text);
    return (
      <p>
        {sync === "saving" ? "Saving…" : `Saved at ${clock(entry.editedAt)}`}
        <span className="max-md:hidden">
          {" "}
          · {words} {words === 1 ? "word" : "words"}
        </span>
      </p>
    );
  }
  const writtenOn = dayOf(new Date(entry.writtenAt));
  return <p>{`Written ${writtenOn === day ? "" : `on ${monthAndDay(writtenOn)} `}at ${clock(entry.writtenAt)}`}</p>;
}

function Neighbours({ day, today, entries }: Pick<Props, "day" | "today" | "entries">) {
  let before = "";
  let after = "";
  for (const [other, { text }] of entries) {
    if (!text.trim()) continue;
    if (other < day && other > before) before = other;
    if (other > day && (!after || other < after)) after = other;
  }
  if (!before && !after) return null;
  const link = "inline-flex min-h-12 items-center gap-3 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";
  return (
    <nav aria-label="Other entries" className="mt-auto hidden justify-between gap-4 border-t pt-5 md:flex">
      {before ? (
        <a href={linkTo(before, today)} className={link}>
          <ChevronLeft className="size-5" aria-hidden="true" />
          <span className="flex flex-col">
            <span className="text-[15px] text-muted-foreground">Previous entry</span>
            <span className="text-[17px] font-semibold">{nearbyDay(before, day)}</span>
          </span>
        </a>
      ) : (
        <span />
      )}
      {after && (
        <a href={linkTo(after, today)} className={link}>
          <span className="flex flex-col text-right">
            <span className="text-[15px] text-muted-foreground">Next entry</span>
            <span className="text-[17px] font-semibold">{after === today ? "Today" : nearbyDay(after, day)}</span>
          </span>
          <ChevronRight className="size-5" aria-hidden="true" />
        </a>
      )}
    </nav>
  );
}
