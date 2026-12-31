"use client";

import { useEffect } from "react";
import Link from "next/link";
import FallbackImage from "@/components/ui/FallbackImage";
import SectionHeader from "@/components/ui/SectionHeader";
import { track } from "@/lib/analytics";
import { getAnonId } from "@/lib/anon";
import { getEventInstants } from "@/lib/eventTiming";
import { formatRelativeStart } from "@/lib/happening";
import { NyePickRow } from "@/lib/nyePicks";
import { logAction } from "@/lib/track-action";
import { useInView } from "@/lib/useInView";

interface Props {
  picks: NyePickRow[];
  userId: string | null;
}

/** "Best bets for NYE": the hand-picked rows from lib/nyePicks, stacked. */
export default function NyePicks({ picks, userId }: Props) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeader title="Best bets for NYE" />
      <ul className="flex flex-col gap-2 px-gutter">
        {picks.map((pick, i) => (
          <PickRow key={pick.id} pick={pick} position={i} userId={userId} />
        ))}
      </ul>
    </section>
  );
}

function PickRow({ pick, position, userId }: { pick: NyePickRow; position: number; userId: string | null }) {
  const { event, label, line } = pick;
  const { ref, inView } = useInView<HTMLLIElement>();

  useEffect(() => {
    if (inView) {
      logAction({ userId, anonId: getAnonId(), targetType: "event", targetId: event.id, actionType: "viewed" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);

  const { start } = getEventInstants(event);

  return (
    <li ref={ref}>
      <Link
        href={`/event/${event.id}`}
        onClick={() => {
          logAction({ userId, anonId: getAnonId(), targetType: "event", targetId: event.id, actionType: "clicked" });
          track("event_card_clicked", {
            event_id: event.id,
            event_name: event.event_name,
            position_in_carousel: position,
            section: "nye_picks",
          });
        }}
        className="block rounded-card bg-surface border border-line p-3 active:scale-[0.98] transition-transform"
      >
        <div className="flex items-center gap-3">
          <div className="flex-none w-14 h-14 rounded-thumb overflow-hidden bg-surface-2">
            <FallbackImage
              src={event.image_url}
              name={event.event_name}
              hints={{ kind: "event", tags: event.vibe_tags }}
              size="thumb"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-card-title text-foreground line-clamp-1">{label}</p>
            {event.venue_name && <p className="text-meta text-muted line-clamp-1">{event.venue_name}</p>}
            {start && <p className="text-meta text-muted line-clamp-1">{formatRelativeStart(start)}</p>}
          </div>
          <span className="flex-none h-9 px-3.5 inline-flex items-center rounded-full bg-accent text-black text-[13px] font-bold">
            See details
          </span>
        </div>
        <p className="mt-2 text-meta text-foreground">{line}</p>
      </Link>
    </li>
  );
}
