"use client";

import { useEffect } from "react";
import Link from "next/link";
import { PromoterEvent } from "@/lib/promoterEvent";
import { formatEventDateLine } from "@/lib/formatEventDate";
import FallbackImage from "@/components/ui/FallbackImage";
import { track } from "@/lib/analytics";
import { logAction } from "@/lib/track-action";
import { getAnonId } from "@/lib/anon";
import { useInView } from "@/lib/useInView";
import NotInterestedButton from "@/components/NotInterestedButton";
import { VENUE_DETAIL_BACK_KEY } from "@/lib/storageKeys";

interface Props {
  event: PromoterEvent;
  index: number;
  section: "tonight" | "this_week" | "lineup" | "big_shows";
  queueKey: string;
  queueIds: string[];
  userId: string | null;
  onHide: (eventId: string) => void;
}

export default function EventRailCard({
  event,
  index,
  section,
  queueKey,
  queueIds,
  userId,
  onHide,
}: Props) {
  const { ref, inView } = useInView<HTMLDivElement>();

  useEffect(() => {
    if (inView) {
      logAction({ userId, anonId: getAnonId(), targetType: "event", targetId: event.id, actionType: "viewed" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);

  // event.date is the effective date — callers resolve recurring events.
  const whenLabel = formatEventDateLine(event.date, event.start_time, event.end_time);
  const href = event.venue_id ? `/venue/${event.venue_id}?event=${event.id}` : `/event/${event.id}`;

  function handleClick() {
    sessionStorage.setItem(queueKey, JSON.stringify({ ids: queueIds, index }));
    if (event.venue_id) {
      sessionStorage.setItem(VENUE_DETAIL_BACK_KEY, window.location.pathname + window.location.search);
    }
    track("event_card_clicked", {
      event_id: event.id,
      event_name: event.event_name,
      position_in_carousel: index,
      section,
    });
    logAction({ userId, anonId: getAnonId(), targetType: "event", targetId: event.id, actionType: "clicked" });
  }

  return (
    <div ref={ref} className="flex-shrink-0">
      <NotInterestedButton itemType="event" itemId={event.id} onConfirm={() => onHide(event.id)}>
        <Link
          href={href}
          onClick={handleClick}
          className="block active:scale-95 transition-transform duration-100"
        >
          <div className="w-44 rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800/60">
            <div className="relative w-44 h-44 bg-black/30">
              <FallbackImage
                src={event.image_url}
                name={event.event_name}
                hints={{ kind: "event", tags: event.vibe_tags }}
                alt={event.event_name}
                className="absolute inset-0 w-full h-full object-contain"
              />
              {/* Bottom-anchored contrast gradient — keeps the date pill and any future overlaid text legible regardless of the flyer underneath. */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ background: "linear-gradient(to top, rgba(0,0,0,0.75), transparent 55%)" }}
                aria-hidden
              />

            </div>
            <div className="p-5 min-w-0">
              <p className="text-white text-xs font-semibold line-clamp-2 leading-snug">
                {event.event_name}
              </p>
              <p className="text-zinc-500 text-[10px] truncate mt-0.5">
                {event.venue_name}
                {event.neighborhood ? ` · ${event.neighborhood}` : ""}
              </p>
              {whenLabel && <p className="text-muted text-[10px] mt-0.5">{whenLabel}</p>}
            </div>
          </div>
        </Link>
      </NotInterestedButton>
    </div>
  );
}
