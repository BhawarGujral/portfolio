import { CalendarDays, LockKeyhole, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { ALL_DAYS, TODAY } from "../use-route";

/** Phone only. */
export function TabBar({ current, onLock }: { current: "today" | "days"; onLock: () => void }) {
  const tab = (active: boolean) =>
    cn(
      "flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 [&_svg]:size-5",
      active ? "font-bold" : "font-medium text-muted-foreground",
    );
  return (
    <nav
      aria-label="Journal"
      className="sticky bottom-0 flex shrink-0 border-t bg-background px-3 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] md:hidden"
    >
      <a href={TODAY} className={tab(current === "today")} aria-current={current === "today" ? "page" : undefined}>
        <Pencil aria-hidden="true" />
        Today
      </a>
      <a href={ALL_DAYS} className={tab(current === "days")} aria-current={current === "days" ? "page" : undefined}>
        <CalendarDays aria-hidden="true" />
        All days
      </a>
      <button type="button" className={tab(false)} onClick={onLock}>
        <LockKeyhole aria-hidden="true" />
        Lock
      </button>
    </nav>
  );
}
