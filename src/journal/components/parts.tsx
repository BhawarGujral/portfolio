import type * as React from "react";
import { ChevronLeft, LockKeyhole } from "lucide-react";
import { cn } from "@/lib/utils";
import { longDay, monthAndDay, weekday } from "../lib/dates";
import { TODAY } from "../use-route";

const focus = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";
const pill = cn(
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border px-[18px] text-base font-semibold transition-colors disabled:cursor-default disabled:opacity-60 [&_svg]:size-5",
  focus,
);
const quiet = "border-border hover:bg-accent";
const strong = "border-brand bg-brand text-brand-foreground hover:bg-brand/90";

export function Pill({ primary, className, ...props }: React.ComponentProps<"button"> & { primary?: boolean }) {
  return <button type="button" className={cn(pill, primary ? strong : quiet, className)} {...props} />;
}
export function PillLink({ primary, className, ...props }: React.ComponentProps<"a"> & { primary?: boolean }) {
  return <a className={cn(pill, primary ? strong : quiet, className)} {...props} />;
}
/** A button that looks like the text around it. */
export function QuietButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn("inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md [text-decoration:inherit]", focus, className)}
      {...props}
    />
  );
}
export const LockButton = ({ onLock }: { onLock: () => void }) => (
  <Pill onClick={onLock}>
    <LockKeyhole aria-hidden="true" />
    Lock
  </Pill>
);

export function Wordmark({ href = TODAY }: { href?: string }) {
  return (
    <a
      href={href}
      className={cn("inline-flex min-h-11 items-center gap-[7px] rounded-md text-[22px] font-bold tracking-[-0.02em]", focus)}
    >
      Journal
      <span className="size-[9px] rounded-full bg-brand" aria-hidden="true" />
    </a>
  );
}

export function Field({ label, id, className, ...props }: React.ComponentProps<"input"> & { label: string; id: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <input
        id={id}
        className={cn(
          "h-13 w-full rounded-[14px] border border-muted-foreground bg-card px-4 text-lg",
          "aria-invalid:border-2 aria-invalid:border-[#b3261e] dark:aria-invalid:border-[#ffb4ab]",
          focus,
          className,
        )}
        {...props}
      />
    </div>
  );
}

export const Problem = ({ id, children }: { id?: string; children: React.ReactNode }) => (
  <p id={id} role="alert" className="leading-[1.45] text-[#b3261e] dark:text-[#ffb4ab]">
    {children}
  </p>
);

export function SearchField(props: React.ComponentProps<"input">) {
  return (
    <input
      type="search"
      aria-label="Search your entries"
      placeholder="Search your entries"
      autoComplete="off"
      className={cn(
        "h-12 w-full shrink-0 rounded-full border border-muted-foreground bg-card px-[18px] text-[17px] placeholder:text-muted-foreground md:h-13 md:px-5",
        focus,
      )}
      {...props}
    />
  );
}

export const BackLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} className={cn("-ml-1.5 inline-flex min-h-11 items-center gap-1 rounded-md", focus)}>
    <ChevronLeft className="size-5" aria-hidden="true" />
    {children}
  </a>
);

export const DayHeading = ({ day, className }: { day: string; className?: string }) => (
  <h1
    className={cn(
      "shrink-0 text-[34px] leading-[1.08] font-bold tracking-[-0.03em] md:text-5xl md:leading-[1.05]",
      className,
    )}
  >
    <span className="md:hidden">
      {weekday(day)}
      <br />
      {monthAndDay(day)}
    </span>
    <span className="max-md:hidden">{longDay(day)}</span>
  </h1>
);

/** One stop on the dotted line of days: filled when something is written. */
export function DayDot({ written }: { written: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative mt-1 size-3.5 shrink-0 rounded-full border-2",
        written ? "border-brand bg-brand" : "border-muted-foreground bg-background",
      )}
    />
  );
}
