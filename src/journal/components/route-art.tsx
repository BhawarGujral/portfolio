import { cn } from "@/lib/utils";

/** The site's dashed route, with days as its stops. */
export function RouteArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 640 832" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={cn(className)}>
      <path
        d="M -40 760 C 90 760, 70 600, 190 590 S 300 700, 390 600 S 330 390, 450 350 S 560 400, 590 250 S 560 90, 700 60"
        className="fill-none stroke-brand"
        strokeWidth={6}
        strokeDasharray="16 18"
        strokeLinecap="round"
      />
      {[[190, 590], [390, 600], [450, 350]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r={13} className="fill-background stroke-foreground" strokeWidth={4} />
      ))}
      <circle cx={592} cy={235} r={22} className="fill-brand" />
    </svg>
  );
}

export function RouteArtSmall({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 390 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={cn(className)}>
      <path
        d="M -20 210 C 60 210, 60 120, 130 120 S 210 190, 270 150 S 330 60, 420 50"
        className="fill-none stroke-brand"
        strokeWidth={4}
        strokeDasharray="10 12"
        strokeLinecap="round"
      />
      {[[130, 120], [270, 150]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r={8} className="fill-background stroke-foreground" strokeWidth={3} />
      ))}
      <circle cx={345} cy={78} r={12} className="fill-brand" />
    </svg>
  );
}
