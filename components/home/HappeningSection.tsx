"use client";

import { HappeningItem, MIN_SECTION_ITEMS } from "@/lib/happening";
import { Coords } from "@/lib/geo";
import SectionHeader from "@/components/ui/SectionHeader";
import HappeningCard from "@/components/home/HappeningCard";

interface Props {
  title: string;
  items: HappeningItem[];
  userId: string | null;
  userCoords: Coords | null;
  /** "Live right now": pulsing red dot + crowd pills on cards. */
  live?: boolean;
  seeMoreHref?: string;
}

/** Horizontal scroll-snap rail. Renders nothing under MIN_SECTION_ITEMS. */
export default function HappeningSection({ title, items, userId, userCoords, live = false, seeMoreHref }: Props) {
  if (items.length < MIN_SECTION_ITEMS) return null;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeader
        seeMoreHref={seeMoreHref}
        title={
          <span className="inline-flex items-center gap-2">
            {live && (
              <span className="relative flex w-2.5 h-2.5" aria-hidden>
                <span className="absolute inline-flex w-full h-full rounded-full bg-crowd-packed opacity-75 animate-ping" />
                <span className="relative inline-flex w-2.5 h-2.5 rounded-full bg-crowd-packed" />
              </span>
            )}
            {title}
          </span>
        }
      />
      <div
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory px-gutter scroll-px-gutter pb-1"
        style={{ scrollbarWidth: "none" }}
      >
        {items.map((item) => (
          <HappeningCard
            key={`${item.kind}-${item.id}`}
            item={item}
            userId={userId}
            userCoords={userCoords}
            showCrowd={live}
          />
        ))}
      </div>
    </section>
  );
}
