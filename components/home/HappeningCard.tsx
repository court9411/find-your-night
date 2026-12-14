"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HappeningItem, formatStartLabel } from "@/lib/happening";
import { haversineMiles, Coords } from "@/lib/geo";
import { logAction } from "@/lib/track-action";
import { getAnonId } from "@/lib/anon";
import { useInView } from "@/lib/useInView";
import CrowdPill from "@/components/ui/CrowdPill";
import Tag from "@/components/ui/Tag";

interface Props {
  item: HappeningItem;
  userId: string | null;
  /** Only pass when the user's location is precise — no distance otherwise. */
  userCoords: Coords | null;
  /** Live section only: overlay the crowd report. */
  showCrowd?: boolean;
}

function formatMiles(mi: number): string {
  return mi < 0.1 ? "Nearby" : `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
}

/**
 * ~224px horizontal-scroll card for the top of Tonight. Image fills the top
 * (object-cover, never letterboxed); missing or broken images fall back to
 * a gradient tile with the name. Missing fields are omitted, not blanked.
 */
export default function HappeningCard({ item, userId, userCoords, showCrowd = false }: Props) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const [imgFailed, setImgFailed] = useState(false);
  const href = item.kind === "event" ? `/event/${item.id}` : `/venue/${item.id}`;

  useEffect(() => {
    if (inView) {
      logAction({ userId, anonId: getAnonId(), targetType: item.kind, targetId: item.id, actionType: "viewed" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);

  const distance =
    userCoords && item.lat != null && item.lng != null
      ? formatMiles(haversineMiles(userCoords, { lat: item.lat, lng: item.lng }))
      : null;

  const whenWhere =
    item.kind === "event" ? [formatStartLabel(item), item.venueName].filter(Boolean).join(" · ") : null;
  const placeLine = [item.neighborhood, distance, item.closesLabel].filter(Boolean).join(" · ");
  const tags = [item.cover, ...item.tags].filter((t): t is string => !!t).slice(0, 3);
  const showImage = !!item.imageUrl && !imgFailed;

  return (
    <div ref={ref} className="flex-none w-56 snap-start">
      <Link
        href={href}
        onClick={() =>
          logAction({ userId, anonId: getAnonId(), targetType: item.kind, targetId: item.id, actionType: "clicked" })
        }
        className="block rounded-card bg-surface border border-line overflow-hidden active:scale-[0.98] transition-transform"
      >
        <div className="relative w-full h-36 bg-surface-2">
          {showImage ? (
            <img
              src={item.imageUrl!}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-end p-3 bg-gradient-to-br from-[#2a1747] via-[#5a1d4f] to-[#0f3b2a]">
              <span className="text-card-title text-white/90 line-clamp-2">{item.title}</span>
            </div>
          )}
          {showCrowd && item.crowd && (
            <CrowdPill
              level={item.crowd.level}
              minutesAgo={item.crowd.minutesAgo}
              overlay
              className="absolute top-2 left-2"
            />
          )}
        </div>
        <div className="p-3 flex flex-col gap-1 min-w-0">
          <p className="text-card-title line-clamp-2">{item.title}</p>
          {whenWhere && <p className="text-meta text-muted line-clamp-1">{whenWhere}</p>}
          {placeLine && <p className="text-meta text-muted line-clamp-1">{placeLine}</p>}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-1 max-h-[26px] overflow-hidden">
              {tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>
          )}
        </div>
      </Link>
    </div>
  );
}
