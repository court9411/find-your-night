"use client";

import { useEffect } from "react";
import Link from "next/link";
import { logAction } from "@/lib/track-action";
import { track } from "@/lib/analytics";
import { getAnonId } from "@/lib/anon";
import { useInView } from "@/lib/useInView";
import SaveButton from "@/components/SaveButton";
import NotInterestedButton from "@/components/NotInterestedButton";
import Tag from "@/components/ui/Tag";
import FallbackImage from "@/components/ui/FallbackImage";
import { FallbackHints } from "@/lib/fallbackImages";

export interface FeedRowData {
  kind: "event" | "venue";
  /** events.id / venues.id — used for logging and not-interested. */
  id: string;
  href: string;
  title: string;
  imageUrl: string | null;
  /** Already-joined meta line ("Tonight 10 PM · Privee · 1.2 mi"); "" hides it. */
  meta: string;
  tags: string[];
  /** Omit to hide the save button (e.g. a venue with no place_id can't be saved). */
  save?: { itemType: "event" | "venue"; itemId: string; scoringTargetId?: string } | null;
  /** Picks the fallback tile style when there is no usable image. */
  fallbackHints?: FallbackHints;
}

interface Props {
  row: FeedRowData;
  userId: string | null;
  /** Extra click bookkeeping (session queue, back URL). */
  onClick?: () => void;
  /** Long-press "Not interested" confirmed — parent drops the row. */
  onHide?: () => void;
  /** Analytics context — which feed section, and the row's position in it. */
  section?: string;
  position?: number;
}

/**
 * One row in the home feed's vertical lists (The Lineup, Eat & drink,
 * Always a good time, Daytime Picks). Flyer/photo thumbnail left
 * (object-cover, never letterboxed), title + meta + tags, Save on the right.
 * Missing fields are omitted, never blanked. Broken/missing images fall
 * back to the designed name tile (components/ui/FallbackImage).
 */
export default function FeedRow({ row, userId, onClick, onHide, section, position }: Props) {
  const { ref, inView } = useInView<HTMLLIElement>();

  useEffect(() => {
    if (inView) {
      logAction({ userId, anonId: getAnonId(), targetType: row.kind, targetId: row.id, actionType: "viewed" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView]);

  function handleClick() {
    logAction({ userId, anonId: getAnonId(), targetType: row.kind, targetId: row.id, actionType: "clicked" });
    track("card_tapped", { kind: row.kind, id: row.id, section, position });
    onClick?.();
  }

  return (
    <li ref={ref} className="flex items-center gap-1 pl-gutter pr-2">
      <div className="flex-1 min-w-0">
        <NotInterestedButton itemType={row.kind} itemId={row.id} onConfirm={onHide}>
          <Link
            href={row.href}
            onClick={handleClick}
            className="flex items-center gap-3 py-2 rounded-card active:opacity-70 transition-opacity"
          >
            <div className="flex-none w-16 h-[76px] rounded-thumb overflow-hidden bg-surface-2">
              <FallbackImage
                src={row.imageUrl}
                name={row.title}
                hints={{ kind: row.kind, ...row.fallbackHints }}
                size="thumb"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-card-title text-foreground line-clamp-2">{row.title}</p>
              {row.meta && <p className="mt-0.5 text-meta text-muted line-clamp-2">{row.meta}</p>}
              {row.tags.length > 0 && (
                // One row of tags max — overflow wraps out of view whole, never clipped mid-tag.
                <div className="mt-1.5 flex flex-wrap gap-1.5 max-h-6 overflow-hidden">
                  {row.tags.map((t) => (
                    <Tag key={t}>{t}</Tag>
                  ))}
                </div>
              )}
            </div>
          </Link>
        </NotInterestedButton>
      </div>
      {row.save && (
        <SaveButton
          itemType={row.save.itemType}
          itemId={row.save.itemId}
          scoringTargetId={row.save.scoringTargetId}
          className="flex-none"
        />
      )}
    </li>
  );
}
