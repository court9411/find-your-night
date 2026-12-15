"use client";

import { useState } from "react";
import FallbackImage from "@/components/ui/FallbackImage";
import VisitSurveyModal from "@/components/VisitSurveyModal";
import { PendingVisit } from "@/lib/visitSurvey";
import { getTonightDateString, addDaysToDateString } from "@/lib/cincyDate";
import { formatRelativeDay } from "@/lib/happening";
import { track } from "@/lib/analytics";

function passedDayLabel(date: string): string {
  return date === addDaysToDateString(getTonightDateString(), -1) ? "Last night" : formatRelativeDay(date);
}

interface Props {
  visits: PendingVisit[];
  /** Called after a rating or "Didn't go" so the parent can refresh points/history. */
  onResolved: (eventId: string) => void;
}

/**
 * Next-morning prompts for saved events that just happened. "Rate it" opens
 * the existing survey; "Didn't go" records attended=false so it stops asking.
 */
export default function HowWasItList({ visits, onResolved }: Props) {
  const [active, setActive] = useState<PendingVisit | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function didntGo(v: PendingVisit) {
    if (busyId) return;
    setBusyId(v.id);
    try {
      await fetch("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: v.id, venueId: v.venue_id, attended: false }),
      });
      track("visit_prompt_declined", { event_id: v.id, source: "profile" });
    } catch {
      // worst case it asks again next time
    }
    setBusyId(null);
    onResolved(v.id);
  }

  if (visits.length === 0) return null;

  return (
    <>
      <ul className="flex flex-col gap-2">
        {visits.map((v) => (
          <li key={v.id} className="rounded-card bg-surface border border-line p-3">
            <div className="flex items-center gap-3 min-w-0">
              <FallbackImage
                src={v.image_url}
                name={v.event_name}
                category="event"
                size="thumb"
                className="w-14 h-14 rounded-thumb object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-card-title text-foreground truncate">{v.event_name}</p>
                <p className="text-meta text-muted truncate">
                  {[passedDayLabel(v.date), v.venue_name && v.venue_name !== v.event_name ? v.venue_name : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setActive(v)}
                className="flex-1 h-11 rounded-full bg-accent text-black text-[14px] font-bold active:scale-[0.98] transition-transform"
              >
                I went — rate it
              </button>
              <button
                type="button"
                onClick={() => didntGo(v)}
                disabled={busyId === v.id}
                className="flex-1 h-11 rounded-full border border-line text-[14px] font-semibold text-muted active:scale-[0.98] transition-transform disabled:opacity-50"
              >
                Didn&apos;t go
              </button>
            </div>
          </li>
        ))}
      </ul>

      {active && (
        <VisitSurveyModal
          visit={active}
          onClose={() => setActive(null)}
          onComplete={() => {
            const id = active.id;
            setActive(null);
            onResolved(id);
          }}
        />
      )}
    </>
  );
}
