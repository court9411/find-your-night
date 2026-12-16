"use client";

import { useEffect, useState } from "react";
import { MapPin, X } from "lucide-react";
import { Coords } from "@/lib/geo";
import { crowdLevelLabel, crowdLevelPinColor, formatReportAge } from "@/lib/checkin";
import { CHECKIN_POINTS } from "@/lib/checkinPoints";
import { CheckinPromptData, dismissPrompt, isPromptDismissed } from "@/lib/checkinPrompt";

interface Props {
  /** A real device fix only — never the downtown fallback. */
  coords: Coords | null;
  /** Bump after a check-in posts to re-read "You reported: …". */
  refreshKey?: number;
  onCheckIn: (venue: { id: string; name: string; neighborhood: string | null }) => void;
  className?: string;
  /** Fires when the card appears/disappears (the map hides its own invite while this asks). */
  onVisibleChange?: (visible: boolean) => void;
}

// ~11m of lat/lng — small GPS jitter shouldn't refetch.
const round = (n: number) => Math.round(n * 10000) / 10000;

/**
 * "You're near [Venue] — how is it? Earn 25 pts." with a green Check in.
 * After posting it becomes "You reported: Busy · 4m ago" with Update.
 * Dismissing hides it for that venue for the rest of the night.
 */
export default function NearbyCheckInCard({ coords, refreshKey = 0, onCheckIn, className = "", onVisibleChange }: Props) {
  const [data, setData] = useState<CheckinPromptData | null>(null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const lat = coords ? round(coords.lat) : null;
  const lng = coords ? round(coords.lng) : null;

  useEffect(() => {
    if (lat == null || lng == null) {
      setData(null);
      return;
    }
    let cancelled = false;
    fetch(`/api/checkins/prompt?lat=${lat}&lng=${lng}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d: CheckinPromptData | null) => {
        if (!cancelled) setData(d);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lat, lng, refreshKey]);

  // Keep "4m ago" / "update in N min" current.
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const venue = data?.venue;
  const visible = !!venue && dismissedId !== venue.id && !isPromptDismissed(venue.id);
  useEffect(() => {
    onVisibleChange?.(visible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  if (!venue || !visible) return null;

  function dismiss() {
    if (!venue) return;
    dismissPrompt(venue.id);
    setDismissedId(venue.id);
  }

  const report = data?.myReport;
  const coolingMin = data?.canUpdateAt ? Math.max(0, Math.ceil((new Date(data.canUpdateAt).getTime() - Date.now()) / 60000)) : 0;
  const open = () => onCheckIn({ id: venue.id, name: venue.name, neighborhood: venue.neighborhood });

  return (
    <div className={`flex items-center gap-3 rounded-card border p-3 ${report ? "bg-surface-2 border-line" : "bg-accent/10 border-accent/40"} ${className}`}>
      {report?.crowdLevel ? (
        <span className="w-3 h-3 rounded-full shrink-0 ml-1" style={{ background: crowdLevelPinColor(report.crowdLevel) }} aria-hidden />
      ) : (
        <MapPin size={20} className="shrink-0 text-accent" aria-hidden />
      )}

      <div className="flex-1 min-w-0">
        {report ? (
          <>
            <p className="text-[15px] font-bold leading-snug">
              You reported: {report.crowdLevel ? crowdLevelLabel(report.crowdLevel) : "checked in"}
            </p>
            <p className="text-meta text-muted truncate">
              {venue.name} · {formatReportAge((Date.now() - new Date(report.createdAt).getTime()) / 60000)}
            </p>
          </>
        ) : (
          <>
            <p className="text-[15px] font-bold leading-snug">
              You&apos;re near {venue.name} — how is it?
            </p>
            {data?.pointsAvailable !== false && <p className="text-meta text-accent font-semibold">Earn {CHECKIN_POINTS} pts</p>}
          </>
        )}
      </div>

      {report ? (
        <button
          type="button"
          onClick={open}
          disabled={coolingMin > 0}
          className="shrink-0 h-11 px-4 rounded-full border border-line text-[14px] font-bold disabled:text-muted"
        >
          {coolingMin > 0 ? `Update in ${coolingMin}m` : "Update"}
        </button>
      ) : (
        <button type="button" onClick={open} className="shrink-0 h-11 px-4 rounded-full bg-accent text-black text-[14px] font-bold active:scale-95 transition-transform">
          Check in
        </button>
      )}

      <button type="button" onClick={dismiss} aria-label="Not tonight" className="-m-2 w-11 h-11 flex items-center justify-center text-muted shrink-0">
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
