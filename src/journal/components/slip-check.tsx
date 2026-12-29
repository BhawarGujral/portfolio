import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SlipCheck } from "../use-slip-check";
import { DayHeading, LockButton, Pill, QuietButton } from "./parts";

type Props = {
  day: string;
  text: string;
  check: SlipCheck;
  /** Whether the day is saved. */
  status: React.ReactNode;
  offline: boolean;
  onLock: () => void;
};

/** One day with its possible slips underlined, and a card to go through them. */
export function SlipCheckPage({ day, text, check, status, offline, onLock }: Props) {
  const left = check.phase === "open" ? check.left : 0;
  const summary = left > 0 ? <p role="status">{`${left} possible ${left === 1 ? "slip" : "slips"}`}</p> : status;

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col md:gap-8 md:px-[clamp(20px,4vw,48px)] md:pt-7 md:pb-10">
      <div className="hidden min-h-11 items-center justify-between gap-3 md:flex">
        <div className="text-muted-foreground">{offline ? status : summary}</div>
        <div className="flex gap-2.5">
          <Pill onClick={check.stop}>Done</Pill>
          <LockButton onLock={onLock} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:mx-auto md:w-full md:max-w-[900px] md:flex-none md:flex-row md:flex-wrap md:items-start md:gap-x-12 md:gap-y-7">
        <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-6 pt-8 pb-4 md:contents">
          <DayHeading day={day} className="md:w-full" />
          <div className="-my-2 flex shrink-0 items-center justify-between gap-3 md:hidden">
            <div className="text-[15px] text-muted-foreground">{!offline && summary}</div>
            <QuietButton onClick={check.stop} className="font-semibold">
              Done
            </QuietButton>
          </div>
          {offline && <div className="shrink-0 md:hidden">{status}</div>}
          <div className="min-w-0 text-lg leading-[1.7] break-words whitespace-pre-wrap md:flex-[1_1_380px] md:text-xl md:leading-[1.7]">
            {check.phase === "open" ? <MarkedText check={check} offline={offline} /> : text}
          </div>
        </div>
        <section
          aria-label="Check for slips"
          className="shrink-0 rounded-t-3xl bg-accent px-6 pt-2.5 pb-[max(24px,env(safe-area-inset-bottom))] md:sticky md:top-7 md:bottom-4 md:min-w-[280px] md:flex-[0_1_320px] md:rounded-[20px] md:pt-4 md:pb-5"
        >
          <Card check={check} />
        </section>
      </div>
    </main>
  );
}

function MarkedText({ check, offline }: { check: SlipCheck & { phase: "open" }; offline: boolean }) {
  const current = useRef<HTMLSpanElement>(null);
  // Again when the offline notice appears, as it pushes the text down.
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [check.at, offline]);

  return check.pieces.map(({ text, slip }, i) => {
    if (slip === undefined) return <span key={i}>{text}</span>;
    const selected = slip === check.at;
    // Not a <button>: those can't wrap, and a slip can be a whole sentence.
    return (
      <span
        key={i}
        ref={selected ? current : undefined}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onClick={() => check.pick(slip)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          check.pick(slip);
        }}
        className={cn(
          "scroll-my-16 cursor-pointer rounded-[6px] box-decoration-clone outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
          selected
            ? "-mx-px bg-brand px-px py-[3px] text-brand-foreground"
            : "underline decoration-brand-ink decoration-wavy decoration-[1.5px] underline-offset-[5px]",
        )}
      >
        {text}
      </span>
    );
  });
}

const HEADING = "text-2xl leading-tight font-bold tracking-[-0.01em] outline-none";

/** Spaces can't be seen on a button. */
const fixLabel = (fix: string) => (fix === "" ? "nothing" : fix.trim() === "" ? "one space" : fix);

function Card({ check }: { check: SlipCheck }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const at = check.phase === "open" ? check.at : null;
  // Pressing a fix removes that button, so give keyboards and screen readers a place to go on from.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [at, check.phase]);

  if (check.phase !== "open") {
    const failed = check.phase === "failed";
    return (
      <div className="flex flex-col gap-3.5 pt-2.5">
        <h2 ref={heading} tabIndex={-1} className={HEADING}>
          {failed ? "The checker didn't load" : "Checking…"}
        </h2>
        <p role="status" className="leading-normal text-muted-foreground">
          {failed
            ? "Your entry is fine. Check your connection and try again."
            : "The first check takes a little longer. Your words stay on this device."}
        </p>
        {failed && (
          <Pill primary onClick={check.start} className="self-start">
            Try again
          </Pill>
        )}
      </div>
    );
  }

  const undo = check.undo && <QuietButton onClick={check.undo}>Undo last</QuietButton>;
  const { slip } = check;
  if (!slip) {
    const done = [check.fixed && `${check.fixed} fixed`, check.kept && `${check.kept} kept as written`].filter(Boolean);
    return (
      <div className="flex flex-col gap-3.5 pt-2.5">
        <h2 ref={heading} tabIndex={-1} className={HEADING}>
          Nothing left to check
        </h2>
        <p className="leading-normal text-muted-foreground">
          {done.length > 0 && `${done.join(", ")}. `}This doesn't catch every mistake, so give it one more read yourself.
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <Pill primary onClick={check.stop}>
            Back to writing
          </Pill>
          {undo && <Underlined>{undo}</Underlined>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex min-h-11 items-center justify-between">
        <span className="text-[15px] text-muted-foreground">
          {check.place} of {check.left}
        </span>
        {check.left > 1 && (
          <span className="-mr-3 flex">
            <QuietButton aria-label="Previous slip" onClick={check.previous} className="size-11 justify-center">
              <ChevronLeft className="size-5" aria-hidden="true" />
            </QuietButton>
            <QuietButton aria-label="Next slip" onClick={check.next} className="size-11 justify-center">
              <ChevronRight className="size-5" aria-hidden="true" />
            </QuietButton>
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <h2 ref={heading} tabIndex={-1} className={cn(HEADING, "line-clamp-2 break-words")}>
          {slip.text.trim() || "Extra space"}
        </h2>
        <p className="leading-normal">{slip.why}</p>
      </div>
      {slip.fixes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-muted-foreground">Change to</span>
          {slip.fixes.map((fix) => (
            <Pill
              key={fix}
              aria-label={`Change to ${fixLabel(fix)}`}
              onClick={() => check.fix(fix)}
              className="max-w-full border-muted-foreground bg-card break-words hover:bg-background"
            >
              {fixLabel(fix)}
            </Pill>
          ))}
        </div>
      )}
      <Underlined>
        <QuietButton onClick={check.keep}>Keep it as written</QuietButton>
        {slip.isWord && <QuietButton onClick={check.neverFlag}>Never flag this word</QuietButton>}
        {undo}
      </Underlined>
    </div>
  );
}

const Underlined = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-wrap gap-x-5 text-muted-foreground underline underline-offset-[3px]">{children}</div>
);
