import Link from "next/link";
import { LEVELS, levelFor } from "@/lib/scoutProgress";
import { CHECKIN_POINTS } from "@/lib/checkinPoints";

interface Props {
  points: number;
  checkinCount: number;
  ratedNights: number;
  badgesEarned: number;
}

/** Points + level progress (Local → Nightlife Scout → City Legend). */
export default function LevelCard({ points, checkinCount, ratedNights, badgesEarned }: Props) {
  const { level, next, progress, pointsToNext } = levelFor(points);
  const pct = Math.round(progress * 100);

  return (
    <section className="rounded-card bg-surface border border-line p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-meta text-muted">Your level</p>
          <p className="text-section text-foreground">{level.name}</p>
        </div>
        <p className="shrink-0 text-right">
          <span className="text-section text-foreground tabular-nums">{points.toLocaleString()}</span>
          <span className="block text-meta text-muted">points</span>
        </p>
      </div>

      <div
        className="mt-3 h-2 rounded-full bg-surface-2 overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={next ? `${pct}% of the way to ${next.name}` : "Top level reached"}
      >
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(pct, 3)}%` }} />
      </div>
      <p className="mt-2 text-meta text-muted">
        {next ? (
          <>
            <span className="text-foreground font-semibold">{pointsToNext} pts</span> to {next.name}
          </>
        ) : (
          "Top level. You run this city."
        )}
      </p>

      <ol className="mt-3 flex items-center gap-1.5 text-[12px] font-semibold" aria-label="Levels">
        {LEVELS.map((l, i) => (
          <li key={l.name} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true" className="text-muted/50">→</span>}
            <span className={l.name === level.name ? "text-foreground" : "text-muted/70"}>{l.name}</span>
          </li>
        ))}
      </ol>

      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
        <Stat label="Check-ins" value={checkinCount} />
        <Stat label="Nights rated" value={ratedNights} />
        <Stat label="Badges" value={badgesEarned} />
      </dl>

      <Link
        href="/map"
        className="mt-3 flex h-11 items-center justify-center rounded-full border border-line text-[14px] font-semibold text-foreground active:scale-[0.98] transition-transform"
      >
        Check in for +{CHECKIN_POINTS}
      </Link>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-meta text-muted">{label}</dt>
      <dd className="text-card-title text-foreground tabular-nums">{value}</dd>
    </div>
  );
}
