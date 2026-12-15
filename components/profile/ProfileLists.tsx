"use client";

import Link from "next/link";
import FallbackImage from "@/components/ui/FallbackImage";
import SaveButton from "@/components/SaveButton";
import type { GoingItem, NightHistoryItem, SavedSpot } from "@/lib/profileData";
import { ratingEmoji, ratingLabel } from "@/lib/visitSurvey";
import { formatRelativeDay } from "@/lib/happening";

const join = (parts: (string | null | undefined)[]) => parts.filter((p): p is string => !!p && p.trim() !== "").join(" · ");

function Row({ href, thumb, title, meta, action }: { href: string; thumb: React.ReactNode; title: string; meta: string; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Link href={href} className="flex flex-1 items-center gap-3 min-w-0 active:opacity-70">
        {thumb}
        <div className="min-w-0">
          <p className="text-card-title text-foreground truncate">{title}</p>
          {meta && <p className="text-meta text-muted truncate">{meta}</p>}
        </div>
      </Link>
      {action}
    </li>
  );
}

function Empty({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="rounded-card border border-dashed border-line p-4">
      <p className="text-meta text-muted">{text}</p>
      <Link href={href} className="mt-2 inline-flex h-11 items-center text-[14px] font-semibold text-foreground underline underline-offset-4">
        {cta}
      </Link>
    </div>
  );
}

export function GoingList({ items }: { items: GoingItem[] }) {
  if (items.length === 0) {
    return <Empty text="Nothing on your calendar yet. Tap ♡ on any event and it lands here." href="/results" cta="See tonight's lineup" />;
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((e) => (
        <Row
          key={e.id}
          href={`/event/${e.id}`}
          thumb={
            <FallbackImage
              src={e.imageUrl}
              name={e.name}
              category="event"
              hints={{ kind: "event", tags: e.vibeTags }}
              size="thumb"
              className="w-14 h-14 rounded-thumb object-cover shrink-0"
            />
          }
          title={e.name}
          meta={join([e.when, e.venueName, e.recurrence])}
          action={<SaveButton itemType="event" itemId={e.id} />}
        />
      ))}
    </ul>
  );
}

export function SavedSpotsList({ items }: { items: SavedSpot[] }) {
  if (items.length === 0) {
    return <Empty text="Save places you want to try and they'll wait for you here." href="/map" cta="Browse the map" />;
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((v) => (
        <Row
          key={v.venueId}
          href={`/venue/${v.venueId}`}
          thumb={
            <FallbackImage
              src={null}
              name={v.name}
              hints={{ kind: "venue", types: v.types, venueCategory: v.venueCategory }}
              size="thumb"
              className="w-14 h-14 rounded-thumb object-cover shrink-0"
            />
          }
          title={v.name}
          meta={join([v.neighborhood])}
          action={<SaveButton itemType="venue" itemId={v.placeId} scoringTargetId={v.venueId} />}
        />
      ))}
    </ul>
  );
}

export function NightHistoryList({ items }: { items: NightHistoryItem[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((n) => (
        <li key={n.id} className="flex items-center gap-3 py-2.5">
          <span className="w-9 text-center text-xl" aria-hidden="true">
            {ratingEmoji(n.rating) || "·"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-card-title text-foreground truncate">{n.venueName}</p>
            <p className="text-meta text-muted">{join([formatRelativeDay(n.date), ratingLabel(n.rating)])}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
