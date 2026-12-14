import { CrowdLevel, crowdLevelLabel, LIVE_REPORT_MAX_MINUTES } from "@/lib/checkin";

// Literal class strings so Tailwind's JIT generates them.
const DOT_CLASS: Record<CrowdLevel, string> = {
  packed: "bg-crowd-packed",
  busy: "bg-crowd-busy",
  filling_up: "bg-crowd-filling",
  empty: "bg-crowd-empty",
};

export function formatReportAge(minutesAgo: number): string {
  const m = Math.max(0, Math.round(minutesAgo));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h ago` : `${h}h ${rem}m ago`;
}

interface CrowdPillProps {
  level: CrowdLevel | null | undefined;
  /** Minutes since the report. Omit to hide the freshness suffix. */
  minutesAgo?: number | null;
  /** Solid dark backing for use on top of photos/flyers. */
  overlay?: boolean;
  className?: string;
}

/**
 * Colored dot + text label (+ "· 8m ago"). Crowd is never conveyed by color
 * alone. Reports older than LIVE_REPORT_MAX_MINUTES are not live, so the
 * pill drops the crowd claim and says "No recent reports" instead.
 */
export default function CrowdPill({ level, minutesAgo, overlay = false, className = "" }: CrowdPillProps) {
  const stale = typeof minutesAgo === "number" && minutesAgo > LIVE_REPORT_MAX_MINUTES;
  const live = !!level && !stale;

  return (
    <span
      className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[12px] font-semibold whitespace-nowrap ${
        overlay ? "bg-black/70 backdrop-blur-sm" : "bg-surface-2"
      } ${live ? "text-foreground" : "text-muted"} ${className}`}
    >
      {live ? (
        <>
          <span className={`w-2 h-2 rounded-full shrink-0 ${DOT_CLASS[level]}`} aria-hidden />
          <span>{crowdLevelLabel(level)}</span>
          {typeof minutesAgo === "number" && <span className="text-muted font-medium">· {formatReportAge(minutesAgo)}</span>}
        </>
      ) : (
        <span>No recent reports</span>
      )}
    </span>
  );
}
