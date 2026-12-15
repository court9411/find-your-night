import { PromoterEvent } from "@/lib/promoterEvent";
import { Venue } from "@/lib/types";
import { Coords, haversineMiles } from "@/lib/geo";
import { getEventInstants } from "@/lib/eventTiming";
import { formatEventWhen } from "@/lib/happening";
import { shortCover, topTags, closesLabelFromStatus, formatMiles, priceLevelLabel } from "@/lib/feedFormat";
import type { FeedRowData } from "@/components/feed/FeedRow";

const MAX_ROW_TAGS = 3;

function joinMeta(parts: (string | null | undefined)[]): string {
  return parts.filter((p): p is string => !!p && p.trim().length > 0).join(" · ");
}

function uniqueTags(tags: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.slice(0, MAX_ROW_TAGS);
}

function distanceLabel(userCoords: Coords | null, lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (!userCoords || lat == null || lng == null) return null;
  return formatMiles(haversineMiles(userCoords, { lat, lng }));
}

/** Same destination EventRailCard used: the venue page when matched, else the event page. */
export function eventHref(event: PromoterEvent): string {
  return event.venue_id ? `/venue/${event.venue_id}?event=${event.id}` : `/event/${event.id}`;
}

/**
 * Event → row. Meta: "Tonight 10 PM–2 AM · Venue · Neighborhood · 1.2 mi".
 * Tags: cover, then vibe tags. Age restriction has no column yet (flagged
 * for the DB session), so it's not shown. `event.date` must already be the
 * effective (next-occurrence) date — the lineup routes resolve that.
 */
export function eventToRow(event: PromoterEvent, userCoords: Coords | null, now: Date = new Date()): FeedRowData {
  const { start, end } = getEventInstants(event);
  const venueName = event.venue_name && event.venue_name.trim() !== event.event_name.trim() ? event.venue_name : null;
  const lat = event.lat ?? event.venue?.lat ?? null;
  const lng = event.lng ?? event.venue?.lng ?? null;

  return {
    kind: "event",
    id: event.id,
    href: eventHref(event),
    title: event.event_name,
    imageUrl: event.image_url || null,
    meta: joinMeta([
      formatEventWhen(start, end, event.date, now),
      venueName,
      event.neighborhood ?? event.venue?.neighborhood ?? null,
      distanceLabel(userCoords, lat, lng),
    ]),
    tags: uniqueTags([shortCover(event.price), ...topTags(event.vibe_tags, MAX_ROW_TAGS)]),
    save: { itemType: "event", itemId: event.id },
    fallbackHints: { tags: event.vibe_tags },
  };
}

function venueDistance(venue: Venue, userCoords: Coords | null): string | null {
  // Rail routes return a server-computed distance; prefer recomputing from
  // the real fix so every row on the page uses the same source.
  const fromCoords = distanceLabel(userCoords, venue.lat, venue.lng);
  if (fromCoords) return fromCoords;
  if (!userCoords) return null;
  const mi = venue.distanceMiles ?? venue.distanceMi ?? null;
  return mi != null ? formatMiles(mi) : null;
}

function venueSave(venue: Venue): FeedRowData["save"] {
  // Venue saves are keyed by place_id (user_venue_interactions FK).
  return venue.placeId ? { itemType: "venue", itemId: venue.placeId, scoringTargetId: venue.id ?? undefined } : null;
}

/**
 * Eat & drink row. Meta: "Open till 11 PM · Neighborhood · 0.4 mi · $$".
 * Price only when the venue actually has a price_level.
 */
export function eatDrinkVenueToRow(venue: Venue, userCoords: Coords | null): FeedRowData | null {
  if (!venue.id) return null;
  return {
    kind: "venue",
    id: venue.id,
    href: `/venue/${venue.id}`,
    title: venue.name,
    imageUrl: venue.imageUrl ?? null,
    meta: joinMeta([
      closesLabelFromStatus(venue.hoursStatus),
      venue.neighborhood || null,
      venueDistance(venue, userCoords),
      priceLevelLabel(venue.priceLevel),
    ]),
    tags: uniqueTags([venue.type !== "Venue" ? venue.type : null, ...topTags(venue.tags)]),
    save: venueSave(venue),
    fallbackHints: { typeLabel: venue.type, tags: venue.tags, venueCategory: venue.venueCategory, types: ["restaurant"] },
  };
}

/**
 * General venue row (Always a good time, Daytime Picks). Meta: "Bowling ·
 * Open till 2 AM · Neighborhood · 1.1 mi". Hours text only when the venue
 * is open now — a closed/unknown venue just omits it.
 */
export function venueToRow(venue: Venue, userCoords: Coords | null): FeedRowData | null {
  if (!venue.id) return null;
  return {
    kind: "venue",
    id: venue.id,
    href: `/venue/${venue.id}`,
    title: venue.name,
    imageUrl: venue.imageUrl ?? null,
    meta: joinMeta([
      venue.type !== "Venue" ? venue.type : null,
      venue.isOpenNow ? closesLabelFromStatus(venue.hoursStatus) : null,
      venue.neighborhood || null,
      venueDistance(venue, userCoords),
    ]),
    tags: uniqueTags([priceLevelLabel(venue.priceLevel), ...topTags(venue.tags)]),
    save: venueSave(venue),
    fallbackHints: { typeLabel: venue.type, tags: venue.tags, venueCategory: venue.venueCategory },
  };
}
