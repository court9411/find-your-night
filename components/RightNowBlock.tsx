"use client";

import { useEffect, useState } from "react";
import { RecentCheckin, crowdLevelLabel } from "@/lib/checkin";
import { FIRST_REPORT_POINTS_TEXT, FIRST_REPORT_TEXT } from "@/lib/mapPins";

interface Props {
  venueId: string | null | undefined;
  /** Inline "Check in" on the empty state — only where the screen can open the check-in sheet. */
  onCheckIn?: () => void;
}

function formatMinutesAgo(minutesAgo: number): string {
  const rounded = Math.max(0, Math.round(minutesAgo));
  if (rounded < 1) return "just now";
  return `${rounded} min ago`;
}

export default function RightNowBlock({ venueId, onCheckIn }: Props) {
  const [checkin, setCheckin] = useState<RecentCheckin | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!venueId) {
      setCheckin(null);
      setLoaded(false);
      return;
    }
    setLoaded(false);
    let cancelled = false;
    fetch(`/api/checkins/recent?venueId=${venueId}`)
      .then((res) => (res.ok ? res.json() : { checkin: null }))
      .then((data) => {
        if (!cancelled) setCheckin(data.checkin ?? null);
      })
      .catch(() => {
        if (!cancelled) setCheckin(null);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [venueId]);

  if (!venueId || !loaded) return null;

  // No report in the last 90 min (venue_checkins_recent) — invite the first
  // one rather than hiding the block or showing an old crowd claim.
  if (!checkin) {
    return (
      <div className="rounded-xl bg-surface-2 border border-line px-4 py-3 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-widest font-bold text-muted">Right Now</p>
          <p className="mt-1 text-sm font-semibold text-foreground">{FIRST_REPORT_TEXT}</p>
          <p className="text-meta font-semibold text-accent">{FIRST_REPORT_POINTS_TEXT} for the first check-in</p>
        </div>
        {onCheckIn && (
          <button
            type="button"
            onClick={onCheckIn}
            className="h-11 shrink-0 rounded-full bg-accent px-4 text-[14px] font-bold text-black active:scale-95 transition-transform"
          >
            Check in
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-accent/10 border border-accent/20 px-4 py-3 flex flex-col gap-2">
      <p className="text-[10px] uppercase tracking-widest font-bold text-accent">
        Right Now · {formatMinutesAgo(checkin.minutes_ago)}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {checkin.crowd_level && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-white/[0.06] text-white font-semibold">
            {crowdLevelLabel(checkin.crowd_level)}
          </span>
        )}
        {checkin.music_tags?.map((tag) => (
          <span key={tag} className="text-xs px-2.5 py-1 rounded-full bg-white/[0.06] text-white font-semibold">
            {tag}
          </span>
        ))}
        {checkin.cover_amount != null && (
          <span className="text-xs px-2.5 py-1 rounded-full bg-white/[0.06] text-white font-semibold">
            ${checkin.cover_amount} cover
          </span>
        )}
      </div>
    </div>
  );
}
